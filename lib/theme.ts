/**
 * 内容页浅/深色主题管理（SSR 安全）。
 * 默认使用深色战术面板（dark），允许用户在导航栏切换浅色主题（light）。
 * /test 全屏靶场独立使用 data-surface="arena" 固定深暗室，不受此偏好影响。
 */

export type ThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "vsf:theme:v1";

function isThemeMode(value: unknown): value is ThemeMode {
  return value === "light" || value === "dark";
}

export function getStoredTheme(): ThemeMode {
  try {
    if (typeof window === "undefined") return "dark";
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(raw) ? raw : "dark";
  } catch {
    return "dark";
  }
}

export function applyTheme(theme: ThemeMode): ThemeMode {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  } catch {
    // 存储被禁用时仅保持当前会话生效
  }
  return theme;
}

export function readAppliedTheme(): ThemeMode {
  if (typeof document !== "undefined") {
    const attr = document.documentElement.dataset.theme;
    if (isThemeMode(attr)) return attr;
  }
  return getStoredTheme();
}

export function subscribeTheme(onChange: (theme: ThemeMode) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    const next: ThemeMode = isThemeMode(event.newValue) ? event.newValue : "dark";
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = next;
      document.documentElement.style.colorScheme = next;
    }
    onChange(next);
  };
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

/**
 * 首屏内联防闪烁脚本：在 React hydration 前同步写入 data-theme。
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="dark"||t==="light"){document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;}else{document.documentElement.dataset.theme="dark";document.documentElement.style.colorScheme="dark";}}catch(e){document.documentElement.dataset.theme="dark";}})();`;
