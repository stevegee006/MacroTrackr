import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUndoWindow } from './undo-window';

describe('createUndoWindow', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('commits after the window when not undone', () => {
    const commit = vi.fn();
    const w = createUndoWindow(commit, 5000);
    vi.advanceTimersByTime(4999);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(commit).toHaveBeenCalledOnce();
    expect(w.settled).toBe(true);
  });

  it('pauses while held and resumes with the time left', () => {
    const commit = vi.fn();
    const w = createUndoWindow(commit, 5000);
    vi.advanceTimersByTime(3000);
    w.pause();
    vi.advanceTimersByTime(10000);
    expect(commit).not.toHaveBeenCalled();
    w.resume();
    vi.advanceTimersByTime(1999);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(commit).toHaveBeenCalledOnce();
  });

  it('never commits once undone', () => {
    const commit = vi.fn();
    const w = createUndoWindow(commit, 5000);
    expect(w.undo()).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(commit).not.toHaveBeenCalled();
  });

  it('cannot be undone after it committed', () => {
    const commit = vi.fn();
    const w = createUndoWindow(commit, 5000);
    vi.advanceTimersByTime(5000);
    expect(w.undo()).toBe(false);
    expect(commit).toHaveBeenCalledOnce();
  });

  it('flush commits immediately, once', () => {
    const commit = vi.fn();
    const w = createUndoWindow(commit, 5000);
    w.flush();
    w.flush();
    vi.advanceTimersByTime(10_000);
    expect(commit).toHaveBeenCalledOnce();
    expect(w.undo()).toBe(false);
  });
});
