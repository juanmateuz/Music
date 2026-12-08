export const VIDEO_SPEEDS = [1, 1.25] as const;
export type VideoSpeed = (typeof VIDEO_SPEEDS)[number];
export type TapSide = "left" | "right";
export type MiniVideoCorner = "left" | "right";

export function clampVideoTime(currentTime: number, delta: number, duration: number): number {
  const candidate = Math.max(0, currentTime + delta);
  return duration > 0 ? Math.min(duration, candidate) : candidate;
}

export function getDoubleTapSeekDelta(
  previous: { side: TapSide; time: number } | null,
  side: TapSide,
  now: number,
  thresholdMs = 320,
): number | null {
  if (!previous || previous.side !== side || now - previous.time >= thresholdMs) return null;
  return side === "left" ? -10 : 10;
}

export function normalizeVideoSpeed(value: string | null): VideoSpeed {
  const parsed = Number(value);
  return VIDEO_SPEEDS.includes(parsed as VideoSpeed) ? (parsed as VideoSpeed) : 1;
}

export function getMiniVideoCorner(deltaX: number, current: MiniVideoCorner, threshold = 36): MiniVideoCorner {
  if (deltaX <= -threshold) return "left";
  if (deltaX >= threshold) return "right";
  return current;
}
