export type PointerInputMode = "raw" | "adjusted";
type LockAttempt = "locked" | "failed" | "abandoned";

export function releaseOwnedLock(element: HTMLElement) {
  const doc = element.ownerDocument;
  if (doc.pointerLockElement === element) doc.exitPointerLock();
}

/** 支持 Promise 和旧式事件 API；只有目标元素真的获得锁才成功。 */
function attemptLock(
  element: HTMLElement,
  raw: boolean,
  signal?: AbortSignal,
): Promise<LockAttempt> {
  if (signal?.aborted || !element.isConnected) return Promise.resolve("abandoned");
  const doc = element.ownerDocument;
  return new Promise((resolve) => {
    let settled: LockAttempt | null = null;
    const finish = (outcome: LockAttempt) => {
      if (settled !== null) return;
      settled = outcome;
      clearTimeout(timeout);
      doc.removeEventListener("pointerlockchange", onChange);
      doc.removeEventListener("pointerlockerror", onError);
      signal?.removeEventListener("abort", onAbort);
      if (outcome === "abandoned") releaseOwnedLock(element);
      resolve(outcome);
    };
    const onChange = () => {
      if (doc.pointerLockElement === element) finish("locked");
    };
    const onError = () => finish("failed");
    const onAbort = () => finish("abandoned");
    const timeout = setTimeout(onAbort, 2000);
    doc.addEventListener("pointerlockchange", onChange);
    doc.addEventListener("pointerlockerror", onError);
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const result = raw
        ? element.requestPointerLock({ unadjustedMovement: true })
        : element.requestPointerLock();
      // Promise 晚于取消或超时时，只释放本次请求的目标。
      Promise.resolve(result).then(() => {
        if (settled === "abandoned") releaseOwnedLock(element);
        else onChange();
      }, onError);
    } catch {
      onError();
    }
  });
}

export async function acquirePointerLock(
  element: HTMLElement,
  signal?: AbortSignal,
): Promise<PointerInputMode | null> {
  const raw = await attemptLock(element, true, signal);
  if (signal?.aborted || !element.isConnected) {
    releaseOwnedLock(element);
    return null;
  }
  if (raw === "locked") return "raw";
  // 未知的超时状态可能还有原生请求在等待，不继续申请普通输入。
  if (raw === "abandoned") return null;
  // 原生请求失败时，它的 pointerlockerror 事件可能晚于 promise 的拒绝
  // 到达：如果立即发起普通输入请求，该事件会落到新请求的监听器上，被
  // 误判为本次请求失败——而浏览器其实已经授予了锁，随后又被调用方释放。
  // 让出一个宏任务，等迟到的错误事件先派发（此时旧请求的监听器已移除，
  // 事件会被直接丢弃），再发起普通输入请求。用户手势的有效期约 5 秒，
  // 0ms 的等待不会影响锁定。
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (signal?.aborted || !element.isConnected) {
    releaseOwnedLock(element);
    return null;
  }
  const adjusted = await attemptLock(element, false, signal);
  if (signal?.aborted || !element.isConnected) {
    releaseOwnedLock(element);
    return null;
  }
  return adjusted === "locked" ? "adjusted" : null;
}
