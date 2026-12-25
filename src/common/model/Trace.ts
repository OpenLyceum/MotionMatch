import { TRACE_SETTINGS } from "../../MotionMatchConstants.js";
/**
 * Trace.ts
 *
 * The student's recorded run: position sampled on the model's fixed clock, plus
 * the velocity derived from it. Sample times may skip: when the sensor had no
 * position to give, there is a gap, not an invented sample.
 *
 * Velocity is always differentiated here, host-side, even on the Motion Sensor
 * screen where the device could report its own. Two reasons: the sensor's
 * derivative uses a different window from ours, so scores would not be
 * comparable between the two screens; and reading one measurement per BLE round
 * trip instead of three keeps the poll rate up.
 */

import { DERIVATIVE_WINDOW_SAMPLES, SAMPLE_PERIOD_S } from "../../MotionMatchConstants.js";
import { differentiate, type Sample, splitAtGaps } from "./motionMath.js";

/** Neighbouring samples farther apart than this, in seconds, have a gap between them. */
export const MAXIMUM_SAMPLE_SPACING_S = TRACE_SETTINGS.GAP_THRESHOLD_PERIODS * SAMPLE_PERIOD_S;

export class Trace {
  /** Position samples, in metres, in recording order. */
  private samples: Sample[] = [];

  /** Cached velocity series; invalidated whenever a sample is added. */
  private velocityCache: Sample[] | null = null;

  /** Records one position sample. */
  public add(time: number, position: number): void {
    this.samples.push({ time: time, value: position });
    this.velocityCache = null;
  }

  /** Discards the run. */
  public clear(): void {
    this.samples = [];
    this.velocityCache = null;
  }

  public get isEmpty(): boolean {
    return this.samples.length === 0;
  }

  /** The recorded position series. */
  public getPositionSamples(): readonly Sample[] {
    return this.samples;
  }

  /**
   * Centered velocity from raw positions; the newest edge is revised as samples
   * arrive. Each stretch between gaps is differentiated on its own, so a gap
   * never turns into a slope. A lone sample between gaps has no slope to give
   * and is left out.
   */
  public getVelocitySamples(): readonly Sample[] {
    if (this.velocityCache === null) {
      const segments = splitAtGaps(this.samples, MAXIMUM_SAMPLE_SPACING_S);
      const usable = segments.length === 1 ? segments : segments.filter((segment) => segment.length > 1);
      this.velocityCache = usable.flatMap((segment) => differentiate(segment, DERIVATIVE_WINDOW_SAMPLES));
    }
    return this.velocityCache;
  }
}
