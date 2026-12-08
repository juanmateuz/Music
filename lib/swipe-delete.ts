export const DELETE_REVEAL_WIDTH = 86;
export const DELETE_REVEAL_THRESHOLD = 42;

export function clampDeleteSwipe(deltaX: number, startOffset = 0) {
  return Math.max(-DELETE_REVEAL_WIDTH, Math.min(0, startOffset + deltaX));
}

export function shouldRevealDelete(deltaX: number, startOffset = 0) {
  return startOffset + deltaX <= -DELETE_REVEAL_THRESHOLD;
}

export function getDeleteSwipeTarget(deltaX: number, startOffset = 0) {
  return shouldRevealDelete(deltaX, startOffset) ? -DELETE_REVEAL_WIDTH : 0;
}
