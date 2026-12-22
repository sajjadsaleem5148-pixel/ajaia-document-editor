import { describe, expect, it } from "vitest";

import { AppError } from "@/server/errors";
import { ACTIONS, assertCan, can, roleFor, type Action } from "@/server/permissions";

const doc = { ownerId: "owner", sharedWith: ["editor"] };

const EXPECTED: Record<"owner" | "editor" | "stranger", Record<Action, 200 | 403 | 404>> = {
  owner: { read: 200, edit: 200, rename: 200, export: 200, share: 200, revoke: 200, delete: 200 },
  editor: { read: 200, edit: 200, rename: 200, export: 200, share: 403, revoke: 403, delete: 403 },
  stranger: { read: 404, edit: 404, rename: 404, export: 404, share: 404, revoke: 404, delete: 404 },
};

function outcome(uid: string, action: Action): 200 | 403 | 404 {
  try {
    assertCan(doc, uid, action);
    return 200;
  } catch (error) {
    if (error instanceof AppError) return error.status as 403 | 404;
    throw error;
  }
}

describe("roleFor", () => {
  it("identifies owner, editor and stranger", () => {
    expect(roleFor(doc, "owner")).toBe("owner");
    expect(roleFor(doc, "editor")).toBe("editor");
    expect(roleFor(doc, "stranger")).toBe("none");
  });

  it("treats the owner as owner even if also listed in sharedWith", () => {
    expect(roleFor({ ownerId: "x", sharedWith: ["x"] }, "x")).toBe("owner");
  });
});

describe("permission matrix", () => {
  for (const [who, row] of Object.entries(EXPECTED)) {
    for (const action of ACTIONS) {
      it(`${who} → ${action} → ${row[action]}`, () => {
        expect(outcome(who, action)).toBe(row[action]);
      });
    }
  }

  it("can() matches the matrix", () => {
    expect(ACTIONS.filter((a) => can("editor", a))).toEqual(["read", "edit", "rename", "export"]);
    expect(ACTIONS.every((a) => can("owner", a))).toBe(true);
    expect(ACTIONS.some((a) => can("none", a))).toBe(false);
  });
});
