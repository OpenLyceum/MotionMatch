import { BooleanProperty } from "scenerystack/axon";
import { describe, expect, it, vi } from "vitest";
import { interruptRunWhenAway } from "../../../src/common/view/interruptRunWhenAway.js";

function hidePage(): void {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("interruptRunWhenAway", () => {
  it("interrupts the run when the screen is left or the page is hidden", () => {
    const interruptRun = vi.fn();
    const activeProperty = new BooleanProperty(true);
    interruptRunWhenAway({
      activeProperty: activeProperty,
      hasModel: () => true,
      model: { interruptRun: interruptRun },
    });

    activeProperty.value = false;
    expect(interruptRun).toHaveBeenCalledTimes(1);
    activeProperty.value = true;
    expect(interruptRun).toHaveBeenCalledTimes(1);
    hidePage();
    expect(interruptRun).toHaveBeenCalledTimes(2);
  });

  it("does nothing before the model exists", () => {
    const interruptRun = vi.fn();
    interruptRunWhenAway({
      activeProperty: new BooleanProperty(true),
      hasModel: () => false,
      model: { interruptRun: interruptRun },
    });
    hidePage();
    expect(interruptRun).not.toHaveBeenCalled();
  });
});
