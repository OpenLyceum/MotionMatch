/**
 * motionMath.ts
 *
 * Numerical helpers shared by the trace and the scorer. Pure functions with no
 * SceneryStack imports, so they are cheap to unit-test.
 */

/** One sample of a time series. */
export type Sample = {
  readonly time: number;
  readonly value: number;
};

/** Slack when deciding whether a sample time is a whole multiple of an interval. */
const INTERVAL_EPSILON = 1e-6;

/**
 * Least-squares slope of `points`, i.e. the best-fit derivative over the whole
 * window. Returns 0 when there are fewer than two points or the times are
 * degenerate, which is the right answer for a stationary or empty window and
 * avoids a division by zero at the ends of a trace.
 * @internal Exported for unit tests; not part of the application API.
 */
export function estimateDerivative(points: readonly Sample[]): number {
  const n = points.length;
  if (n < 2) {
    return 0;
  }

  let sumT = 0;
  let sumV = 0;
  for (const point of points) {
    sumT += point.time;
    sumV += point.value;
  }
  const meanT = sumT / n;
  const meanV = sumV / n;

  let numerator = 0;
  let denominator = 0;
  for (const point of points) {
    const dt = point.time - meanT;
    numerator += dt * (point.value - meanV);
    denominator += dt * dt;
  }

  return denominator === 0 ? 0 : numerator / denominator;
}

/**
 * Cuts a time series wherever two neighbours are more than `maximumSpacing`
 * apart, so nothing downstream draws or differentiates across missing samples.
 */
export function splitAtGaps(samples: readonly Sample[], maximumSpacing: number): Sample[][] {
  const segments: Sample[][] = [];
  let segment: Sample[] = [];
  let previousTime: number | null = null;
  for (const sample of samples) {
    if (previousTime === null || sample.time - previousTime > maximumSpacing) {
      segment = [];
      segments.push(segment);
    }
    segment.push(sample);
    previousTime = sample.time;
  }
  return segments;
}

/**
 * The samples whose times are whole multiples of `interval`. Selected by time
 * rather than by index, so a gap in the series cannot shift the later ones.
 */
export function samplesAtInterval(samples: readonly Sample[], interval: number): Sample[] {
  return samples.filter((sample) => {
    const multiple = sample.time / interval;
    return Math.abs(multiple - Math.floor(multiple + 0.5)) < INTERVAL_EPSILON;
  });
}

/**
 * Rate at which the least-squares slope of `points` changes with time, i.e. the
 * second derivative of the best-fit parabola. `points` must be uniformly spaced.
 * Returns 0 for fewer than three points.
 */
function estimateSecondDerivative(points: readonly Sample[]): number {
  const n = points.length;
  if (n < 3) {
    return 0;
  }
  const meanT = points.reduce((sum, point) => sum + point.time, 0) / n;
  const meanSquare = points.reduce((sum, point) => sum + (point.time - meanT) ** 2, 0) / n;
  let numerator = 0;
  let denominator = 0;
  for (const point of points) {
    // For uniform spacing this is orthogonal to a constant and to a line.
    const quadratic = (point.time - meanT) ** 2 - meanSquare;
    numerator += quadratic * point.value;
    denominator += quadratic * quadratic;
  }
  return denominator === 0 ? 0 : (2 * numerator) / denominator;
}

/**
 * Differentiates a uniformly sampled series with a centered least-squares
 * window of `windowSize` samples. Near the ends the window slides inward rather
 * than shrinking, so every sample gets a slope estimated from the same number
 * of points — a shrinking window would make the first and last samples much
 * noisier than the rest, exactly where a turnaround often is.
 *
 * A window that has slid is centered up to two samples away from the sample it
 * serves. Its slope is carried back to that sample with the window's own
 * curvature, or an accelerating walker would be 0.1 s out of step at both ends.
 */
export function differentiate(samples: readonly Sample[], windowSize: number): Sample[] {
  const n = samples.length;
  if (n === 0) {
    return [];
  }
  if (n === 1) {
    const only = samples[0];
    return only === undefined ? [] : [{ time: only.time, value: 0 }];
  }

  const width = Math.min(windowSize, n);
  const half = Math.floor(width / 2);

  return samples.map((sample, i) => {
    const start = Math.min(Math.max(i - half, 0), n - width);
    const window = samples.slice(start, start + width);
    const slope = estimateDerivative(window);
    if (start === i - half) {
      return { time: sample.time, value: slope };
    }
    const meanT = window.reduce((sum, point) => sum + point.time, 0) / width;
    return { time: sample.time, value: slope + estimateSecondDerivative(window) * (sample.time - meanT) };
  });
}
