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
  it("keeps photo and audio blobs intact until the post is acknowledged", async () => {
    const draft: Draft = {
      clientId: crypto.randomUUID(),
      ownerId: "media-reader",
      bookId: "book-1",
      note: "I noticed this",
      pageRef: null,
      createdAt: new Date().toISOString(),
      media: [
        {
          id: crypto.randomUUID(),
          kind: "photo",
          blob: new Blob(["photo bytes"], { type: "image/jpeg" }),
          mime: "image/jpeg",
          name: "page.jpg",
        },
        {
          id: crypto.randomUUID(),
          kind: "audio",
          blob: new Blob(["audio bytes"], { type: "audio/webm" }),
          mime: "audio/webm",
          name: "voice-note",
        },
      ],
    };
    await saveDraft(draft);
    const [restored] = await listDrafts("media-reader");
    expect(restored.media).toHaveLength(2);
    expect(await restored.media![0].blob.text()).toBe("photo bytes");
    expect(await restored.media![1].blob.text()).toBe("audio bytes");
    await removeDraft(draft.clientId);
  });
});
