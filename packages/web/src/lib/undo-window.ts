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
  readonly settled: boolean;
}

export function createUndoWindow(commit: () => void, ms: number): UndoWindow {
  let settled = false;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    commit();
  }, ms);
  return {
    undo() {
      if (settled) return false;
      settled = true;
      clearTimeout(timer);
      return true;
    },
    flush() {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      commit();
    },
    get settled() {
      return settled;
    },
  };
}

export const UNDO_MS = 5000;
