import { useEffect, useState } from "react";

export type Theme = "dark" | "light" | "system";

const THEME_KEY = "neotes-theme";
const OPACITY_KEY = "neotes-opacity";
const windowsIsDark = window.matchMedia("(prefers-color-scheme: dark)");

const isDark = (theme: Theme) => (theme === "system" ? windowsIsDark.matches : theme === "dark");

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = isDark(theme) ? "dark" : "light";
}
function applyOpacity(percent: number) {
  document.documentElement.style.setProperty("--panel-opacity", `${percent}%`);
}

const stored = localStorage.getItem(THEME_KEY);
const savedTheme: Theme = stored === "light" || stored === "system" ? stored : "dark";
const savedOpacity = Number(localStorage.getItem(OPACITY_KEY)) || 100;
applyTheme(savedTheme);
applyOpacity(savedOpacity);

export function useLook() {
  const [theme, setTheme] = useState(savedTheme);
  const [opacity, setOpacity] = useState(savedOpacity);
  const [windowsDark, setWindowsDark] = useState(windowsIsDark.matches);

  useEffect(() => {
    const onChange = () => setWindowsDark(windowsIsDark.matches);
    windowsIsDark.addEventListener("change", onChange);
    return () => windowsIsDark.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme, windowsDark]);

  useEffect(() => {
    applyOpacity(opacity);
    localStorage.setItem(OPACITY_KEY, String(opacity));
  }, [opacity]);

  return { theme, setTheme, dark: isDark(theme), opacity, setOpacity };
}

export type Look = ReturnType<typeof useLook>;
