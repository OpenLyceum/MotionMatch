import { MOTION_SENSOR_SOURCE_SETTINGS } from "../../MotionMatchConstants.js";
/**
 * MotionSensorSource.ts
 *
 * The Motion Sensor screen's source: a PASCO Wireless Motion Sensor (PS-3219)
 * reached directly over Web Bluetooth or WebUSB using its small PASCO wire
 * protocol.
 *
 * ── Either transport, polled or streamed ──────────────────────────────────────
 * Web Bluetooth and WebUSB carry the same PASCO packets, so `connect()` takes
 * the transport as an argument and everything below this class is shared.
 * Sampling begins only when a run starts and stops when it ends, silencing the
 * ultrasonic transducer in between while leaving the connection ready. One
 * `readEchoTime` is one round trip; where the transport can carry a stream the
 * device keeps time itself instead and pushes samples — see `startSampling`.
 *
 * ── Errors never reach the caller ─────────────────────────────────────────────
 * `connect()` resolves even when it fails. Connection outcomes are UI state, not
 * exceptions: the button listener stays synchronous (so the browser still sees a
 * user gesture), and every outcome lands on `connectionStateProperty` /
 * `errorProperty` where the panel can render it. A cancelled device
 * picker is not a failure — it returns to DISCONNECTED with no message.
 *
 * ── A reading has an age ──────────────────────────────────────────────────────
 * The last position stays on `sensorPositionProperty` for display, but
 * `getCurrentPosition` stops returning it once it is too old. A missed echo and
 * a sensor that has gone quiet look the same from there: no current position.
 */

import { BooleanProperty, NumberProperty, Property, type TReadOnlyProperty } from "scenerystack/axon";
import { toFixed } from "scenerystack/dot";
import {
  DEFAULT_SENSOR_SAMPLE_RATE_HZ,
  MAXIMUM_CONSECUTIVE_FAILURES,
  POSITION_MEASUREMENT,
  POSITION_RANGE_M,
} from "../../MotionMatchConstants.js";
import MotionMatchNamespace from "../../MotionMatchNamespace.js";
import { ConnectionState, type ConnectionStateValue } from "./ConnectionState.js";
import { BluetoothMotionSensor } from "./hardware/BluetoothMotionSensor.js";
import { DeviceSelectionCancelled, type TMotionSensorDevice } from "./hardware/MotionSensorDevice.js";
import { echoTimeToMetres, type MotionRangeValue } from "./hardware/PascoMotionProtocol.js";
import { UsbMotionSensor } from "./hardware/UsbMotionSensor.js";
import { PositionSourceType, type PositionSourceTypeValue, type TPositionSource } from "./PositionSource.js";

/** The two ways a PS-3219 can be reached from a browser. */
export const SensorTransport = {
  BLUETOOTH: "bluetooth",
  USB: "usb",
} as const;

export type SensorTransportValue = (typeof SensorTransport)[keyof typeof SensorTransport];

/** The kinds of failure the panel can explain. */
export const SensorError = {
  /** The connection could not be made. */
  CONNECT_FAILED: "connectFailed",
  /** Connected, but reads keep failing. */
  NOT_RESPONDING: "notResponding",
  /** The link dropped. */
  DISCONNECTED: "disconnected",
} as const;

export type SensorErrorValue = (typeof SensorError)[keyof typeof SensorError];

/**
 * How long a stream may say nothing before the run gives up on it and polls
 * instead. Long enough to cover a slow first sample at the lowest rate the
 * preference allows, short enough that a run of ten seconds still gets a trace.
 */
const STREAM_SILENCE_TIMEOUT_MS: number = MOTION_SENSOR_SOURCE_SETTINGS.STREAM_SILENCE_TIMEOUT_MS;

/** How long the last reading still stands for where the student is. */
const READING_HOLD_MS: number = MOTION_SENSOR_SOURCE_SETTINGS.READING_HOLD_MS;

/** The nearest distance that can be a real echo, in metres. */
const MINIMUM_RANGE_M: number = MOTION_SENSOR_SOURCE_SETTINGS.MINIMUM_RANGE_M;

