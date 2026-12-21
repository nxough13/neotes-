import { useState } from "react";

export type Theme = "dark" | "light";

const KEY = "neotes-theme";

// index.html starts as dark, so there is no flash in the default theme.
const saved: Theme = localStorage.getItem(KEY) === "light" ? "light" : "dark";
document.documentElement.dataset.theme = saved;

export function useTheme() {
  const [theme, setTheme] = useState(saved);
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem(KEY, next);
    setTheme(next);
  };
  return { theme, toggleTheme };
}
