export type ThemeMode = "dark" | "light";

const THEME_KEY = "jobtrail:theme";

export function getStoredTheme(): ThemeMode {
  try {
    const val =
      typeof window !== "undefined" && typeof window.localStorage?.getItem === "function"
        ? window.localStorage.getItem(THEME_KEY)
        : null;
    return val === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("dark", "light");
  root.classList.add(mode);
  root.style.colorScheme = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", mode === "light" ? "#ffffff" : "#000000");
  }
  try {
    if (typeof window !== "undefined" && typeof window.localStorage?.setItem === "function") {
      window.localStorage.setItem(THEME_KEY, mode);
    }
  } catch {
    // Ignore storage errors in private mode.
  }
}