export type MotionSensorSourceOptions = {
  /**
   * How often to take a reading, in hertz — the poll rate, or the rate the
   * device is asked to keep when it is streaming. Live, because it is a
   * preference: a change mid-run re-times sampling rather than waiting for the
   * next connection.
   */
  readonly sampleRateProperty?: TReadOnlyProperty<number>;
  /**
   * Receiver range to ask the device for once connected, or null to leave it on
   * whatever it powered up with.
   */
  readonly range?: MotionRangeValue | null;
  /**
   * Let a transport that can carry a stream put the device on its own clock.
   * False polls everywhere; transports without a stream poll regardless.
   */
  readonly streamingEnabled?: boolean;
  /** USB bring-up switches; ignored on Bluetooth. */
  readonly usbProbeOnly?: boolean;
  readonly usbAcceptAllDevices?: boolean;
  /**
   * When true, publishes the raw echo time and calculated position.
   */
  readonly diagnosticsEnabledProperty?: TReadOnlyProperty<boolean>;
};

export class MotionSensorSource implements TPositionSource {
  public readonly sourceType: PositionSourceTypeValue = PositionSourceType.MOTION_SENSOR;

  /** Where the sensor last saw the student, in metres. */
  public readonly sensorPositionProperty: NumberProperty;

  public readonly connectionStateProperty: Property<ConnectionStateValue>;

  /**
   * What went wrong, or null when nothing has. A kind rather than a message, so
   * the panel can say it in the student's language; the browser's own wording
   * goes to `diagnosticsProperty`.
   */
  public readonly errorProperty: Property<SensorErrorValue | null>;

  /** Whether an echo has come back since the connection was made. */
  public readonly hasPositionProperty: BooleanProperty;

  /** Advertised name of the connected device, or null. */
  public readonly deviceNameProperty: Property<string | null>;

  /**
   * What the device says it can measure, captured at connect time. Empty until
   * connected. Shown only with diagnostics on — if this is empty on a connected
   * device, the datasheet lookup failed and no reading will ever arrive.
   */
  public readonly measurementListProperty: Property<string>;

  /**
   * The last raw reading, formatted for display, including the distinction
   * between a null (no answer) and a 0 (an answer of zero — usually nothing
   * within the sensor's 0.15–4 m range to echo off).
   */
  public readonly diagnosticsProperty: Property<string>;

  private readonly availableProperty: BooleanProperty;

  private readonly sampleRateProperty: TReadOnlyProperty<number>;
  /** Non-null only when no rate was supplied, and therefore ours to dispose. */
  private readonly ownedSampleRateProperty: NumberProperty | null;
  private readonly range: MotionRangeValue | null;
  private readonly streamingEnabled: boolean;
  private readonly usbProbeOnly: boolean;
  private readonly usbAcceptAllDevices: boolean;
  private readonly diagnosticsEnabledProperty: TReadOnlyProperty<boolean> | null;
  private readonly handleSampleRateChange: () => void;

  private device: TMotionSensorDevice | null = null;

  private pollTimerId: ReturnType<typeof setInterval> | null = null;
  private isPolling = false;
  private isStreaming = false;
  /** Whether a run has asked for readings, whichever mechanism is serving it. */
  private samplingRequested = false;
  private streamWatchdogId: ReturnType<typeof setTimeout> | null = null;
  private samplingGeneration = 0;
  /** Invalidates an asynchronous read if sampling stops while it is in flight. */
  private pollingGeneration = 0;
  private consecutiveFailures = 0;
  /** When the last echo was accepted, on the `performance.now()` clock, or null before the first. */
  private lastReadingTimeMs: number | null = null;
  private diagnosticsStartTimeMs = 0;

  public constructor(providedOptions?: MotionSensorSourceOptions) {
    const providedSampleRateProperty = providedOptions?.sampleRateProperty;
    this.ownedSampleRateProperty = providedSampleRateProperty
      ? null
      : new NumberProperty(DEFAULT_SENSOR_SAMPLE_RATE_HZ, { units: "Hz" });
    // Non-null by construction: exactly one of the two above exists.
    this.sampleRateProperty = providedSampleRateProperty ?? (this.ownedSampleRateProperty as NumberProperty);
    this.range = providedOptions?.range ?? null;
    this.streamingEnabled = providedOptions?.streamingEnabled !== false;
    this.usbProbeOnly = providedOptions?.usbProbeOnly === true;
    this.usbAcceptAllDevices = providedOptions?.usbAcceptAllDevices === true;
    this.diagnosticsEnabledProperty = providedOptions?.diagnosticsEnabledProperty ?? null;

    this.sensorPositionProperty = new NumberProperty(0, { range: POSITION_RANGE_M, units: "m" });
    this.connectionStateProperty = new Property<ConnectionStateValue>(ConnectionState.DISCONNECTED);
    this.errorProperty = new Property<SensorErrorValue | null>(null);
    this.hasPositionProperty = new BooleanProperty(false);
    this.deviceNameProperty = new Property<string | null>(null);
    this.availableProperty = new BooleanProperty(false);
    this.measurementListProperty = new Property<string>("");
    this.diagnosticsProperty = new Property<string>("");

    // A rate the student can change while a run is in flight has to take effect
    // in that run; re-timing is a stop and a start, both of which are cheap and
    // idempotent, and the trace keeps its own clock either way.
    this.handleSampleRateChange = () => {
      if (this.samplingRequested) {
        this.stopSampling();
        this.startSampling();
      }
    };
    this.sampleRateProperty.lazyLink(this.handleSampleRateChange);
  }

