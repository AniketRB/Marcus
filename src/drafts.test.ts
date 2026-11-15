import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { listDrafts, removeDraft, saveDraft, type Draft } from "./drafts";

describe("private offline drafts", () => {
  it("persists across reads, isolates accounts, and removes only the acknowledged draft", async () => {
    const alice: Draft = {
      clientId: crypto.randomUUID(),
      ownerId: "alice",
      bookId: "book-a",
      note: "first thought",
      pageRef: "12",
      createdAt: new Date().toISOString(),
    };
    const bob: Draft = {
      ...alice,
      clientId: crypto.randomUUID(),
      ownerId: "bob",
      note: "other account",
    };
    await saveDraft(alice);
    await saveDraft(bob);
    expect((await listDrafts("alice")).map((d) => d.note)).toEqual([
      "first thought",
    ]);
    expect((await listDrafts("bob")).map((d) => d.note)).toEqual([
      "other account",
    ]);
    await removeDraft(alice.clientId);
    expect(await listDrafts("alice")).toEqual([]);
    expect(await listDrafts("bob")).toHaveLength(1);
    await removeDraft(bob.clientId);
  });
});
