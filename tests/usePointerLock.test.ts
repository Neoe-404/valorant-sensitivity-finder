import { beforeEach, describe, expect, it, vi } from "vitest";

// Hook 宿主：不依赖 React 渲染，直接驱动 useRef/useState/useCallback/useEffect 语义。
// useCallback 按槽位记忆首个回调（与 React 的记忆行为一致），useEffect 只在依赖
// 变化时重跑，组件卸载时手动执行已记录的清理函数。
const host = vi.hoisted(() => ({ slots: [] as unknown[], index: 0 }));
vi.mock("react", () => ({
  useRef: (initial: unknown) => {
    const index = host.index++;
    if (!(index in host.slots)) host.slots[index] = { current: initial };
    return host.slots[index];
  },
  useCallback: (fn: unknown) => {
    const index = host.index++;
    if (!(index in host.slots)) host.slots[index] = fn;
    return host.slots[index];
  },
  useState: (initial: unknown) => {
    const index = host.index++;
    if (!(index in host.slots)) host.slots[index] = initial;
    const set = (value: unknown) => {
      host.slots[index] = value;
    };
    return [host.slots[index], set];
  },
  useEffect: (fn: () => void | (() => void), deps?: unknown[]) => {
    const index = host.index++;
    const prev = host.slots[index] as { deps?: unknown[]; cleanup?: void | (() => void) } | undefined;
    const changed =
      !prev ||
      !deps ||
      !prev.deps ||
      deps.length !== prev.deps.length ||
      deps.some((d, i) => !Object.is(d, prev.deps![i]));
    if (changed) {
      prev?.cleanup?.();
      const cleanup = fn();
      host.slots[index] = { deps, cleanup };
    }
  },
}));

import { usePointerLock } from "../hooks/usePointerLock";

type LockBehavior = "grant" | "reject-raw" | "reject-all" | "pending";

function makeFixture(behavior: LockBehavior = "grant") {
  const doc = Object.assign(new EventTarget(), { pointerLockElement: null as HTMLElement | null });
  const exitPointerLock = vi.fn(() => {
    doc.pointerLockElement = null;
    doc.dispatchEvent(new Event("pointerlockchange"));
  });
  const targets: {
    isConnected: boolean;
    className: string;
    setAttribute: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    requestPointerLock: ReturnType<typeof vi.fn>;
  }[] = [];
  let pendingGrant: (() => void) | null = null;
  const createElement = vi.fn(() => {
    const target = {
      ownerDocument: doc,
      isConnected: true,
      className: "",
      setAttribute: vi.fn(),
      remove: vi.fn(() => {
        target.isConnected = false;
      }),
      requestPointerLock: vi.fn((options?: PointerLockOptions) => {
        if (behavior === "reject-all") return Promise.reject(new Error("Denied"));
        if (behavior === "reject-raw" && options?.unadjustedMovement) {
          return Promise.reject(new Error("NotSupportedError"));
        }
        if (behavior === "pending") {
          return new Promise<void>((resolve) => {
            pendingGrant = () => {
              doc.pointerLockElement = target as unknown as HTMLElement;
              doc.dispatchEvent(new Event("pointerlockchange"));
              resolve();
            };
          });
        }
        doc.pointerLockElement = target as unknown as HTMLElement;
        doc.dispatchEvent(new Event("pointerlockchange"));
        return Promise.resolve();
      }),
    };
    targets.push(target);
    return target;
  });
  Object.assign(doc, { exitPointerLock, createElement });
  const hostEl = {
    ownerDocument: doc,
    isConnected: true,
    appendChild: vi.fn((child: unknown) => child),
  };
  return {
    doc,
    exitPointerLock,
    createElement,
    hostEl,
    targets,
    grantPending: () => pendingGrant?.(),
  };
}

function renderHook(ref: { current: HTMLElement | null }) {
  host.index = 0;
  // 测试宿主：直接驱动 hook，不经过 React 渲染；rules-of-hooks 不适用。
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return usePointerLock(ref);
}

function unmount() {
  for (const slot of host.slots) {
    const entry = slot as { cleanup?: unknown };
    if (entry && typeof entry.cleanup === "function") (entry.cleanup as () => void)();
  }
  host.slots = [];
  host.index = 0;
}

beforeEach(() => {
  host.slots = [];
  host.index = 0;
});

