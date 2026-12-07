/**
 * 场景进度变化通知器：HUD 只在进度标签变化时才更新。
 *
 * 替代 TopHud 每 250ms 轮询 sceneRef.current.progress 的做法——进度只在
 * 测试场景的 onFrame 里写入（rAF 循环内），变化频率很低（甩枪/微调：
 * 每次命中；跟枪：每秒），AimArena 每帧比较标签、变化才通知监听者，
 * 既及时又不产生额外的 React 渲染。
 */
export type ProgressListener = () => void;

export interface ProgressNotifier {
  /** 注册进度变化监听，返回取消订阅函数。 */
  subscribe: (listener: ProgressListener) => () => void;
  /** 标签变化时通知所有监听者并返回 true；未变化返回 false。 */
  notifyIfChanged: (label: string) => boolean;
  /** 忘记上一次标签（场景重置时调用），下一次相同标签也会通知。 */
  reset: () => void;
}

export function createProgressNotifier(): ProgressNotifier {
  let lastLabel = "";
  const listeners = new Set<ProgressListener>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    notifyIfChanged(label) {
      if (label === lastLabel) return false;
      lastLabel = label;
      for (const listener of listeners) listener();
      return true;
    },
    reset() {
      lastLabel = "";
    },
  };
}
