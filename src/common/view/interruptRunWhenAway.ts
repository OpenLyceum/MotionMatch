/**
 * interruptRunWhenAway.ts
 *
 * Ends a run in progress when the student leaves its screen or hides the page.
 *
 * A screen that is not showing is not stepped, so its run would stand still
 * while a sensor went on ranging, and would later resume as if no time had
 * passed, joining two separate moments into one trace.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import type { MotionMatchModel } from "../model/MotionMatchModel.js";

/** The part of a joist Screen this needs. `model` throws until `hasModel()`. */
type ScreenWithRun = {
  readonly activeProperty: TReadOnlyProperty<boolean>;
  hasModel(): boolean;
  readonly model: Pick<MotionMatchModel, "interruptRun">;
};

/** Screens live as long as the page, so neither listener is ever removed. */
export function interruptRunWhenAway(screen: ScreenWithRun): void {
  const interrupt = () => {
    if (screen.hasModel()) {
      screen.model.interruptRun();
    }
  };
  screen.activeProperty.lazyLink((isActive) => {
    if (!isActive) {
      interrupt();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      interrupt();
    }
  });
}
