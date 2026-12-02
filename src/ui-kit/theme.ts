/** Light, Dark, or Auto (follow the device). Saved per device; the TV is always dark. */
export type ThemeChoice = "light" | "dark" | "auto";

export const THEME_STORAGE_KEY = "crg-theme";

export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");document.documentElement.dataset.theme=t==="light"||t==="dark"?t:"auto"}catch(e){}`;

export function readThemeChoice(): ThemeChoice {
  if (typeof document === "undefined") return "auto";
  const t = document.documentElement.dataset.theme;
  return t === "light" || t === "dark" ? t : "auto";
}

/** Whether the screen is dark right now, resolving Auto against the device setting. */
export function isDarkNow(choice: ThemeChoice = readThemeChoice()): boolean {
  if (choice !== "auto") return choice === "dark";
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyThemeChoice(choice: ThemeChoice) {
  document.documentElement.dataset.theme = choice;
  try {
    if (choice === "auto") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Private mode or blocked storage: the choice still applies for this visit
  }
}
