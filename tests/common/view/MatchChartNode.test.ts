import { describe, expect, it } from "vitest";
import { formatTick } from "../../../src/common/view/MatchChartNode.js";
import {
  MATCH_CHART_NODE_SETTINGS,
  POSITION_TICK_SPACING_M,
  VELOCITY_TICK_SPACING_MPS,
} from "../../../src/MotionMatchConstants.js";

describe("formatTick", () => {
  it.each([
    [VELOCITY_TICK_SPACING_MPS, MATCH_CHART_NODE_SETTINGS.VELOCITY_TICK_DECIMAL_PLACES],
    [POSITION_TICK_SPACING_M, MATCH_CHART_NODE_SETTINGS.TICK_DECIMAL_PLACES],
  ])("prints every multiple of %f exactly", (spacing, decimalPlaces) => {
    for (let i = -4; i <= 4; i++) {
      expect(Number(formatTick(i * spacing, decimalPlaces))).toBeCloseTo(i * spacing, 10);
    }
  });
});
