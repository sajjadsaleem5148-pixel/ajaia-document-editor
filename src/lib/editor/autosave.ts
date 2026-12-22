/**
 * Framework-free autosave loop, so its guarantees can be unit tested:
 * - saves are debounced (`delayMs` after the last edit), or forced with flush();
 * - at most one save request is in flight at a time;
 * - edits made while a save is in flight are saved afterwards, never lost;
 * - a 409 conflict stops autosaving until the editor is reloaded.
 *
 * Every edit bumps `changeSeq`; a save remembers which sequence number it
 * sent, so we know whether newer edits arrived while it was running.
 */
export type SaveStatus = "saved" | "dirty" | "saving" | "error" | "conflict";

export interface AutosaveOptions<S, R extends { version: number }> {
  initialVersion: number;
  delayMs: number;
  getSnapshot: () => S;
  save: (snapshot: S, version: number) => Promise<R>;
  isConflict: (error: unknown) => boolean;
  onStatus: (status: SaveStatus, errorMessage: string | null) => void;
  onSaved?: (result: R) => void;
}

export class AutosaveController<S, R extends { version: number }> {
  private version: number;
  private changeSeq = 0;
  private savedSeq = 0;
  private inFlight = false;
  private flushRequested = false;
  private conflicted = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private opts: AutosaveOptions<S, R>) {
    this.version = opts.initialVersion;
  }

  /** Replace callbacks (e.g. with ones that close over newer React state). */
  configure(patch: Partial<Pick<AutosaveOptions<S, R>, "getSnapshot" | "save" | "onSaved">>): void {
    this.opts = { ...this.opts, ...patch };
  }

  /** Call on every edit. */
  markDirty(): void {
    this.changeSeq += 1;
    if (this.conflicted) return;
    if (!this.inFlight) this.opts.onStatus("dirty", null);
    this.schedule();
  }

  /** Save now (Ctrl/Cmd+S, Retry). If a save is running, saves again right after it. */
  flush(): Promise<void> {
    return this.run();
  }

  hasUnsavedChanges(): boolean {
    return this.changeSeq !== this.savedSeq || this.inFlight;
  }

  get currentVersion(): number {
    return this.version;
  }

  dispose(): void {
    this.clearTimer();
  }

  private schedule() {
    this.clearTimer();
    this.timer = setTimeout(() => void this.run(), this.opts.delayMs);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async run(): Promise<void> {
    this.clearTimer();
    if (this.conflicted) return;
    if (this.inFlight) {
      this.flushRequested = true;
      return;
    }
    if (this.changeSeq === this.savedSeq) {
      this.opts.onStatus("saved", null);
      return;
    }

    const seq = this.changeSeq;
    const snapshot = this.opts.getSnapshot();
    this.inFlight = true;
    this.opts.onStatus("saving", null);

    let result: R;
    try {
      result = await this.opts.save(snapshot, this.version);
    } catch (error) {
      this.inFlight = false;
      this.flushRequested = false;
      if (this.opts.isConflict(error)) {
        this.conflicted = true;
        this.clearTimer();
        this.opts.onStatus("conflict", null);
      } else {
        this.opts.onStatus("error", error instanceof Error ? error.message : "Save failed.");
      }
      return;
    }

    this.version = result.version;
    this.savedSeq = seq;
    this.inFlight = false;
    this.opts.onSaved?.(result);

    if (this.changeSeq === this.savedSeq) {
      this.flushRequested = false;
      this.opts.onStatus("saved", null);
    } else if (this.flushRequested) {
      this.flushRequested = false;
      await this.run();
    } else {
      this.opts.onStatus("dirty", null);
      this.schedule();
    }
  }
}
