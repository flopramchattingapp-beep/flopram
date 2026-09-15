/**
 * FLOPRAM visual engine — JS-side view of the canonical tokens in
 * tailwind.config.ts (colors, type, shadows) plus values Tailwind
 * classes can't express (durations, easing, orchestration).
 *
 * tailwind.config.ts is the single source of truth: shared values
 * below are DERIVED from it by import, never mirrored by hand.
 * (Radii stay here for now: globals.css FINAL AUDIT pins rounded-lg/xl
 * to 14px/18px, so the radius scale is unified separately in Stage 3.)
 */
import tailwindConfig from "../tailwind.config";

type Loose = Record<string, unknown>;
const extend = (tailwindConfig.theme?.extend ?? {}) as Loose;
const asRecord = (v: unknown): Record<string, string> =>
  (v ?? {}) as Record<string, string>;
const px = (v: unknown): number => parseInt(String(v).replace("px", ""), 10);

const screens = asRecord(extend.screens);
const zScale = asRecord(extend.zIndex);
const brand = asRecord(
  (extend.colors as Loose)?.["brand"] as unknown as Record<string, string>
);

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

/**
 * JS durations. Mapping to CSS: instant/fast match Tailwind's
 * transition scale; base ≈ animate-pop-in (0.18s) + arrival-fade
 * (0.28s) range; slow ≈ rise/sheet-up (0.3s); slower ≈ ghost-enter.
 */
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

/** Stacking order, derived from tailwind zIndex scale. Toasts stay topmost. */
export const zIndex = {
  base: 0,
  sticky: 20,
  header: 30,
  overlay: 40,
  sheet: Number(zScale.sheet ?? 50),
  modal: Number(zScale.modal ?? 60),
  toast: Number(zScale.toast ?? 70),
  tooltip: Number(zScale.tooltip ?? 80),
  systemMax: 9999,
} as const;

/** 4pt spacing system (Tailwind default scale, documented for designers). */
export const spacingUnit = 4;

export const breakpoints = {
  sm: px(screens.sm ?? 640),
  md: px(screens.md ?? 768),
  lg: px(screens.lg ?? 1024),
  xl: px(screens.xl ?? 1280),
} as const;

export const touchTargetMin = 44;

/** Canonical default accent (Flopram blue), derived from brand-500. */
export const accentDefault: string = brand["500"] ?? "#2f7bff";

/**
 * Semantic theme vars (globals.css :root / .light). The bg-background,
 * bg-surface, text-ink and border-line Tailwind classes resolve through
 * these; JS should reference the var names below, never hex literals.
 */
export const semantic = {
  bgPrimary: "var(--bg-primary)",
  bgSecondary: "var(--bg-secondary)",
  bgTertiary: "var(--bg-tertiary)",
  surface: "var(--surface)",
  surfaceElevated: "var(--surface-elevated)",
  textPrimary: "var(--text-primary)",
  textSecondary: "var(--text-secondary)",
  textTertiary: "var(--text-tertiary)",
  textFaint: "var(--text-faint)",
  borderSubtle: "var(--border-subtle)",
  borderStrong: "var(--border-strong)",
} as const;
