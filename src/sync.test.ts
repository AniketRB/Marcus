import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { listDrafts, saveDraft, type Draft } from "./drafts";
import { prepareMedia } from "./media";
import { syncDrafts, type SyncGateway, type SyncedEntry } from "./sync";

const acknowledged: SyncedEntry = {
  id: crypto.randomUUID(),
  user_note: "An offline thought",
  page_ref: "9",
  media_refs: [],
};

function draft(ownerId: string): Draft {
  return {
    clientId: crypto.randomUUID(),
    ownerId,
    bookId: crypto.randomUUID(),
    note: acknowledged.user_note,
    pageRef: acknowledged.page_ref,
    createdAt: new Date().toISOString(),
    media: [
      prepareMedia(
        new Blob(["photo"], { type: "image/jpeg" }),
        "photo",
        "page.jpg",
      ),
      prepareMedia(
        new Blob(["audio"], { type: "audio/webm" }),
        "audio",
        "voice",
      ),
    ],
  };
}

describe("draft synchronization", () => {
  it("keeps the draft after a partial upload and retries stable paths", async () => {
    const owner = crypto.randomUUID();
    const pending = draft(owner);
    await saveDraft(pending);
    const firstPaths: string[] = [];
    let insertCount = 0;
    const gateway: SyncGateway = {
      async uploadMedia(path) {
        firstPaths.push(path);
        if (firstPaths.length === 2) throw new Error("network interrupted");
      },
      async insertEntry() {
        insertCount++;
        return acknowledged;
      },
      async findEntry() {
        throw new Error("unexpected lookup");
      },
    };
    await expect(syncDrafts(owner, gateway)).rejects.toThrow(
      "network interrupted",
    );
    expect(await listDrafts(owner)).toHaveLength(1);
    expect(insertCount).toBe(0);

    const retryPaths: string[] = [];
    gateway.uploadMedia = async (path) => {
      retryPaths.push(path);
    };
    await syncDrafts(owner, gateway);
    expect(retryPaths).toEqual(firstPaths);
    expect(insertCount).toBe(1);
    expect(await listDrafts(owner)).toEqual([]);
  });

  it("acknowledges an existing post after an uncertain insert response", async () => {
    const owner = crypto.randomUUID();
    const pending = draft(owner);
    await saveDraft(pending);
    let lookedUp = "";
    let delivered = "";
    await syncDrafts(
      owner,
      {
        async uploadMedia() {},
        async insertEntry() {
          throw { code: "23505" };
        },
        async findEntry(clientId) {
          lookedUp = clientId;
          return acknowledged;
        },
      },
      (entry) => {
        delivered = entry.id;
      },
    );
    expect(lookedUp).toBe(pending.clientId);
    expect(delivered).toBe(acknowledged.id);
    expect(await listDrafts(owner)).toEqual([]);
  });
});