  public get positionProperty(): TReadOnlyProperty<number> {
    return this.sensorPositionProperty;
  }

  public get isAvailableProperty(): TReadOnlyProperty<boolean> {
    return this.availableProperty;
  }

  /**
   * Where the student is now, in metres, or null when no echo has come back
   * recently enough to say. The hold grows with the sample period so the slowest
   * rate the preference allows does not read as a string of gaps.
   */
  public getCurrentPosition(): number | null {
    if (this.lastReadingTimeMs === null) {
      return null;
    }
    const age = performance.now() - this.lastReadingTimeMs;
    return age <= Math.max(READING_HOLD_MS, 2 * this.samplePeriodMs) ? this.sensorPositionProperty.value : null;
  }

  /** Forgets the last reading, so an old position is never shown as a new one. */
  private clearReading(): void {
    this.lastReadingTimeMs = null;
    this.hasPositionProperty.value = false;
    this.sensorPositionProperty.reset();
  }

  /**
   * Lets go of the current device and closes its link. The reference is dropped
   * first, so nothing the old link does afterwards is mistaken for the new one.
   * Never rejects: a link that will not close leaves nothing useful to do.
   */
  private async releaseDevice(): Promise<void> {
    const device = this.device;
    this.device = null;
    try {
      await device?.disconnect();
    } catch {
      // The device may already be gone.
    }
  }

  /** Ends the connection because of a failure, and closes the link behind it. */
  private fail(error: SensorErrorValue): void {
    this.stopSampling();
    this.releaseDevice().catch(() => undefined);
    this.clearReading();
    this.availableProperty.value = false;
    this.deviceNameProperty.value = null;
    this.measurementListProperty.value = "";
    this.connectionStateProperty.value = ConnectionState.ERROR;
    this.errorProperty.value = error;
  }

  /**
   * Opens the browser's device picker for the given transport and connects.
   * Never rejects.
   *
   * The transport is an argument rather than a constructor option because the
   * panel offers both and the student picks one at the moment of connecting.
   * The device picker is invoked before the first await so the browser still
   * recognizes the Connect button's user gesture.
   */
  public async connect(transport: SensorTransportValue = SensorTransport.BLUETOOTH): Promise<void> {
    if (this.connectionStateProperty.value === ConnectionState.CONNECTING) {
      return;
    }

    // Not awaited: the picker below must open from the button's own call stack.
    this.stopSampling();
    this.releaseDevice().catch(() => undefined);
    this.clearReading();
    this.connectionStateProperty.value = ConnectionState.CONNECTING;
    this.errorProperty.value = null;

    const handleUnexpectedDisconnect = () => {
      // Only the device in use may end the connection; an old one may not.
      if (this.device === device) {
        this.fail(SensorError.DISCONNECTED);
      }
    };
    const device: TMotionSensorDevice =
      transport === SensorTransport.USB
        ? new UsbMotionSensor(handleUnexpectedDisconnect, {
            probeOnly: this.usbProbeOnly,
            acceptAllDevices: this.usbAcceptAllDevices,
            logDetails: this.diagnosticsEnabledProperty?.value === true,
          })
        : new BluetoothMotionSensor(handleUnexpectedDisconnect);
    this.device = device;

    try {
      await device.connect();
    } catch (error) {
      if (this.device !== device) {
        // Dropped, or already reported as a failure, while connecting.
        await device.disconnect().catch(() => undefined);
        return;
      }
      if (error instanceof DeviceSelectionCancelled) {
        await this.releaseDevice();
        this.connectionStateProperty.value = ConnectionState.DISCONNECTED;
        return;
      }
      this.diagnosticsProperty.value = error instanceof Error ? error.message : String(error);
      this.fail(SensorError.CONNECT_FAILED);
      return;
    }
    if (this.device !== device) {
      await device.disconnect().catch(() => undefined);
      return;
    }

    this.deviceNameProperty.value = device.name;
    this.measurementListProperty.value = POSITION_MEASUREMENT;
    this.connectionStateProperty.value = ConnectionState.CONNECTED;
    this.availableProperty.value = true;
    this.consecutiveFailures = 0;
    this.diagnosticsStartTimeMs = performance.now();

    if (this.usbProbeOnly) {
      // The whole point of a probe is that the device is left untouched.
      this.diagnosticsProperty.value = device.diagnosticText ?? "probe complete";
      return;
    }

    // Neither settings command is worth failing a connection over: the sensor
    // measures fine on its power-up defaults, and one that ignores a command
    // simply keeps them. Diagnostics say so; the student sees nothing.
    if (this.range !== null) {
      try {
        await device.setRange(this.range);
      } catch {
        if (this.device === device) {
          this.diagnosticsProperty.value = "range unchanged";
        }
      }
    }
    // The sample period is not sent here: it is an argument to starting the
    // stream, and a run is what starts one. See `startSampling`.
  }

