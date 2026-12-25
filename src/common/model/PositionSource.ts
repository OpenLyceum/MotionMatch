/**
 * PositionSource.ts
 *
 * The seam that lets the Simulation screen and the Motion Sensor screen run the
 * same model, the same chart, and the same scorer. A source answers one
 * question — where is the walker right now, in metres from the sensor — and the
 * model samples that answer on its own fixed clock.
 *
 * ── Why "latest value", not a running total ───────────────────────────────────
 * RadioactivityAndStatistics solves the same problem with a monotonically
 * increasing count, so that a mismatch between the sim's clock and the device's
 * clock cannot lose events. That trick is specific to *counting*: totals can be
 * differenced over any interval. Position is a continuous signal that is sampled,
 * not accumulated, so the contract here is deliberately different — the source
 * publishes its most recent reading and the model decides when to look. A
 * reading that is too old to describe the present is no longer an answer, so
 * `getCurrentPosition` returns null rather than repeating it.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import MotionMatchNamespace from "../../MotionMatchNamespace.js";

export const PositionSourceType = {
  /** Driven by mouse, touch, or keyboard on the walker. */
  POINTER: "pointer",
  /** Driven by a PASCO Wireless Motion Sensor over Web Bluetooth. */
  MOTION_SENSOR: "motionSensor",
} as const;

export type PositionSourceTypeValue = (typeof PositionSourceType)[keyof typeof PositionSourceType];

export type TPositionSource = {
  readonly sourceType: PositionSourceTypeValue;

  /** Most recent reading, in metres from the sensor, however old. For display. */
  readonly positionProperty: TReadOnlyProperty<number>;

  /**
   * Whether `positionProperty` holds a real reading yet. Always true for the
   * pointer; false on the sensor screen until the first echo comes back.
   */
  readonly hasPositionProperty: TReadOnlyProperty<boolean>;

  /** Where the walker is now, in metres, or null when the source cannot say. */
  getCurrentPosition(): number | null;

  /**
   * Whether the source can currently supply readings. The pointer source is
   * always available; the sensor source is available only while connected.
   * A run cannot start unless this is true.
   */
  readonly isAvailableProperty: TReadOnlyProperty<boolean>;

  /** Begins acquiring live positions for a run. Pointer sources need no setup. */
  startSampling(): void;

  /** Stops acquiring positions, leaving the most recent value displayed. */
  stopSampling(): void;

  /**
   * Advances a source that runs on the sim's clock. Hardware sources ignore it
   * because their acquisition is controlled by startSampling/stopSampling.
   */
  step(dt: number): void;

  reset(): void;
  dispose(): void;
};

MotionMatchNamespace.register("PositionSourceType", PositionSourceType);
