import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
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
          950: "#05070d",
          900: "#0a0f1c",
          850: "#0e1526",
          800: "#131c33",
        },
        accent: {
          violet: "#8b5cf6",
          cyan: "#22d3ee",
          green: "#34d399",
          gold: "#fbbf24",
        },
      },
      boxShadow: {
        "glow-blue": "0 0 24px -6px rgba(47, 123, 255, 0.55)",
        "glow-soft": "0 8px 32px -12px rgba(47, 123, 255, 0.35)",
        glass: "inset 0 1px 0 0 rgba(255, 255, 255, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