  /** Tears the link down deliberately. Never rejects. */
  public async disconnect(): Promise<void> {
    this.stopSampling();
    await this.releaseDevice();
    this.clearReading();
    this.availableProperty.value = false;
    this.deviceNameProperty.value = null;
    this.measurementListProperty.value = "";
    this.diagnosticsProperty.value = "";
    this.errorProperty.value = null;
    this.connectionStateProperty.value = ConnectionState.DISCONNECTED;
  }

  /** The sample period the preference asks for, in milliseconds. */
  private get samplePeriodMs(): number {
    return 1000 / this.sampleRateProperty.value;
  }

  public startSampling(): void {
    if (this.samplingRequested || this.usbProbeOnly) {
      return;
    }
    this.samplingRequested = true;
    const generation = ++this.samplingGeneration;
    this.diagnosticsStartTimeMs = performance.now();

    // Streaming lets the device keep time, which removes the round-trip jitter
    // a poll cannot avoid. It needs a transport that can carry the stream;
    // anything else polls, which always works.
    const device = this.device;
    if (this.streamingEnabled && device?.startStreaming) {
      this.isStreaming = true;
      this.armStreamWatchdog(device, generation);
      device
        .startStreaming(this.samplePeriodMs, (echoTimeMicroseconds) => {
          if (generation !== this.samplingGeneration || !this.isStreaming) {
            return;
          }
          this.acceptReading(echoTimeMicroseconds);
          this.armStreamWatchdog(device, generation);
        })
        .catch((error: unknown) => {
          // A device that will not stream still answers single reads, so the
          // run carries on polling rather than recording nothing at all. Unless
          // the run ended while the refusal was in flight, in which case the
          // request is gone and starting a timer now would outlive it.
          if (generation !== this.samplingGeneration) {
            return;
          }
          this.isStreaming = false;
          if (this.streamWatchdogId !== null) {
            clearTimeout(this.streamWatchdogId);
            this.streamWatchdogId = null;
          }
          this.diagnosticsProperty.value = `streaming refused: ${error instanceof Error ? error.message : error}`;
          if (this.samplingRequested) {
            this.startPolling();
          }
        });
      return;
    }

    this.startPolling();
  }

  /** Keep the stream's silence deadline one timeout after its latest sample. */
  private armStreamWatchdog(device: TMotionSensorDevice, generation: number): void {
    if (this.streamWatchdogId !== null) {
      clearTimeout(this.streamWatchdogId);
    }
    // biome-ignore lint/plugin/no-native-timer: async host/hardware delay (not sim step)
    this.streamWatchdogId = setTimeout(() => {
      this.streamWatchdogId = null;
      if (generation !== this.samplingGeneration || !this.samplingRequested || !this.isStreaming) {
        return;
      }
      this.diagnosticsProperty.value = "stream silent; polling instead";
      this.isStreaming = false;
      (device.stopStreaming?.() ?? Promise.resolve())
        .catch(() => undefined)
        .then(() => {
          if (generation === this.samplingGeneration && this.samplingRequested) {
            this.startPolling();
          }
        });
    }, STREAM_SILENCE_TIMEOUT_MS);
  }

  private startPolling(): void {
    if (this.pollTimerId !== null) {
      return;
    }
    const generation = ++this.pollingGeneration;
    this.poll(generation).catch(() => undefined);
    // biome-ignore lint/plugin/no-native-timer: async host/hardware delay (not sim step)
    this.pollTimerId = setInterval(() => {
      this.poll(generation).catch(() => undefined);
    }, this.samplePeriodMs);
  }

