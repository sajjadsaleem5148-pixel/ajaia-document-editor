import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AutosaveController, type SaveStatus } from "@/lib/editor/autosave";

class Conflict extends Error {}

/** A save function whose calls stay pending until the test resolves them. */
function controllableSave() {
  const calls: { snapshot: string; version: number; resolve: () => void; reject: (e: unknown) => void }[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  let version = 1;
  const save = (snapshot: string, v: number) =>
    new Promise<{ version: number }>((resolve, reject) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      calls.push({
        snapshot,
        version: v,
        resolve: () => {
          inFlight -= 1;
          version += 1;
          resolve({ version });
        },
        reject: (e) => {
          inFlight -= 1;
          reject(e);
        },
      });
    });
  return { save, calls, maxInFlight: () => maxInFlight };
}

function setup() {
  let text = "a";
  const statuses: SaveStatus[] = [];
  const backend = controllableSave();
  const ctrl = new AutosaveController<string, { version: number }>({
    initialVersion: 1,
    delayMs: 1000,
    getSnapshot: () => text,
    save: backend.save,
    isConflict: (e) => e instanceof Conflict,
    onStatus: (s) => statuses.push(s),
  });
  const edit = (next: string) => {
    text = next;
    ctrl.markDirty();
  };
  return { ctrl, edit, backend, statuses, last: () => statuses.at(-1) };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("AutosaveController", () => {
  it("saves once, about 1 second after typing stops", async () => {
    const { edit, backend, last } = setup();
    edit("ab");
    await vi.advanceTimersByTimeAsync(600);
    edit("abc");
    await vi.advanceTimersByTimeAsync(600);
    expect(backend.calls).toHaveLength(0); // debounce restarted
    expect(last()).toBe("dirty");
    await vi.advanceTimersByTimeAsync(400);
    expect(backend.calls).toHaveLength(1);
    expect(backend.calls[0].snapshot).toBe("abc");
    expect(last()).toBe("saving");
    backend.calls[0].resolve();
    await settle();
    expect(last()).toBe("saved");
  });

  it("flush() saves immediately (Ctrl/Cmd+S)", async () => {
    const { ctrl, edit, backend } = setup();
    edit("ab");
    void ctrl.flush();
    await settle();
    expect(backend.calls).toHaveLength(1);
  });

  it("never runs two saves at once, and saves edits made during a save", async () => {
    const { ctrl, edit, backend, last } = setup();
    edit("v1");
    void ctrl.flush();
    await settle();
    edit("v2"); // typed while v1 is saving
    void ctrl.flush(); // and pressed Ctrl+S
    await vi.advanceTimersByTimeAsync(5000);
    expect(backend.calls).toHaveLength(1); // still waiting on v1

    backend.calls[0].resolve();
    await settle();
    expect(backend.calls).toHaveLength(2);
    expect(backend.calls[1].snapshot).toBe("v2");
    expect(backend.calls[1].version).toBe(2); // uses the version returned by the first save
    backend.calls[1].resolve();
    await settle();
    expect(backend.maxInFlight()).toBe(1);
    expect(last()).toBe("saved");
    expect(ctrl.hasUnsavedChanges()).toBe(false);
  });

  it("reports failure, keeps changes unsaved, and retries on flush()", async () => {
    const { ctrl, edit, backend, last } = setup();
    edit("x");
    void ctrl.flush();
    await settle();
    backend.calls[0].reject(new Error("Network down"));
    await settle();
    expect(last()).toBe("error");
    expect(ctrl.hasUnsavedChanges()).toBe(true);

    void ctrl.flush();
    await settle();
    expect(backend.calls).toHaveLength(2);
    backend.calls[1].resolve();
    await settle();
    expect(last()).toBe("saved");
  });

  it("stops autosaving after a conflict", async () => {
    const { ctrl, edit, backend, last } = setup();
    edit("x");
    void ctrl.flush();
    await settle();
    backend.calls[0].reject(new Conflict());
    await settle();
    expect(last()).toBe("conflict");

    edit("more typing");
    await vi.advanceTimersByTimeAsync(5000);
    void ctrl.flush();
    await settle();
    expect(backend.calls).toHaveLength(1);
    expect(last()).toBe("conflict");
    expect(ctrl.hasUnsavedChanges()).toBe(true);
  });
});
