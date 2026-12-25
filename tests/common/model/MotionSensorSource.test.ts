import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionState } from "../../../src/common/model/ConnectionState.js";
import { BluetoothMotionSensor } from "../../../src/common/model/hardware/BluetoothMotionSensor.js";
import {
  DeviceSelectionCancelled,
  type TMotionSensorDevice,
} from "../../../src/common/model/hardware/MotionSensorDevice.js";
import { MotionMatchModel } from "../../../src/common/model/MotionMatchModel.js";
import { MotionSensorSource, SensorError } from "../../../src/common/model/MotionSensorSource.js";
import { PositionSourceType } from "../../../src/common/model/PositionSource.js";
import { RunState } from "../../../src/common/model/RunState.js";
import { COUNTDOWN_S, SAMPLE_PERIOD_S } from "../../../src/MotionMatchConstants.js";

describe("MotionSensorSource streaming", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("falls back to polling when a stream goes silent after a sample", async () => {
    vi.useFakeTimers();
    const source = new MotionSensorSource();
    let onSample: (echoTimeMicroseconds: number) => void = () => undefined;
    const readEchoTime = vi.fn().mockResolvedValue(1000);
    const stopStreaming = vi.fn().mockResolvedValue(undefined);
    const device: TMotionSensorDevice = {
      isConnected: true,
      name: "test sensor",
      connect: async () => undefined,
      disconnect: async () => undefined,
      readEchoTime: readEchoTime,
      setRange: async () => undefined,
      setSamplePeriod: async () => undefined,
      startStreaming: (_period, callback) => {
        onSample = callback;
        return Promise.resolve();
      },
      stopStreaming: stopStreaming,
    };
    (source as unknown as { device: TMotionSensorDevice }).device = device;

    source.startSampling();
    onSample(1000);
    await vi.advanceTimersByTimeAsync(900);
    onSample(1000);
    await vi.advanceTimersByTimeAsync(900);
    expect(stopStreaming).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(stopStreaming).toHaveBeenCalledOnce();
    expect(readEchoTime).toHaveBeenCalled();
    source.dispose();
  });
});

/** Echo time, in microseconds, from a student standing `metres` away. */
const echoFrom = (metres: number): number => (metres * 2 * 1_000_000) / 344;

/**
 * The Bluetooth client with its radio replaced: `connect` succeeds, and reads
 * answer from `echo`, or time out the way the real client does when it is null.
 */
function mockBluetooth(): {
  echo: number | null;
  disconnect: ReturnType<typeof vi.fn>;
  connect: ReturnType<typeof vi.fn>;
} {
  const radio = {
    echo: echoFrom(1) as number | null,
    connect: vi.spyOn(BluetoothMotionSensor.prototype, "connect").mockResolvedValue(undefined),
    disconnect: vi.spyOn(BluetoothMotionSensor.prototype, "disconnect").mockResolvedValue(undefined),
  };
  vi.spyOn(BluetoothMotionSensor.prototype, "isConnected", "get").mockReturnValue(true);
  vi.spyOn(BluetoothMotionSensor.prototype, "readEchoTime").mockImplementation(() =>
    radio.echo === null
      ? new Promise((_resolve, reject) => setTimeout(() => reject(new Error("timed out")), 500))
      : Promise.resolve(radio.echo),
  );
  return radio;
}

describe("MotionSensorSource readings", () => {
  let radio: ReturnType<typeof mockBluetooth>;
  let source: MotionSensorSource;

  beforeEach(async () => {
    vi.useFakeTimers();
    radio = mockBluetooth();
    source = new MotionSensorSource();
    await source.connect();
  });

  afterEach(() => {
    source.dispose();
    vi.useRealTimers();
  });

  it("has no position until the first echo", async () => {
    expect(source.hasPositionProperty.value).toBe(false);
    expect(source.getCurrentPosition()).toBeNull();
    source.startSampling();
    await vi.advanceTimersByTimeAsync(0);
    expect(source.hasPositionProperty.value).toBe(true);
    expect(source.getCurrentPosition()).toBeCloseTo(1, 6);
  });

  it("holds the last position over one missed echo, then has none", async () => {
    source.startSampling();
    await vi.advanceTimersByTimeAsync(0);
    radio.echo = 0;
    await vi.advanceTimersByTimeAsync(100);
    expect(source.getCurrentPosition()).toBeCloseTo(1, 6);
    await vi.advanceTimersByTimeAsync(400);
    expect(source.getCurrentPosition()).toBeNull();
    // Still shown where the student was last seen, and still connected.
    expect(source.positionProperty.value).toBeCloseTo(1, 6);
    expect(source.connectionStateProperty.value).toBe(ConnectionState.CONNECTED);
  });

  it("does not take a distance inside the dead zone for a position", async () => {
    radio.echo = echoFrom(0.05);
    source.startSampling();
    await vi.advanceTimersByTimeAsync(200);
    expect(source.hasPositionProperty.value).toBe(false);
  });

  it("produces no score from a device that connects and stays silent", async () => {
    const silentModel = new MotionMatchModel({ sourceType: PositionSourceType.MOTION_SENSOR, source: source });
    source.startSampling();
    await vi.advanceTimersByTimeAsync(0);
    source.stopSampling();
    radio.echo = null;
    await vi.advanceTimersByTimeAsync(1000);

    silentModel.startRun();
    for (let i = 0; i < COUNTDOWN_S / SAMPLE_PERIOD_S; i++) {
      await vi.advanceTimersByTimeAsync(SAMPLE_PERIOD_S * 1000);
      silentModel.step(SAMPLE_PERIOD_S);
    }
    expect(silentModel.runStateProperty.value).toBe(RunState.READY);
    expect(silentModel.readingsLostProperty.value).toBe(true);
    expect(silentModel.scoreProperty.value).toBeNull();
    silentModel.profileProperty.reset();
  });

  it("starts a new run cleanly while an old read is still waiting", async () => {
    radio.echo = null;
    source.startSampling();
    await vi.advanceTimersByTimeAsync(100);
    source.stopSampling();
    radio.echo = echoFrom(1);
    source.startSampling();
    await vi.advanceTimersByTimeAsync(600);
    expect(source.connectionStateProperty.value).toBe(ConnectionState.CONNECTED);
    expect(source.getCurrentPosition()).toBeCloseTo(1, 6);
  });

  it("closes the device when reads keep failing", async () => {
    radio.echo = null;
    source.startSampling();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(source.connectionStateProperty.value).toBe(ConnectionState.ERROR);
    expect(source.errorProperty.value).toBe(SensorError.NOT_RESPONDING);
    expect(source.isAvailableProperty.value).toBe(false);
    expect(radio.disconnect).toHaveBeenCalledOnce();

    // Dismissing the picker afterwards leaves nothing connected.
    radio.connect.mockRejectedValueOnce(new DeviceSelectionCancelled());
    await source.connect();
    expect(source.connectionStateProperty.value).toBe(ConnectionState.DISCONNECTED);
    expect(source.errorProperty.value).toBeNull();
    expect(radio.disconnect).toHaveBeenCalledTimes(2);
  });

  it("reports a failed connection as a kind, with the detail in diagnostics", async () => {
    await source.disconnect();
    radio.connect.mockRejectedValueOnce(new Error("GATT operation failed"));
    await source.connect();
    expect(source.errorProperty.value).toBe(SensorError.CONNECT_FAILED);
    expect(source.diagnosticsProperty.value).toBe("GATT operation failed");
  });
});
