/**
 * The numerical helpers underneath the velocity trace.
 */

import { describe, expect, it } from "vitest";
import {
  differentiate,
  estimateDerivative,
  type Sample,
  samplesAtInterval,
  splitAtGaps,
} from "../../../src/common/model/motionMath.js";

function ramp(slope: number, count: number, dt = 0.05): Sample[] {
  return Array.from({ length: count }, (_, i) => ({ time: i * dt, value: slope * i * dt }));
}

describe("estimateDerivative", () => {
  it("recovers the slope of a straight line", () => {
    expect(estimateDerivative(ramp(3, 5))).toBeCloseTo(3, 10);
  });

  it("returns 0 for a stationary window", () => {
    expect(estimateDerivative(ramp(0, 5))).toBe(0);
  });

  it("returns 0 rather than dividing by zero on a degenerate window", () => {
    expect(estimateDerivative([{ time: 1, value: 5 }])).toBe(0);
    expect(estimateDerivative([])).toBe(0);
    expect(
      estimateDerivative([
        { time: 1, value: 5 },
        { time: 1, value: 7 },
      ]),
    ).toBe(0);
  });
});

describe("differentiate", () => {
  it("returns one value per input sample", () => {
    expect(differentiate(ramp(2, 20), 5)).toHaveLength(20);
  });

  it("recovers a constant slope everywhere, including at the ends", () => {
    for (const { value } of differentiate(ramp(2, 20), 5)) {
      expect(value).toBeCloseTo(2, 8);
    }
  });

  it("keeps the sample times of the input", () => {
    const input = ramp(2, 6);
    const output = differentiate(input, 5);
    expect(output.map((s) => s.time)).toEqual(input.map((s) => s.time));
  });

  it("handles inputs shorter than the window", () => {
    expect(differentiate(ramp(2, 2), 5)).toHaveLength(2);
    expect(differentiate(ramp(2, 1), 5)[0]?.value).toBe(0);
    expect(differentiate([], 5)).toEqual([]);
  });

  it("follows a changing slope", () => {
    // v(t) = 2t for x(t) = t², sampled at 20 Hz.
    const parabola: Sample[] = Array.from({ length: 41 }, (_, i) => {
      const t = i * 0.05;
      return { time: t, value: t * t };
    });
    const velocity = differentiate(parabola, 5);
    // The ends count too: a window that has slid inward still answers for its own sample.
    for (let i = 0; i < parabola.length; i++) {
      const sample = velocity[i];
      expect(sample).toBeDefined();
      if (sample !== undefined) {
        expect(sample.value).toBeCloseTo(2 * sample.time, 2);
      }
    }
  });
});

describe("splitAtGaps", () => {
  it("cuts only where samples are missing", () => {
    const samples = ramp(1, 6).filter((_sample, i) => i !== 3);
    expect(splitAtGaps(samples, 0.075).map((segment) => segment.length)).toEqual([3, 2]);
    expect(splitAtGaps(ramp(1, 6), 0.075)).toHaveLength(1);
    expect(splitAtGaps([], 0.075)).toEqual([]);
  });
});

describe("samplesAtInterval", () => {
  it("picks whole multiples of the interval by time, whatever is missing", () => {
    const samples = ramp(1, 61).filter((_sample, i) => i < 5 || i > 10);
    expect(samplesAtInterval(samples, 1).map((sample) => Math.round(sample.time))).toEqual([0, 1, 2, 3]);
  });

  it("invents no point at the end of an unfinished run", () => {
    expect(samplesAtInterval(ramp(1, 20), 1)).toHaveLength(1);
  });
});
