/**
 * FLOPRAM visual engine — single source of truth for values Tailwind
 * classes can't express (JS-driven animation, z-index orchestration).
 * Mirrors tailwind.config.ts; keep the two in sync by hand.
 */

export const radii = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  "2xl": 24,
  "3xl": 28,
  "4xl": 32,
  pill: 999,
} as const;

export const durations = {
  instant: 100,
  fast: 150,
  base: 220,
  slow: 320,
  slower: 500,
} as const;

export const easing = {
  standard: "cubic-bezier(0.22, 0.68, 0, 1)",
  spring: "cubic-bezier(0.34, 1.4, 0.4, 1)",
  linear: "linear",
} as const;

/** Stacking order. Toasts stay topmost; tooltips float above everything. */
export const zIndex = {
  base: 0,
  sticky: 20,
  header: 30,
  overlay: 40,
  sheet: 50,
  modal: 60,
  toast: 70,
  tooltip: 80,
  systemMax: 9999,
} as const;

/** 4pt spacing system (Tailwind default scale, documented for designers). */
export const spacingUnit = 4;

export const breakpoints = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
} as const;

export const touchTargetMin = 44;
