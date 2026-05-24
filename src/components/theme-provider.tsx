"use client";

import * as React from "react";

type Theme = "dark" | "light" | "system";

type ThemeProviderProps = {
  children: React.ReactNode;
  attribute?: string;
  defaultTheme?: Theme;
  enableSystem?: boolean;
  disableTransitionOnChange?: boolean;
  storageKey?: string;
};

type ThemeProviderState = {
  theme: Theme;
  resolvedTheme: "dark" | "light";
  setTheme: (theme: Theme) => void;
};

const initialState: ThemeProviderState = {
  theme: "system",
  resolvedTheme: "light",
  setTheme: () => null,
};

const ThemeProviderContext = React.createContext<ThemeProviderState>(initialState);

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "iticket-ui-theme",
  disableTransitionOnChange = false,
  ...props
}: ThemeProviderProps) {
  const [theme, setThemeState] = React.useState<Theme>(defaultTheme);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    const storedTheme = window.localStorage.getItem(storageKey) as Theme | null;
    if (storedTheme) {
      setThemeState(storedTheme);
    } else if (defaultTheme === "system") {
      setThemeState("system");
    }
    setMounted(true);
  }, [defaultTheme, storageKey]);

  const resolvedTheme = React.useMemo<"dark" | "light">(() => {
    if (!mounted) {
      return defaultTheme === "dark" ? "dark" : "light";
    }

    if (theme === "system") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }

    return theme;
  }, [defaultTheme, mounted, theme]);

  React.useEffect(() => {
    const root = window.document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    root.classList.remove("light", "dark");
    root.classList.add(resolvedTheme);

    if (theme !== "system") {
      return;
    }

    const handleChange = (event: MediaQueryListEvent) => {
      const systemTheme = event.matches ? "dark" : "light";
      root.classList.remove("light", "dark");
      root.classList.add(systemTheme);
    };

    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [resolvedTheme, theme]);

  const setTheme = React.useCallback(
    (newTheme: Theme) => {
      if (disableTransitionOnChange && typeof window !== "undefined") {
        const root = window.document.documentElement;
        root.dataset.themeChanging = "true";
        window.requestAnimationFrame(() => {
          window.setTimeout(() => {
            delete root.dataset.themeChanging;
          }, 120);
        });
      }

      localStorage.setItem(storageKey, newTheme);
      setThemeState(newTheme);
    },
    [disableTransitionOnChange, storageKey]
  );

  const value = React.useMemo(
    () => ({
      theme,
      resolvedTheme,
      setTheme,
    }),
    [theme, resolvedTheme, setTheme]
  );

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

export const useTheme = () => {
  const context = React.useContext(ThemeProviderContext);
  if (!context) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return context;
};
