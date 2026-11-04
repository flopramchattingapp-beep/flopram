import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    // Explicit screens mirror Tailwind defaults so lib/design-tokens.ts
    // can derive breakpoints from this file (single source of truth).
    screens: {
      sm: "640px",
      md: "768px",
      lg: "1024px",
      xl: "1280px",
    },
    extend: {
      colors: {
        brand: {
          300: "#8db4ff",
          400: "#5b93ff",
          500: "#2f7bff",
          600: "#1f63e0",
          700: "#1a4fb4",
        },
        ink: {
          975: "#020409",
          950: "#05070d",
          925: "#070c18",
          900: "#0a0f1c",
          875: "#0b1224",
          850: "#0e1526",
          800: "#131c33",
          750: "#17203a",
          700: "#1e2a4a",
          600: "#2a3a5f",
          // Semantic text steps (var-resolved, theme-aware).
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          tertiary: "var(--text-tertiary)",
          faint: "var(--text-faint)",
        },
        // Atmospheric base + aurora tints for the deep navy/black background.
        abyss: {
          DEFAULT: "#04060d",
          soft: "#070b16",
          card: "#0b1120",
          violet: "#151031",
          indigo: "#101736",
          emerald: "#07231c",
        },
        accent: {
          violet: "#8b5cf6",
          cyan: "#22d3ee",
          green: "#34d399",
          gold: "#fbbf24",
        },
        // Semantic states (dark-first; light theme remaps in globals.css).
        success: {
          DEFAULT: "#34d399",
          dim: "rgba(52, 211, 153, 0.14)",
        },
        warning: {
          DEFAULT: "#fbbf24",
          dim: "rgba(251, 191, 36, 0.12)",
        },
        danger: {
          DEFAULT: "#f87171",
          strong: "#ef4444",
          dim: "rgba(248, 113, 113, 0.12)",
        },
        // Text hierarchy on dark surfaces.
        mist: {
          DEFAULT: "#f4f6fb",
          secondary: "rgba(244, 246, 251, 0.62)",
          tertiary: "rgba(244, 246, 251, 0.38)",
          faint: "rgba(244, 246, 251, 0.24)",
        },
        // Semantic theme tokens (Phase 1 §7). Utilities resolve through
        // CSS vars in globals.css (:root = dark, .light = light), so one
        // class serves both themes with no !important overrides.
        // Dark var values equal current rendered output by construction.
        background: {
          primary: "var(--bg-primary)",
          secondary: "var(--bg-secondary)",
          tertiary: "var(--bg-tertiary)",
        },
        surface: {
          DEFAULT: "var(--surface)",
          elevated: "var(--surface-elevated)",
        },
        line: {
          subtle: "var(--border-subtle)",
          strong: "var(--border-strong)",
        },
      },
      fontSize: {
        display: ["2rem", { lineHeight: "1.15", letterSpacing: "-0.02em", fontWeight: "700" }],
        h1: ["1.5rem", { lineHeight: "1.2", letterSpacing: "-0.01em", fontWeight: "700" }],
        h2: ["1.25rem", { lineHeight: "1.25", letterSpacing: "-0.01em", fontWeight: "700" }],
        h3: ["1.0625rem", { lineHeight: "1.35", fontWeight: "600" }],
        h4: ["0.9375rem", { lineHeight: "1.4", fontWeight: "600" }],
        body: ["0.875rem", { lineHeight: "1.5", fontWeight: "400" }],
        "body-sm": ["0.8125rem", { lineHeight: "1.45", fontWeight: "400" }],
        caption: ["0.75rem", { lineHeight: "1.4", fontWeight: "500" }],
        micro: ["0.6875rem", { lineHeight: "1.35", fontWeight: "500" }],
        mono: ["0.6875rem", { lineHeight: "1.4", fontWeight: "500" }],
      },
      borderRadius: {
        "4xl": "2rem",
      },
      // Named stacking scale. Values match lib/design-tokens.ts zIndex;
      // use z-sheet/z-modal/z-toast/z-tooltip instead of raw z-50/z-[70].
      zIndex: {
        sheet: "50",
        modal: "60",
        toast: "70",
        tooltip: "80",
      },
      boxShadow: {
        "glow-blue": "0 0 24px -6px rgba(47, 123, 255, 0.55)",
        "glow-soft": "0 8px 32px -12px rgba(47, 123, 255, 0.35)",
        glass: "inset 0 1px 0 0 rgba(255, 255, 255, 0.06)",
        card: "0 8px 30px -12px rgba(0, 0, 0, 0.6)",
        pop: "0 20px 60px -12px rgba(0, 0, 0, 0.7)",
        dock: "0 12px 40px -8px rgba(0, 0, 0, 0.65), inset 0 1px 0 0 rgba(255, 255, 255, 0.07)",
        "glow-emerald": "0 0 24px -6px rgba(52, 211, 153, 0.55)",
        "glow-emerald-soft": "0 8px 32px -12px rgba(52, 211, 153, 0.35)",
        "glow-violet": "0 0 28px -6px rgba(139, 92, 246, 0.6)",
        "glow-violet-soft": "0 10px 36px -12px rgba(139, 92, 246, 0.4)",
        "glow-cyan": "0 0 24px -6px rgba(34, 211, 238, 0.5)",
        "glow-danger": "0 0 24px -8px rgba(239, 68, 68, 0.55)",
        "glow-conversation": "0 0 32px -10px rgba(47, 123, 255, 0.28)",
        ghost: "0 8px 30px -14px rgba(88, 40, 180, 0.45), inset 0 1px 0 0 rgba(255, 255, 255, 0.05)",
        "ghost-soft": "0 12px 48px -16px rgba(124, 78, 255, 0.28)",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        rise: {
          from: { opacity: "0", transform: "translateY(12px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "sheet-up": {
          from: { opacity: "0", transform: "translateY(32px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "pop-in": {
          from: { opacity: "0", transform: "scale(0.96)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        shimmer: {
          from: { backgroundPosition: "200% 0" },
          to: { backgroundPosition: "-200% 0" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-8px)" },
        },
        veil: {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "ghost-enter": {
          from: { opacity: "0", transform: "scale(0.98) translateY(14px)" },
          to: { opacity: "1", transform: "scale(1) translateY(0)" },
        },
        "arrival-fade": {
          from: { opacity: "0", transform: "translateY(6px) scale(0.98)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "ghost-drift": {
          "0%, 100%": { transform: "translate(0, 0)" },
          "50%": { transform: "translate(6px, -10px)" },
        },
        // Landing page (P3): idle "z" drift while the mascot dozes.
        "z-rise": {
          "0%": { opacity: "0", transform: "translate(0, 0) scale(0.8)" },
          "35%": { opacity: "0.75" },
          "100%": { opacity: "0", transform: "translate(12px, -30px) scale(1.15)" },
        },
      },
      animation: {
        "fade-in": "fade-in 0.25s ease-out both",
        rise: "rise 0.3s cubic-bezier(0.22, 0.68, 0, 1) both",
        "sheet-up": "sheet-up 0.32s cubic-bezier(0.22, 0.68, 0, 1) both",
        "pop-in": "pop-in 0.18s ease-out both",
        shimmer: "shimmer 1.8s linear infinite",
        float: "float 7s ease-in-out infinite",
        veil: "veil 0.45s ease-out both",
        "ghost-enter": "ghost-enter 0.5s cubic-bezier(0.22, 0.68, 0, 1) both",
        "arrival-fade": "arrival-fade 0.28s cubic-bezier(0.22, 0.68, 0, 1) both",
        "ghost-drift": "ghost-drift 14s ease-in-out infinite",
        // Landing page (P3): idle "z" drift while the mascot dozes.
        "z-rise": "z-rise 2.6s ease-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
