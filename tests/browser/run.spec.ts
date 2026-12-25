/** What only a real browser shows: tab order, focus, announcements and layout. */

import { expect, type Page, test } from "@playwright/test";
import type { Bounds2 } from "scenerystack/dot";
import type { MotionMatchModel } from "../../src/common/model/MotionMatchModel.js";

type SimulationWindow = {
  announcements: string[];
  phet: { joist: { sim: { selectedScreenProperty: { value: { model: MotionMatchModel } } } } };
};

/** Records every text put in an aria-live region from now on. */
async function recordAnnouncements(page: Page): Promise<void> {
  await page.evaluate(() => {
    const announcements: string[] = [];
    (window as unknown as SimulationWindow).announcements = announcements;
    for (const region of document.querySelectorAll("[aria-live]")) {
      new MutationObserver(() => {
        const text = region.textContent?.trim();
        if (text) {
          announcements.push(text);
        }
      }).observe(region, { childList: true, characterData: true, subtree: true });
    }
  });
}

test("the controls come in task order, starting with the described curve chooser", async ({ page }) => {
  await page.goto("/?screens=1&ea");
  const start = page.getByRole("button", { name: "Start the run" });
  await start.waitFor({ state: "attached" });
  const stops = [
    page.getByRole("button", { name: "A — Walk away at a steady pace" }),
    page.getByRole("button", { name: /Switch to Velocity/ }),
    page.getByRole("checkbox", { name: "Show motion diagram" }),
    page.getByRole("checkbox", { name: "Show velocity vectors" }),
    page.getByRole("checkbox", { name: "Show points on graph" }),
    start,
    page.getByRole("application", { name: "Walker" }),
  ];
  for (const stop of stops) {
    await page.keyboard.press("Tab");
    await expect(stop).toBeFocused();
  }
  await expect(page.getByRole("checkbox", { name: "Show points on graph" })).toBeEnabled();
});

test("a run is announced from countdown to score, and focus moves to Try Again", async ({ page }) => {
  await page.goto("/?screens=1&ea");
  const start = page.getByRole("button", { name: "Start the run" });
  await start.waitFor({ state: "attached" });
  await recordAnnouncements(page);
  await start.press("Enter");
  const tryAgain = page.getByRole("button", { name: "Clear the run and try again" });
  await expect(tryAgain).toBeFocused({ timeout: 40_000 });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as SimulationWindow).announcements.join(" | ")))
    .toMatch(/Starting in 3\..*2.*1.*Recording\..*Run finished\./);
  await tryAgain.press("Enter");
  await expect(start).toBeFocused();
});

test("the walker says where it is", async ({ page }) => {
  await page.goto("/?screens=1&ea");
  const walker = page.getByRole("application", { name: "Walker" });
  await walker.waitFor({ state: "attached" });
  await recordAnnouncements(page);
  await walker.focus();
  await page.keyboard.press("ArrowRight", { delay: 1000 });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as SimulationWindow).announcements))
    .toEqual([expect.stringMatching(/^0\.25 meters/), expect.stringMatching(/^0\.[4-9]\d meters/)]);
});

test("leaving the screen ends the run in progress", async ({ page }) => {
  await page.goto("/?homeScreen=false&ea");
  await page.getByRole("button", { name: "Start the run" }).first().press("Enter", { timeout: 20_000 });
  const runState = await page.evaluate(() => {
    const sim = (window as unknown as SimulationWindow).phet.joist.sim;
    const { model } = sim.selectedScreenProperty.value;
    const before = model.runStateProperty.value;
    const screens = (sim as unknown as { simScreens: { model: MotionMatchModel }[] }).simScreens;
    const other = screens.find((screen) => screen.model !== model);
    if (other === undefined) {
      throw new Error("no other screen");
    }
    sim.selectedScreenProperty.value = other;
    return [before, model.runStateProperty.value];
  });
  expect(runState).toEqual(["countdown", "ready"]);
});

test("the score card stays inside the layout as the score grows", async ({ page }) => {
  await page.goto("/?screens=1&ea");
  await page.getByRole("button", { name: "Start the run" }).waitFor({ state: "attached" });
  const rightEdges = await page.evaluate(() => {
    type Viewed = { model: MotionMatchModel; view: { layoutBounds: Bounds2; children: SceneNode[] } };
    type SceneNode = { constructor: { name: string }; bounds: Bounds2 };
    const screen = (window as unknown as SimulationWindow).phet.joist.sim.selectedScreenProperty.value as Viewed;
    screen.model.runStateProperty.value = "scored";
    const card = screen.view.children.find((child) => child.constructor.name.includes("ScoreCardNode"));
    return [0, 17, 100].map((score) => {
      screen.model.scoreProperty.value = score;
      return card === undefined ? Number.NaN : screen.view.layoutBounds.maxX - card.bounds.maxX;
    });
  });
  for (const margin of rightEdges) {
    expect(margin).toBeCloseTo(rightEdges[0] ?? Number.NaN, 3);
    expect(margin).toBeGreaterThan(20);
  }
});
