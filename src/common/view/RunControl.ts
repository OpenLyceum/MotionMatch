import { RUN_CONTROL_SETTINGS } from "../../MotionMatchConstants.js";
/**
 * RunControl.ts
 *
 * Start or pause the run with the standard play/pause control, then try again.
 *
 * ── The score is only ever the current run ────────────────────────────────────
 * Nothing is stored. There is no name to enter, no leaderboard, no history to
 * page through: the live number becomes final when a run ends, and it is gone the moment
 * the student picks a different curve, switches to velocity, or presses Try
 * Again. That is the whole scoring feature, deliberately.
 */

import { BooleanProperty, DerivedProperty } from "scenerystack/axon";
import { RichText, Text, VBox } from "scenerystack/scenery";
import { PhetFont, PlayPauseButton } from "scenerystack/scenery-phet";
import { RectangularPushButton } from "scenerystack/sun";
import { FLAT_PANEL_PUSH_BUTTON_OPTIONS, LIGHT_SURFACE_TEXT_FILL } from "../../common/MotionMatchButtonOptions.js";
import { MotionMatchPanel } from "../../common/MotionMatchPanel.js";
import type { ScreenA11yStrings } from "../../i18n/StringManager.js";
import { StringManager } from "../../i18n/StringManager.js";
import MotionMatchColors from "../../MotionMatchColors.js";
import { CONTROL_PANEL_WIDTH, COUNTDOWN_S } from "../../MotionMatchConstants.js";
import type { MotionMatchModel } from "../model/MotionMatchModel.js";
import { PositionSourceType } from "../model/PositionSource.js";
import { RunState } from "../model/RunState.js";
import { createCurrentDetailsProperty } from "./currentDetailsProperty.js";

const SCORE_FONT = new PhetFont({ size: RUN_CONTROL_SETTINGS.SCORE_FONT_SIZE, weight: "bold" });
const MESSAGE_FONT = new PhetFont(RUN_CONTROL_SETTINGS.MESSAGE_FONT_SIZE);

export class RunControl extends MotionMatchPanel {
  /** Exposed so the ScreenView can order them in the PDOM. */
  public readonly playPauseButton: PlayPauseButton;
  public readonly tryAgainButton: RectangularPushButton;

  private readonly disposeRunControl: () => void;

