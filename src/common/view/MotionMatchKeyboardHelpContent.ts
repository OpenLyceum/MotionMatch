/**
 * MotionMatchKeyboardHelpContent.ts
 *
 * The navigation-bar "?" dialog, shared by both screens.
 *
 * The walker is the sim's primary input on the Simulation screen, so its keys
 * come first there. On the Motion Sensor screen the walker follows the hardware
 * and has no keys, so the section is left out.
 */

import {
  BasicActionsKeyboardHelpSection,
  ComboBoxKeyboardHelpSection,
  KeyboardHelpSection,
  KeyboardHelpSectionRow,
  TimeControlsKeyboardHelpSection,
  TwoColumnKeyboardHelpContent,
} from "scenerystack/scenery-phet";
import { StringManager } from "../../i18n/StringManager.js";
import { MotionMatchHotkeyData } from "./MotionMatchHotkeyData.js";

export type MotionMatchKeyboardHelpContentOptions = {
  /** True where the walker is moved from the keyboard. */
  readonly hasMovableWalker: boolean;
};

export class MotionMatchKeyboardHelpContent extends TwoColumnKeyboardHelpContent {
  public constructor(options: MotionMatchKeyboardHelpContentOptions) {
    const strings = StringManager.getInstance().getCommonA11yStrings().keyboardHelp;
    const walkerSections = options.hasMovableWalker
      ? [
          new KeyboardHelpSection(strings.walkerHeadingStringProperty, [
            KeyboardHelpSectionRow.fromHotkeyData(MotionMatchHotkeyData.MOVE_WALKER),
            KeyboardHelpSectionRow.fromHotkeyData(MotionMatchHotkeyData.MOVE_WALKER_SLOWER),
            KeyboardHelpSectionRow.fromHotkeyData(MotionMatchHotkeyData.WALKING_SPEED),
          ]),
        ]
      : [];
    super(
      [...walkerSections, new ComboBoxKeyboardHelpSection()],
      [new TimeControlsKeyboardHelpSection(), new BasicActionsKeyboardHelpSection({ withCheckboxContent: true })],
    );
  }
}
