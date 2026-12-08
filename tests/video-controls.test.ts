import { describe, expect, it } from "vitest";

import { clampVideoTime, getDoubleTapSeekDelta, getMiniVideoCorner, normalizeVideoSpeed } from "../lib/video-controls";

describe("video controls", () => {
  it("limits backward and forward seeks to the video range", () => {
    expect(clampVideoTime(4, -10, 120)).toBe(0);
    expect(clampVideoTime(115, 10, 120)).toBe(120);
    expect(clampVideoTime(45, 10, 120)).toBe(55);
  });

  it("maps a fast double tap on the same side to a ten-second seek", () => {
    expect(getDoubleTapSeekDelta({ side: "left", time: 1_000 }, "left", 1_250)).toBe(-10);
    expect(getDoubleTapSeekDelta({ side: "right", time: 2_000 }, "right", 2_250)).toBe(10);
  });

  it("does not seek for a slow tap or a tap on the other side", () => {
    expect(getDoubleTapSeekDelta({ side: "left", time: 1_000 }, "left", 1_400)).toBeNull();
    expect(getDoubleTapSeekDelta({ side: "left", time: 1_000 }, "right", 1_200)).toBeNull();
  });

  it("restores supported playback speeds and falls back to normal speed", () => {
    expect(normalizeVideoSpeed("0.5")).toBe(1);
    expect(normalizeVideoSpeed("1.25")).toBe(1.25);
    expect(normalizeVideoSpeed("1.5")).toBe(1);
    expect(normalizeVideoSpeed("3")).toBe(1);
    expect(normalizeVideoSpeed(null)).toBe(1);
  });

  it("moves the mini player only after a deliberate horizontal drag", () => {
    expect(getMiniVideoCorner(-80, "right")).toBe("left");
    expect(getMiniVideoCorner(80, "left")).toBe("right");
    expect(getMiniVideoCorner(20, "right")).toBe("right");
  });
});
