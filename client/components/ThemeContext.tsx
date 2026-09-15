"use client";

import { useState, useEffect, createContext, useContext, ReactNode } from "react";
import { accentDefault } from "../lib/design-tokens";

type Theme = "dark" | "light";

interface ThemeContextType {
  theme: Theme;
  setTheme: (t: Theme) => void;
  accentColor: string;
  setAccentColor: (c: string) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: "dark",
  setTheme: () => {},
  accentColor: accentDefault,
  setAccentColor: () => {},
});

const DEFAULT_ACCENT = accentDefault;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("dark");
  const [accentColor, setAccentColorState] = useState<string>(DEFAULT_ACCENT);

  useEffect(() => {
    const stored = localStorage.getItem("theme") as Theme | null;
    if (stored) {
      setThemeState(stored);
      document.documentElement.classList.toggle("light", stored === "light");
    }
    const storedAccent = localStorage.getItem("accentColor");
    if (storedAccent) {
      setAccentColorState(storedAccent);
      document.documentElement.style.setProperty("--accent", storedAccent);
    }
  }, []);

  const setTheme = (t: Theme) => {
    setThemeState(t);
    localStorage.setItem("theme", t);
    document.documentElement.classList.toggle("light", t === "light");
  };

  const setAccentColor = (c: string) => {
    setAccentColorState(c);
    localStorage.setItem("accentColor", c);
    document.documentElement.style.setProperty("--accent", c);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, accentColor, setAccentColor }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
