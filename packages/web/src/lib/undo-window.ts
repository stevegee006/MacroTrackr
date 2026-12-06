/**
 * A side effect that runs after a grace period unless undone first.
 * Used for the Track sheet's Undo toast: the log entry is saved at once (so
 * totals update), but the Apple Health write waits until Undo can no longer
 * be pressed, because a Health sample can't be taken back.
 */
export interface UndoWindow {
  /** Cancel the pending commit. Returns false if it already ran or was undone. */
  undo(): boolean;
  /** Run the commit now (e.g. the app is going to the background). */
  flush(): void;
  /** Stop the clock (a finger is on the Undo toast); resume() restarts it with the time left. */
  pause(): void;
  resume(): void;
  readonly settled: boolean;
}

export function createUndoWindow(commit: () => void, ms: number): UndoWindow {
  let settled = false;
  let remaining = ms;
  let startedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const start = () => {
    startedAt = Date.now();
    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      commit();
    }, remaining);
  };
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  start();
  return {
    undo() {
      if (settled) return false;
      settled = true;
      stop();
      return true;
    },
    flush() {
      if (settled) return;
      settled = true;
      stop();
      commit();
    },
    pause() {
      if (settled || !timer) return;
      stop();
      remaining = Math.max(0, remaining - (Date.now() - startedAt));
    },
    resume() {
      if (settled || timer) return;
      start();
    },
    get settled() {
      return settled;
    },
  };
}

/** How long Undo stays up (the review found 5 s too short to notice and reach). */
export const UNDO_MS = 7000;
