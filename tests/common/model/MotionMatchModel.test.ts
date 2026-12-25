/**
 * The run lifecycle.
 *
 * The rule these tests are really guarding is that a score on screen always
 * belongs to the curve and graph currently drawn. Everything else — countdown,
 * sample count, early stop — follows from the same state machine.
 */

import { BooleanProperty, NumberProperty } from "scenerystack/axon";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GraphMode } from "../../../src/common/model/GraphMode.js";
import { MotionMatchModel } from "../../../src/common/model/MotionMatchModel.js";
import { PointerPositionSource } from "../../../src/common/model/PointerPositionSource.js";
import { PositionSourceType, type TPositionSource } from "../../../src/common/model/PositionSource.js";
import { PROFILES } from "../../../src/common/model/profiles.js";
import { RunState } from "../../../src/common/model/RunState.js";
import { COUNTDOWN_S, RUN_DURATION_S, SAMPLE_PERIOD_S } from "../../../src/MotionMatchConstants.js";

/** Steps the model in sample-sized ticks, as the sim's clock does. */
function advance(model: MotionMatchModel, seconds: number): void {
  const ticks = Math.round(seconds / SAMPLE_PERIOD_S);
  for (let i = 0; i < ticks; i++) {
    model.step(SAMPLE_PERIOD_S);
  }
}

