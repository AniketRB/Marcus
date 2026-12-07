import { expect, test } from "@playwright/test";

test("browser drafts survive offline capture and separate accounts", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const modulePath = "/src/drafts.ts";
    (globalThis as typeof globalThis & { draftStore?: unknown }).draftStore =
      await import(modulePath);
  });
  await context.setOffline(true);
  const clientId = await page.evaluate(async () => {
    const store = (
      globalThis as typeof globalThis & {
        draftStore: {
          saveDraft: (draft: object) => Promise<void>;
          listDrafts: (owner: string) => Promise<unknown[]>;
        };
      }
    ).draftStore;
    const id = crypto.randomUUID();
    await store.saveDraft({
      clientId: id,
      ownerId: "reader-a",
      bookId: "book-a",
      note: "Saved while offline",
      pageRef: "42",
      createdAt: new Date().toISOString(),
    });
    if ((await store.listDrafts("reader-a")).length !== 1)
      throw new Error("Offline draft was not saved");
    if ((await store.listDrafts("reader-b")).length !== 0)
      throw new Error("Another account can see the draft");
    return id;
  });
  await context.setOffline(false);
  await page.reload();
  const restored = await page.evaluate(async (id) => {
    const modulePath = "/src/drafts.ts";
    const store = await import(modulePath);
    const alice = await store.listDrafts("reader-a");
    const bob = await store.listDrafts("reader-b");
    await store.removeDraft(id);
    return { note: alice[0]?.note, bob: bob.length };
  }, clientId);
  expect(restored).toEqual({ note: "Saved while offline", bob: 0 });
});