describe("usePointerLock", () => {
  it("starts unlocked with no raw input", () => {
    const f = makeFixture();
    const ref = { current: f.hostEl as unknown as HTMLElement | null };
    const result = renderHook(ref);
    expect(result.locked).toBe(false);
    expect(result.rawInput).toBe(false);
    expect(result.lockedRef.current).toBe(false);
    expect(result.ownsLock()).toBe(false);
  });

  it("acquires a raw lock on an independent target and reports it", async () => {
    const f = makeFixture();
    const ref = { current: f.hostEl as unknown as HTMLElement | null };
    const result = renderHook(ref);
    expect(await result.requestLock()).toBe(true);
    const rerendered = renderHook(ref);
    expect(rerendered.locked).toBe(true);
    expect(rerendered.rawInput).toBe(true);
    expect(rerendered.lockedRef.current).toBe(true);
    expect(rerendered.ownsLock()).toBe(true);
    expect(f.createElement).toHaveBeenCalledTimes(1);
    expect(f.createElement).toHaveBeenCalledWith("div");
    const target = f.targets[0];
    expect(target.className).toBe("pointer-events-none absolute inset-0");
    expect(target.setAttribute).toHaveBeenCalledWith("aria-hidden", "true");
    expect(f.hostEl.appendChild).toHaveBeenCalledTimes(1);
    expect(target.requestPointerLock).toHaveBeenCalledTimes(1);
    expect(target.requestPointerLock).toHaveBeenCalledWith({ unadjustedMovement: true });
    expect(f.doc.pointerLockElement).toBe(target as unknown as HTMLElement);
  });

  it("falls back to adjusted input when raw input is rejected", async () => {
    const f = makeFixture("reject-raw");
    const ref = { current: f.hostEl as unknown as HTMLElement | null };
    const result = renderHook(ref);
    expect(await result.requestLock()).toBe(true);
    const rerendered = renderHook(ref);
    expect(rerendered.locked).toBe(true);
    expect(rerendered.rawInput).toBe(false);
    expect(rerendered.ownsLock()).toBe(true);
    const request = f.targets[0].requestPointerLock;
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(1, { unadjustedMovement: true });
    expect(request).toHaveBeenNthCalledWith(2);
  });

  it("returns false and removes the target when both requests fail", async () => {
    const f = makeFixture("reject-all");
    const ref = { current: f.hostEl as unknown as HTMLElement | null };
    const result = renderHook(ref);
    expect(await result.requestLock()).toBe(false);
    const rerendered = renderHook(ref);
    expect(rerendered.locked).toBe(false);
    expect(rerendered.rawInput).toBe(false);
    expect(rerendered.ownsLock()).toBe(false);
    expect(f.targets[0].isConnected).toBe(false);
    expect(f.targets[0].remove).toHaveBeenCalledTimes(1);
    expect(f.doc.pointerLockElement).toBeNull();
  });

  it("ignores a second request while a lock is owned", async () => {
    const f = makeFixture();
    const ref = { current: f.hostEl as unknown as HTMLElement | null };
    const result = renderHook(ref);
    expect(await result.requestLock()).toBe(true);
    expect(await result.requestLock()).toBe(false);
    expect(f.createElement).toHaveBeenCalledTimes(1);
    expect(f.targets[0].requestPointerLock).toHaveBeenCalledTimes(1);
  });

  it("exitLock releases the lock, clears state, and allows a fresh request", async () => {
    const f = makeFixture();
    const ref = { current: f.hostEl as unknown as HTMLElement | null };
    const result = renderHook(ref);
    expect(await result.requestLock()).toBe(true);
    result.exitLock();
    const rerendered = renderHook(ref);
    expect(rerendered.locked).toBe(false);
    expect(rerendered.rawInput).toBe(false);
    expect(rerendered.lockedRef.current).toBe(false);
    expect(rerendered.ownsLock()).toBe(false);
    expect(f.exitPointerLock).toHaveBeenCalledTimes(1);
    expect(f.targets[0].remove).toHaveBeenCalledTimes(1);
    expect(f.doc.pointerLockElement).toBeNull();
    expect(await rerendered.requestLock()).toBe(true);
    expect(renderHook(ref).locked).toBe(true);
  });

  it("exits when the lock is lost externally without calling exitPointerLock", async () => {
    const f = makeFixture();
    const ref = { current: f.hostEl as unknown as HTMLElement | null };
    const result = renderHook(ref);
    expect(await result.requestLock()).toBe(true);
    f.doc.pointerLockElement = null;
    f.doc.dispatchEvent(new Event("pointerlockchange"));
    const rerendered = renderHook(ref);
    expect(rerendered.locked).toBe(false);
    expect(rerendered.rawInput).toBe(false);
    expect(rerendered.ownsLock()).toBe(false);
    expect(f.targets[0].remove).toHaveBeenCalledTimes(1);
    expect(f.exitPointerLock).not.toHaveBeenCalled();
  });

  it("returns false without creating a target when the host is not connected", async () => {
    const f = makeFixture();
    f.hostEl.isConnected = false;
    const ref = { current: f.hostEl as unknown as HTMLElement | null };
    const result = renderHook(ref);
    expect(await result.requestLock()).toBe(false);
    expect(f.createElement).not.toHaveBeenCalled();
    expect(renderHook(ref).locked).toBe(false);
  });

  it("returns false for a grant arriving after exitLock and leaves no lock behind", async () => {
    const f = makeFixture("pending");
    const ref = { current: f.hostEl as unknown as HTMLElement | null };
    const result = renderHook(ref);
    const attempt = result.requestLock();
    result.exitLock();
    expect(await attempt).toBe(false);
    f.grantPending();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(f.exitPointerLock).toHaveBeenCalledTimes(1);
    expect(f.doc.pointerLockElement).toBeNull();
    expect(renderHook(ref).locked).toBe(false);
  });

  it("releases the lock and removes the listener on unmount", async () => {
    const f = makeFixture();
    const removeSpy = vi.spyOn(f.doc, "removeEventListener");
    const ref = { current: f.hostEl as unknown as HTMLElement | null };
    const result = renderHook(ref);
    expect(await result.requestLock()).toBe(true);
    unmount();
    expect(f.exitPointerLock).toHaveBeenCalledTimes(1);
    expect(f.targets[0].remove).toHaveBeenCalledTimes(1);
    expect(f.doc.pointerLockElement).toBeNull();
    expect(removeSpy).toHaveBeenCalledWith("pointerlockchange", expect.any(Function));
    // 卸载后外部的锁变化不再触发退出逻辑。
    f.doc.dispatchEvent(new Event("pointerlockchange"));
    expect(f.targets[0].remove).toHaveBeenCalledTimes(1);
  });
});