describe("MotionMatchModel", () => {
  let source: PointerPositionSource;
  let model: MotionMatchModel;

  beforeEach(() => {
    source = new PointerPositionSource();
    model = new MotionMatchModel({ sourceType: PositionSourceType.POINTER, source: source });
  });

  it("starts ready, with no score", () => {
    expect(model.runStateProperty.value).toBe(RunState.READY);
    expect(model.scoreProperty.value).toBeNull();
    expect(model.getTraceSamples()).toHaveLength(0);
  });

  it("runs countdown, then recording, then scored", () => {
    model.startRun();
    expect(model.runStateProperty.value).toBe(RunState.COUNTDOWN);

    advance(model, COUNTDOWN_S);
    expect(model.runStateProperty.value).toBe(RunState.RECORDING);

    advance(model, RUN_DURATION_S);
    expect(model.runStateProperty.value).toBe(RunState.SCORED);
    expect(model.scoreProperty.value).not.toBeNull();
  });

  it("samples the source only from Start through the end of the run", () => {
    const startSampling = vi.spyOn(source, "startSampling");
    const stopSampling = vi.spyOn(source, "stopSampling");
    model.startRun();
    expect(startSampling).toHaveBeenCalledOnce();
    expect(stopSampling).not.toHaveBeenCalled();

    advance(model, COUNTDOWN_S + RUN_DURATION_S);
    expect(stopSampling).toHaveBeenCalledOnce();
  });

  it("stops sampling when a run is abandoned during preparation", () => {
    const stopSampling = vi.spyOn(source, "stopSampling");
    model.startRun();
    model.abandonRun();
    expect(stopSampling).toHaveBeenCalledOnce();
  });

  it("counts down whole seconds while waiting", () => {
    model.startRun();
    expect(model.countdownProperty.value).toBe(COUNTDOWN_S);
    advance(model, 1);
    expect(model.countdownProperty.value).toBe(COUNTDOWN_S - 1);
  });

  it("records the run at the fixed sample rate", () => {
    model.startRun();
    advance(model, COUNTDOWN_S + RUN_DURATION_S);
    expect(model.getTraceSamples()).toHaveLength(RUN_DURATION_S / SAMPLE_PERIOD_S + 1);
    expect(model.getTraceSamples().at(-1)?.time).toBe(RUN_DURATION_S);
    expect(model.runTimeProperty.value).toBe(RUN_DURATION_S);
  });

  it("updates a provisional score throughout the official run", () => {
    source.walkerPositionProperty.value = model.profileProperty.value.position(0);
    model.startRun();
    expect(model.scoreProperty.value).toBeNull();

    advance(model, COUNTDOWN_S);
    expect(model.scoreProperty.value).toBe(100);

    source.walkerPositionProperty.value = 2;
    advance(model, 1);
    expect(model.scoreProperty.value).toBeLessThan(100);
  });

  it("shows an unscored trace during the three-second preparation period", () => {
    model.startRun();
    expect(model.getDisplayTraceSamples()[0]?.time).toBe(-COUNTDOWN_S);

    advance(model, 1);
    expect(model.getDisplayTraceSamples().at(-1)?.time).toBeCloseTo(-2, 10);
    expect(model.getTraceSamples()).toHaveLength(0);

    advance(model, COUNTDOWN_S - 1);
    expect(model.getDisplayTraceSamples().at(-1)?.time).toBe(0);
    expect(model.getTraceSamples()).toHaveLength(1);
  });

  it("clears preparation samples when a run is abandoned", () => {
    model.startRun();
    advance(model, 1);
    model.abandonRun();
    expect(model.getDisplayTraceSamples()).toHaveLength(0);
  });

  it("samples the source, so a perfectly walked curve scores 100", () => {
    // Profile C is "stand still" at 1 m; park the walker there and do nothing.
    const standStill = PROFILES.find((p) => p.letter === "C");
    expect(standStill).toBeDefined();
    if (standStill === undefined) {
      return;
    }
    model.profileProperty.value = standStill;
    source.walkerPositionProperty.value = standStill.position(0);

    model.startRun();
    advance(model, COUNTDOWN_S + RUN_DURATION_S);
    expect(model.scoreProperty.value).toBe(100);
  });

  describe.each([GraphMode.POSITION, GraphMode.VELOCITY])("in %s mode", (mode) => {
    it.each(PROFILES.map((profile) => ({ letter: profile.letter, profile: profile })))(
      "scores curve $letter 100 when it is walked exactly",
      ({ profile }) => {
        model.profileProperty.value = profile;
        model.graphModeProperty.value = mode;
        source.walkerPositionProperty.value = profile.position(0);
        model.startRun();
        advance(model, COUNTDOWN_S);
        for (let i = 1; i <= RUN_DURATION_S / SAMPLE_PERIOD_S; i++) {
          source.walkerPositionProperty.value = profile.position(i * SAMPLE_PERIOD_S);
          model.step(SAMPLE_PERIOD_S);
        }
        expect(model.runStateProperty.value).toBe(RunState.SCORED);
        expect(model.scoreProperty.value).toBe(100);
      },
    );

    it.each(PROFILES.map((profile) => ({ letter: profile.letter, profile: profile })))(
      "scores curve $letter low when the walker never moves, unless it says to stand still",
      ({ letter, profile }) => {
        model.profileProperty.value = profile;
        model.graphModeProperty.value = mode;
        source.walkerPositionProperty.value = profile.position(0);
        model.startRun();
        advance(model, COUNTDOWN_S + RUN_DURATION_S);
        if (letter === "C") {
          expect(model.scoreProperty.value).toBe(100);
        } else {
          expect(model.scoreProperty.value).toBeLessThan(50);
        }
      },
    );
  });

  it("never matches a steady walk by standing still in velocity mode", () => {
    model.graphModeProperty.value = GraphMode.VELOCITY;
    for (const letter of ["A", "B"]) {
      const profile = PROFILES.find((p) => p.letter === letter);
      if (profile === undefined) {
        throw new Error(`no curve ${letter}`);
      }
      model.profileProperty.value = profile;
      model.startRun();
      advance(model, COUNTDOWN_S + RUN_DURATION_S);
      expect(model.scoreProperty.value).toBe(0);
    }
  });

  it("rescores a finished run when the tolerance changes", () => {
    const tolerance = new NumberProperty(0.125);
    const tolerantSource = new PointerPositionSource();
    const tolerantModel = new MotionMatchModel({
      sourceType: PositionSourceType.POINTER,
      source: tolerantSource,
      positionToleranceProperty: tolerance,
    });
    const standStill = PROFILES.find((p) => p.letter === "C");
    if (standStill === undefined) {
      throw new Error("no curve C");
    }
    tolerantModel.profileProperty.value = standStill;
    tolerantSource.walkerPositionProperty.value = 1.2;
    tolerance.value = 0.15;
    expect(tolerantModel.scoreProperty.value).toBeNull();
    tolerantModel.startRun();
    advance(tolerantModel, COUNTDOWN_S + RUN_DURATION_S);
    expect(tolerantModel.scoreProperty.value).toBe(0);
    tolerance.value = 0.3;
    expect(tolerantModel.scoreProperty.value).toBe(100);
    tolerantModel.dispose();
    expect(tolerance.hasListeners()).toBe(false);
  });

  it("interrupts a run in progress but keeps a finished one", () => {
    model.startRun();
    advance(model, 1);
    model.interruptRun();
    expect(model.runStateProperty.value).toBe(RunState.READY);

    model.startRun();
    advance(model, COUNTDOWN_S + 1);
    model.interruptRun();
    expect(model.runStateProperty.value).toBe(RunState.READY);
    expect(model.getTraceSamples()).toHaveLength(0);

    model.startRun();
    advance(model, COUNTDOWN_S + RUN_DURATION_S);
    model.interruptRun();
    expect(model.runStateProperty.value).toBe(RunState.SCORED);
  });

  describe("when the source has no current position", () => {
    let current: number | null;
    beforeEach(() => {
      current = 1;
      vi.spyOn(source, "getCurrentPosition").mockImplementation(() => current as number);
      const standStill = PROFILES.find((p) => p.letter === "C");
      if (standStill !== undefined) {
        model.profileProperty.value = standStill;
      }
    });

    it("gives up at the end of the countdown if nothing ever arrived", () => {
      current = null;
      model.startRun();
      advance(model, COUNTDOWN_S);
      expect(model.runStateProperty.value).toBe(RunState.READY);
      expect(model.readingsLostProperty.value).toBe(true);
      expect(model.scoreProperty.value).toBeNull();

      current = 1;
      model.startRun();
      expect(model.readingsLostProperty.value).toBe(false);
    });

    it("leaves a short loss as an unscored gap", () => {
      model.startRun();
      advance(model, COUNTDOWN_S + 1);
      current = null;
      advance(model, 1);
      current = 1;
      advance(model, RUN_DURATION_S - 2);
      expect(model.runStateProperty.value).toBe(RunState.SCORED);
      expect(model.scoreProperty.value).toBe(100);
      const times = model.getTraceSamples().map((sample) => sample.time);
      expect(times).toHaveLength(RUN_DURATION_S / SAMPLE_PERIOD_S + 1 - 1 / SAMPLE_PERIOD_S);
      expect(times.some((time) => time > 1.01 && time < 1.99)).toBe(false);
      expect(times.at(-1)).toBe(RUN_DURATION_S);
    });

    it("gives up a recording that stays without readings", () => {
      model.startRun();
      advance(model, COUNTDOWN_S + 1);
      current = null;
      advance(model, 3);
      expect(model.runStateProperty.value).toBe(RunState.READY);
      expect(model.readingsLostProperty.value).toBe(true);
      expect(model.scoreProperty.value).toBeNull();
    });
  });

  it("draws the position values that it scores", () => {
    const profile = PROFILES.find((p) => p.letter === "C");
    expect(profile).toBeDefined();
    if (profile === undefined) {
      return;
    }
    model.profileProperty.value = profile;
    source.walkerPositionProperty.value = 1;
    model.startRun();
    advance(model, COUNTDOWN_S);
    source.walkerPositionProperty.value = 1.3;
    model.step(SAMPLE_PERIOD_S);
    expect(model.getTraceSamples().at(-1)?.value).toBe(1.3);
    expect(model.getDisplayTraceSamples().at(-1)?.value).toBe(1.3);
    expect(model.scoreProperty.value).toBeLessThan(100);
  });

  it("abandons an unscorable run when its source becomes unavailable", () => {
    const available = new BooleanProperty(true);
    const position = new NumberProperty(1);
    const sensorSource: TPositionSource = {
      sourceType: PositionSourceType.MOTION_SENSOR,
      positionProperty: position,
      isAvailableProperty: available,
      hasPositionProperty: available,
      getCurrentPosition: () => position.value,
      startSampling: () => undefined,
      stopSampling: () => undefined,
      step: () => undefined,
      reset: () => undefined,
      dispose: () => {
        position.dispose();
        available.dispose();
      },
    };
    const sensorModel = new MotionMatchModel({ sourceType: PositionSourceType.MOTION_SENSOR, source: sensorSource });
    sensorModel.startRun();
    advance(sensorModel, COUNTDOWN_S + 1);
    available.value = false;
    expect(sensorModel.runStateProperty.value).toBe(RunState.READY);
    expect(sensorModel.scoreProperty.value).toBeNull();
    expect(sensorModel.getTraceSamples()).toHaveLength(0);
    sensorModel.dispose();
  });

  it("scores a run stopped early on what was actually recorded", () => {
    model.startRun();
    advance(model, COUNTDOWN_S + 2);
    const recorded = model.getTraceSamples().length;
    model.stopRun();

    expect(model.runStateProperty.value).toBe(RunState.SCORED);
    expect(model.scoreProperty.value).not.toBeNull();
    expect(model.getTraceSamples()).toHaveLength(recorded);
  });

  it("clears the run when the profile changes", () => {
    model.startRun();
    advance(model, COUNTDOWN_S + RUN_DURATION_S);
    expect(model.scoreProperty.value).not.toBeNull();

    const other = PROFILES.find((p) => p !== model.profileProperty.value);
    expect(other).toBeDefined();
    if (other !== undefined) {
      model.profileProperty.value = other;
    }

    expect(model.runStateProperty.value).toBe(RunState.READY);
    expect(model.scoreProperty.value).toBeNull();
    expect(model.getTraceSamples()).toHaveLength(0);
  });

  it("clears the run when the graph mode changes", () => {
    model.startRun();
    advance(model, COUNTDOWN_S + RUN_DURATION_S);

    model.graphModeProperty.value = GraphMode.VELOCITY;

    expect(model.runStateProperty.value).toBe(RunState.READY);
    expect(model.scoreProperty.value).toBeNull();
    expect(model.getTraceSamples()).toHaveLength(0);
  });

  it("targets position or velocity according to the mode", () => {
    const profile = model.profileProperty.value;
    expect(model.getTargetFunction()(3)).toBeCloseTo(profile.position(3), 10);
    model.graphModeProperty.value = GraphMode.VELOCITY;
    expect(model.getTargetFunction()(3)).toBeCloseTo(profile.velocity(3), 10);
  });

  it("cannot start a second run while one is recording", () => {
    model.startRun();
    advance(model, COUNTDOWN_S + 1);
    const recorded = model.getTraceSamples().length;
    model.startRun();
    expect(model.getTraceSamples().length).toBeGreaterThanOrEqual(recorded);
    expect(model.runStateProperty.value).toBe(RunState.RECORDING);
  });

  it("ignores a huge dt rather than recording a backgrounded tab", () => {
    model.startRun();
    advance(model, COUNTDOWN_S);
    // A ten-second frame is a tab that was hidden, not ten seconds of walking.
    model.step(10);
    // One sample is captured at t = 0, then the clamped 0.25 s adds at most five.
    expect(model.getTraceSamples().length).toBeLessThanOrEqual(6);
  });

  it("try again returns to ready without touching the curve or mode", () => {
    model.graphModeProperty.value = GraphMode.VELOCITY;
    const profile = model.profileProperty.value;
    model.startRun();
    advance(model, COUNTDOWN_S + RUN_DURATION_S);

    model.abandonRun();

    expect(model.runStateProperty.value).toBe(RunState.READY);
    expect(model.scoreProperty.value).toBeNull();
    expect(model.graphModeProperty.value).toBe(GraphMode.VELOCITY);
    expect(model.profileProperty.value).toBe(profile);
  });

  it("reset returns everything to its starting state", () => {
    model.graphModeProperty.value = GraphMode.VELOCITY;
    model.startRun();
    advance(model, COUNTDOWN_S + 1);

    model.reset();

    expect(model.runStateProperty.value).toBe(RunState.READY);
    expect(model.graphModeProperty.value).toBe(GraphMode.POSITION);
    expect(model.scoreProperty.value).toBeNull();
  });
});
