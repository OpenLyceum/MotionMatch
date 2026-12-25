import { describe, expect, it } from "vitest";
import { Trace } from "../../../src/common/model/Trace.js";
import { SAMPLE_PERIOD_S } from "../../../src/MotionMatchConstants.js";

describe("Trace", () => {
  it("does not turn a gap into a velocity", () => {
    const trace = new Trace();
    // Standing at 0.5 m, unseen for a second, then standing at 1.5 m.
    for (let i = 0; i < 10; i++) {
      trace.add(i * SAMPLE_PERIOD_S, 0.5);
    }
    for (let i = 30; i < 40; i++) {
      trace.add(i * SAMPLE_PERIOD_S, 1.5);
    }
    const velocities = trace.getVelocitySamples();
    expect(velocities).toHaveLength(20);
    for (const { value } of velocities) {
      expect(value).toBeCloseTo(0, 10);
    }
  });

  it("gives no velocity to a lone sample between gaps", () => {
    const trace = new Trace();
    for (const i of [0, 1, 2, 10, 20, 21, 22]) {
      trace.add(i * SAMPLE_PERIOD_S, 1);
    }
    expect(trace.getVelocitySamples()).toHaveLength(6);
  });
});
