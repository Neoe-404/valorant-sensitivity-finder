/**
 * Pointer capability detection for the aim tests.
 *
 * The tests need a real mouse: Pointer Lock plus precise mouse-movement
 * deltas. A plain `(pointer: coarse)` check is too strict — touchscreen
 * Windows laptops with a mouse attached, and iPads with a mouse attached,
 * can still report a coarse primary pointer. A device is treated as
 * mouse-capable when it has a fine pointer OR a hovering pointer, since a
 * hovering primary pointer is also a mouse-class device. Genuinely
 * touch-only devices report neither, so they stay blocked by default.
 */

export interface PointerCapabilities {
  /** `(pointer: fine)` — the primary pointer is a mouse/trackpad-class device. */
  fine: boolean;
  /** `(pointer: coarse)` — the primary pointer is a touch-class device. */
  coarse: boolean;
  /** `(hover: hover)` — the primary pointer can hover, as a mouse does. */
  hover: boolean;
}

/**
 * Whether the device can run the aim tests. A coarse primary pointer alone
 * does not block: only the absence of both a fine pointer and hover
 * capability means there is no mouse-class input at all.
 */
export function hasMousePointer(capabilities: PointerCapabilities): boolean {
  return capabilities.fine || capabilities.hover;
}

export type MediaQueryMatcher = (query: string) => { matches: boolean };

/** Read the live capabilities through `matchMedia` (injectable for tests). */
export function readPointerCapabilities(matchMedia: MediaQueryMatcher): PointerCapabilities {
  return {
    fine: matchMedia("(pointer: fine)").matches,
    coarse: matchMedia("(pointer: coarse)").matches,
    hover: matchMedia("(hover: hover)").matches,
  };
}
