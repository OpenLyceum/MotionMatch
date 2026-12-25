/**
 * MotionMatchHotkeyData.ts
 *
 * The walker's keys, in one place: PlayAreaNode listens for them and the
 * keyboard-help dialog documents them.
 */

import { HotkeyData, type OneKeyStroke } from "scenerystack/scenery";
import { StringManager } from "../../i18n/StringManager.js";

const strings = StringManager.getInstance().getCommonA11yStrings().keyboardHelp;
const REPO_NAME = "motion-match";

/** Keys that pick a walking speed, slowest first. One per entry of WALKING_SPEEDS_MPS. */
export const WALKING_SPEED_KEYS: readonly OneKeyStroke[] = ["1", "2", "3"];

export const MotionMatchHotkeyData = {
  /** Bound by the walker's KeyboardDragListener. */
  MOVE_WALKER: new HotkeyData({
    keys: ["arrowLeft", "arrowRight", "a", "d"],
    repoName: REPO_NAME,
    keyboardHelpDialogLabelStringProperty: strings.moveWalkerStringProperty,
  }),
  /** Bound by the walker's KeyboardDragListener. */
  MOVE_WALKER_SLOWER: new HotkeyData({
    keys: ["shift+arrowLeft", "shift+arrowRight", "shift+a", "shift+d"],
    repoName: REPO_NAME,
    keyboardHelpDialogLabelStringProperty: strings.moveWalkerSlowerStringProperty,
  }),
  WALKING_SPEED: new HotkeyData({
    keys: [...WALKING_SPEED_KEYS],
    repoName: REPO_NAME,
    keyboardHelpDialogLabelStringProperty: strings.walkingSpeedStringProperty,
  }),
};