  public constructor(model: MotionMatchModel, a11y: ScreenA11yStrings) {
    const strings = StringManager.getInstance();
    const runStrings = strings.getRunStrings();

    // Each button hides when the other takes its place, and hiding a focused
    // button drops focus to the page. Whether one had focus is noted here, ahead
    // of the Properties below that do the hiding; the focus is moved afterwards.
    let runButtonHadFocus = false;
    const noteFocus = () => {
      runButtonHadFocus = playPauseButton.focused || tryAgainButton.focused;
    };
    model.runStateProperty.lazyLink(noteFocus);

    const isScoredProperty = new DerivedProperty([model.runStateProperty], (state) => state === RunState.SCORED);
    const isCountingDownProperty = new DerivedProperty(
      [model.runStateProperty],
      (state) => state === RunState.COUNTDOWN,
    );

    const isPlayingProperty = new BooleanProperty(false);
    const showPlayPauseProperty = new DerivedProperty(
      [model.runStateProperty],
      (state) => state === RunState.READY || state === RunState.COUNTDOWN || state === RunState.RECORDING,
    );
    const playPauseEnabledProperty = new DerivedProperty(
      [model.canStartProperty, model.runStateProperty],
      (canStart, state) => canStart || state === RunState.COUNTDOWN || state === RunState.RECORDING,
    );
    // Pressing the button says what the run is doing now, in place of the stock
    // "Sim Playing" and "Sim Paused".
    const currentDetails = createCurrentDetailsProperty(model, a11y);
    const playPauseButton = new PlayPauseButton(isPlayingProperty, {
      ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
      radius: RUN_CONTROL_SETTINGS.PLAY_PAUSE_BUTTON_RADIUS,
      startPlayingAccessibleName: a11y.controls.startButtonStringProperty,
      endPlayingAccessibleName: a11y.controls.stopButtonStringProperty,
      accessibleContextResponse: currentDetails.property,
      visibleProperty: showPlayPauseProperty,
      enabledProperty: playPauseEnabledProperty,
    });

    const playingListener = (isPlaying: boolean) => {
      if (isPlaying) {
        model.startRun();
      } else if (model.runStateProperty.value === RunState.COUNTDOWN) {
        model.abandonRun();
      } else if (model.runStateProperty.value === RunState.RECORDING) {
        model.stopRun();
      }
    };
    isPlayingProperty.lazyLink(playingListener);

    const stateListener = (state: string) => {
      isPlayingProperty.value = state === RunState.COUNTDOWN || state === RunState.RECORDING;
    };
    model.runStateProperty.link(stateListener);

    const tryAgainLabel = new Text(runStrings.tryAgainStringProperty, {
      font: new PhetFont(RUN_CONTROL_SETTINGS.TRY_AGAIN_BUTTON_FONT_SIZE),
      fill: LIGHT_SURFACE_TEXT_FILL,
    });
    const tryAgainButton = new RectangularPushButton({
      ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
      content: tryAgainLabel,
      listener: () => model.abandonRun(),
      accessibleName: a11y.controls.tryAgainButtonStringProperty,
      visibleProperty: isScoredProperty,
    });

    // The countdown reads "Get ready…" plus the seconds remaining, so the
    // number is never alone on screen without an explanation.
    const countdownProperty = new DerivedProperty(
      [model.countdownProperty, runStrings.getReadyStringProperty],
      (count, getReady) => `${getReady} ${count}`,
    );
    const countdownText = new Text(countdownProperty, {
      font: SCORE_FONT,
      fill: MotionMatchColors.accentColorProperty,
      visibleProperty: isCountingDownProperty,
      maxWidth: CONTROL_PANEL_WIDTH - RUN_CONTROL_SETTINGS.COUNTDOWN_TEXT_MAX_WIDTH_OFFSET,
    });

    // Only the sensor screen can be unable to start, and only for one reason:
    // nothing is connected yet. Saying so beats a disabled button with no
    // explanation.
    const needsSensorProperty = new DerivedProperty(
      [model.source.isAvailableProperty],
      (available) => model.sourceType === PositionSourceType.MOTION_SENSOR && !available,
    );
    const connectFirstText = new Text(runStrings.connectFirstStringProperty, {
      font: MESSAGE_FONT,
      fill: MotionMatchColors.textColorProperty,
      visibleProperty: needsSensorProperty,
      maxWidth: CONTROL_PANEL_WIDTH - RUN_CONTROL_SETTINGS.CONNECT_FIRST_TEXT_MAX_WIDTH_OFFSET,
    });

    const readingsLostText = new RichText(runStrings.readingsLostStringProperty, {
      font: MESSAGE_FONT,
      fill: MotionMatchColors.textColorProperty,
      visibleProperty: model.readingsLostProperty,
      align: "center",
      lineWrap: CONTROL_PANEL_WIDTH - RUN_CONTROL_SETTINGS.READINGS_LOST_TEXT_LINE_WRAP_OFFSET,
    });

    const content = new VBox({
      align: "center",
      spacing: RUN_CONTROL_SETTINGS.CONSTRUCTOR_SPACING,
      preferredWidth: CONTROL_PANEL_WIDTH - 24,
      stretch: false,
      children: [playPauseButton, tryAgainButton, countdownText, connectFirstText, readingsLostText],
    });

    super(content, { minWidth: CONTROL_PANEL_WIDTH });

    this.playPauseButton = playPauseButton;
    this.tryAgainButton = tryAgainButton;

    const moveFocus = () => {
      if (!runButtonHadFocus) {
        return;
      }
      if (tryAgainButton.visible && !tryAgainButton.focused) {
        tryAgainButton.focus();
      } else if (playPauseButton.visible && !playPauseButton.focused) {
        playPauseButton.focus();
      }
    };
    model.runStateProperty.lazyLink(moveFocus);

    // The start button's own response is the whole "Starting in 3" sentence; after
    // that just the numbers, so each one lands on its second. The end of the run
    // is announced by the score card.
    const announceCountdown = (count: number) => {
      if (count > 0 && count < COUNTDOWN_S) {
        this.addAccessibleContextResponse(String(count));
      }
    };
    model.countdownProperty.lazyLink(announceCountdown);
    const announceRecording = (state: string) => {
      if (state === RunState.RECORDING) {
        this.addAccessibleContextResponse(strings.getCommonA11yStrings().recordingStartedStringProperty.value);
      }
    };
    model.runStateProperty.lazyLink(announceRecording);
    const announceReadingsLost = (readingsLost: boolean) => {
      if (readingsLost) {
        this.addAccessibleContextResponse(runStrings.readingsLostStringProperty.value);
      }
    };
    model.readingsLostProperty.lazyLink(announceReadingsLost);

    this.disposeRunControl = () => {
      model.runStateProperty.unlink(noteFocus);
      model.runStateProperty.unlink(moveFocus);
      model.countdownProperty.unlink(announceCountdown);
      model.runStateProperty.unlink(announceRecording);
      model.readingsLostProperty.unlink(announceReadingsLost);
      model.runStateProperty.unlink(stateListener);
      isPlayingProperty.unlink(playingListener);
      playPauseButton.dispose();
      tryAgainButton.dispose();
      tryAgainLabel.dispose();
      countdownText.dispose();
      connectFirstText.dispose();
      readingsLostText.dispose();
      currentDetails.dispose();
      content.dispose();
      for (const property of [
        isScoredProperty,
        isCountingDownProperty,
        showPlayPauseProperty,
        playPauseEnabledProperty,
        countdownProperty,
        needsSensorProperty,
      ]) {
        property.dispose();
      }
      isPlayingProperty.dispose();
    };
  }

  public override dispose(): void {
    this.disposeRunControl();
    super.dispose();
  }
}
