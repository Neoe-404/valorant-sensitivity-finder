import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  THEME_STORAGE_KEY,
  applyTheme,
  getStoredTheme,
  readAppliedTheme,
  subscribeTheme,
} from "../lib/theme";

describe("theme storage and synchronization", () => {
  let store: Map<string, string>;
  let listeners: Set<(event: StorageEvent) => void>;
  let dataset: Record<string, string | undefined>;
  let colorScheme = "";

  beforeEach(() => {
    store = new Map();
    listeners = new Set();
    dataset = {};
    colorScheme = "";

    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
      addEventListener: (type: string, fn: (event: StorageEvent) => void) => {
        if (type === "storage") listeners.add(fn);
      },
      removeEventListener: (type: string, fn: (event: StorageEvent) => void) => {
        if (type === "storage") listeners.delete(fn);
      },
    });
    vi.stubGlobal("document", {
      documentElement: {
        dataset,
        style: {
          set colorScheme(v: string) {
            colorScheme = v;
          },
          get colorScheme() {
            return colorScheme;
          },
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to dark tactical theme when storage is empty or invalid", () => {
    expect(getStoredTheme()).toBe("dark");
    store.set(THEME_STORAGE_KEY, "invalid-value");
    expect(getStoredTheme()).toBe("dark");
  });

  it("honors a saved light theme", () => {
    store.set(THEME_STORAGE_KEY, "light");
    expect(getStoredTheme()).toBe("light");
  });

  it("persists and applies dark cockpit theme cleanly", () => {
    expect(applyTheme("dark")).toBe("dark");
    expect(store.get(THEME_STORAGE_KEY)).toBe("dark");
    expect(dataset.theme).toBe("dark");
    expect(colorScheme).toBe("dark");
    expect(readAppliedTheme()).toBe("dark");
  });

  it("handles disabled localStorage gracefully without throwing", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("denied");
        },
        setItem: () => {
          throw new Error("denied");
        },
      },
    });
    expect(getStoredTheme()).toBe("dark");
    expect(applyTheme("dark")).toBe("dark");
    expect(dataset.theme).toBe("dark");
  });

  it("syncs theme changes across browser tabs via storage event", () => {
    const spy = vi.fn();
    const unsub = subscribeTheme(spy);
    for (const listener of listeners) {
      listener({ key: "vsf:history:v1", newValue: "[]" } as StorageEvent);
      listener({ key: THEME_STORAGE_KEY, newValue: "dark" } as StorageEvent);
    }
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith("dark");
    expect(dataset.theme).toBe("dark");
    unsub();
    expect(listeners.size).toBe(0);
  });
});