  public stopSampling(): void {
    this.samplingRequested = false;
    this.samplingGeneration += 1;
    this.pollingGeneration += 1;
    if (this.streamWatchdogId !== null) {
      clearTimeout(this.streamWatchdogId);
      this.streamWatchdogId = null;
    }
    if (this.pollTimerId !== null) {
      clearInterval(this.pollTimerId);
      this.pollTimerId = null;
    }
    // `isPolling` is left alone: a round trip still in flight clears it when it
    // settles, and until then the device would refuse a second read.
    this.isStreaming = false;
    // Asked for unconditionally, not just when this class believes it is
    // streaming. A streaming device keeps its own clock: if the stop is missed
    // it goes on ranging for as long as it has power, which is the one failure
    // here that outlives the run. `stopStreaming` knows whether it is owed.
    this.device?.stopStreaming?.().catch(() => undefined);
  }

  /**
   * One reading. A tick is skipped while the previous round trip has not
   * returned. A short wait costs nothing, because the model samples the latest
   * value; a long one ages that value out and leaves a gap in the trace.
   */
  private async poll(generation: number): Promise<void> {
    const device = this.device;
    if (this.isPolling || device === null || !device.isConnected) {
      return;
    }
    this.isPolling = true;

    try {
      const echoTimeMicroseconds = await device.readEchoTime();
      if (generation !== this.pollingGeneration) {
        return;
      }
      this.acceptReading(echoTimeMicroseconds);
    } catch (error) {
      if (generation !== this.pollingGeneration) {
        return;
      }
      this.consecutiveFailures += 1;
      if (this.diagnosticsEnabledProperty?.value === true) {
        // biome-ignore lint/suspicious/noConsole: Explicit hardware bring-up diagnostics.
        console.warn("[MotionMatch sensor] read failed", error, device.diagnosticText ?? "");
      }
      if (this.consecutiveFailures >= MAXIMUM_CONSECUTIVE_FAILURES) {
        this.diagnosticsProperty.value = error instanceof Error ? error.message : String(error);
        this.fail(SensorError.NOT_RESPONDING);
      }
    } finally {
      this.isPolling = false;
    }
  }

  /** One reading, however it arrived — polled round trip or pushed by the device. */
  private acceptReading(echoTimeMicroseconds: number): void {
    const metres = echoTimeToMetres(echoTimeMicroseconds);
    this.diagnosticsProperty.value = `${POSITION_MEASUREMENT}=${metres}`;

    if (this.diagnosticsEnabledProperty?.value === true) {
      const elapsedSeconds = (performance.now() - this.diagnosticsStartTimeMs) / 1000;
      // biome-ignore lint/suspicious/noConsole: Explicit hardware bring-up diagnostics.
      console.info(`[MotionMatch sensor +${toFixed(elapsedSeconds, 3)} s]`, {
        EchoTimeMicroseconds: echoTimeMicroseconds,
        Position: metres,
        ...(this.device?.diagnosticText ? { RawTransfer: this.device.diagnosticText } : {}),
      });
    }

    this.consecutiveFailures = 0;
    // A missed echo reads as zero. The sensor answered, but not with a distance,
    // so the last position is left to age rather than replaced.
    if (Number.isFinite(metres) && metres >= MINIMUM_RANGE_M) {
      // Echoes from beyond the track are clamped to its far end, which keeps
      // the walker on the track and the trace on the chart.
      this.sensorPositionProperty.value = POSITION_RANGE_M.constrainValue(metres);
      this.lastReadingTimeMs = performance.now();
      this.hasPositionProperty.value = true;
    }
  }

  /**
   * No-op. The sensor ranges on its own clock; the model abandons the run when
   * the screen is left or the page is hidden.
   */
  public step(_dt: number): void {
    // intentionally empty
  }

  /** Returns to the pre-run state without dropping the connection. */
  public reset(): void {
    this.stopSampling();
    this.clearReading();
  }

  public dispose(): void {
    this.stopSampling();
    if (this.sampleRateProperty.hasListener(this.handleSampleRateChange)) {
      this.sampleRateProperty.unlink(this.handleSampleRateChange);
    }
    // Fire-and-forget: dispose cannot await, and a failed teardown of a link
    // that is going away anyway has nothing useful to report.
    this.releaseDevice().catch(() => undefined);
    this.sensorPositionProperty.dispose();
    this.connectionStateProperty.dispose();
    this.errorProperty.dispose();
    this.hasPositionProperty.dispose();
    this.deviceNameProperty.dispose();
    this.measurementListProperty.dispose();
    this.diagnosticsProperty.dispose();
    this.availableProperty.dispose();
    this.ownedSampleRateProperty?.dispose();
  }
}

MotionMatchNamespace.register("MotionSensorSource", MotionSensorSource);
