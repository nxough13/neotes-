import { useEffect, useState } from "react";

export type Theme = "dark" | "light" | "system";

const THEME_KEY = "neotes-theme";
const OPACITY_KEY = "neotes-opacity";
const CURSOR_KEY = "neotes-cursor";
const windowsIsDark = window.matchMedia("(prefers-color-scheme: dark)");

const isDark = (theme: Theme) =>
  theme === "system" ? windowsIsDark.matches : theme === "dark";

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = isDark(theme) ? "dark" : "light";
}
function applyOpacity(percent: number) {
  document.documentElement.style.setProperty("--panel-opacity", `${percent}%`);
}

function applyCursor(custom: boolean) {
  document.documentElement.dataset.cursor = custom ? "neotes" : "windows";
}

const stored = localStorage.getItem(THEME_KEY);
const savedTheme: Theme =
  stored === "light" || stored === "system" ? stored : "dark";
const savedOpacity = Number(localStorage.getItem(OPACITY_KEY)) || 100;
const savedCursor = localStorage.getItem(CURSOR_KEY) !== "windows";
applyTheme(savedTheme);
applyOpacity(savedOpacity);
applyCursor(savedCursor);

export function useLook() {
  const [theme, setTheme] = useState(savedTheme);
  const [opacity, setOpacity] = useState(savedOpacity);
  const [customCursor, setCustomCursor] = useState(savedCursor);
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

  useEffect(() => {
    applyCursor(customCursor);
    localStorage.setItem(CURSOR_KEY, customCursor ? "neotes" : "windows");
  }, [customCursor]);

  return {
    customCursor,
    setCustomCursor,
    theme,
    setTheme,
    dark: isDark(theme),
    opacity,
    setOpacity,
  };
}

export type Look = ReturnType<typeof useLook>;
