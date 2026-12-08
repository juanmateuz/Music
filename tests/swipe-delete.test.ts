import { describe, expect, it } from "vitest";

import { clampDeleteSwipe, DELETE_REVEAL_WIDTH, getDeleteSwipeTarget, shouldRevealDelete } from "../lib/swipe-delete";

describe("swipe to delete", () => {
  it("only allows dragging left and limits the reveal width", () => {
    expect(clampDeleteSwipe(30)).toBe(0);
    expect(clampDeleteSwipe(-20)).toBe(-20);
    expect(clampDeleteSwipe(-200)).toBe(-DELETE_REVEAL_WIDTH);
  });

  it("reveals delete after a deliberate swipe", () => {
    expect(shouldRevealDelete(-41)).toBe(false);
    expect(shouldRevealDelete(-42)).toBe(true);
    expect(getDeleteSwipeTarget(-70)).toBe(-DELETE_REVEAL_WIDTH);
  });

  it("keeps an open action open unless the row is swiped back far enough", () => {
    expect(getDeleteSwipeTarget(20, -DELETE_REVEAL_WIDTH)).toBe(-DELETE_REVEAL_WIDTH);
    expect(getDeleteSwipeTarget(60, -DELETE_REVEAL_WIDTH)).toBe(0);
  });
});
