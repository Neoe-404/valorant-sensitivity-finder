import { describe, expect, it, vi } from "vitest";
import { createProgressNotifier } from "../lib/progress-notifier";

describe("createProgressNotifier", () => {
  it("notifies on the first label and on each change", () => {
    const notifier = createProgressNotifier();
    const listener = vi.fn();
    notifier.subscribe(listener);
    expect(notifier.notifyIfChanged("1 / 10")).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(notifier.notifyIfChanged("2 / 10")).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("does not notify when the label is unchanged", () => {
    const notifier = createProgressNotifier();
    const listener = vi.fn();
    notifier.subscribe(listener);
    notifier.notifyIfChanged("1 / 10");
    expect(notifier.notifyIfChanged("1 / 10")).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("notifies when progress is cleared (label becomes empty)", () => {
    const notifier = createProgressNotifier();
    const listener = vi.fn();
    notifier.subscribe(listener);
    notifier.notifyIfChanged("3 / 10");
    expect(notifier.notifyIfChanged("")).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("stops notifying after unsubscribe", () => {
    const notifier = createProgressNotifier();
    const listener = vi.fn();
    const unsubscribe = notifier.subscribe(listener);
    unsubscribe();
    expect(notifier.notifyIfChanged("1 / 10")).toBe(true);
    expect(listener).not.toHaveBeenCalled();
  });

  it("reset makes the same label notify again", () => {
    const notifier = createProgressNotifier();
    const listener = vi.fn();
    notifier.subscribe(listener);
    notifier.notifyIfChanged("1 / 10");
    notifier.reset();
    expect(notifier.notifyIfChanged("1 / 10")).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("notifies every subscriber", () => {
    const notifier = createProgressNotifier();
    const a = vi.fn();
    const b = vi.fn();
    notifier.subscribe(a);
    notifier.subscribe(b);
    notifier.notifyIfChanged("1 / 10");
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });
});
