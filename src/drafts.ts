export type Draft = {
  clientId: string;
  ownerId: string;
  bookId: string;
  note: string;
  pageRef: string | null;
  createdAt: string;
  media?: DraftMedia[];
};

export type DraftMedia = {
  id: string;
  kind: "photo" | "audio";
  blob: Blob;
  mime: string;
  name: string;
};

const database = "marginalia-drafts";
function openDrafts(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("posts", { keyPath: "clientId" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transaction<T>(
  mode: IDBTransactionMode,
  operation: (
    store: IDBObjectStore,
    resolve: (value: T) => void,
    reject: (reason: unknown) => void,
  ) => void,
): Promise<T> {
  const db = await openDrafts();
  try {
    return await new Promise<T>((resolve, reject) =>
      operation(
        db.transaction("posts", mode).objectStore("posts"),
        resolve,
        reject,
      ),
    );
  } finally {
    db.close();
  }
}
export function saveDraft(draft: Draft): Promise<void> {
  return transaction("readwrite", (store, resolve, reject) => {
    const request = store.put(draft);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
export function removeDraft(clientId: string): Promise<void> {
  return transaction("readwrite", (store, resolve, reject) => {
    const request = store.delete(clientId);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
export function listDrafts(ownerId: string): Promise<Draft[]> {
  return transaction("readonly", (store, resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () =>
      resolve(
        (request.result as Draft[])
          .filter((d) => d.ownerId === ownerId)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      );
    request.onerror = () => reject(request.error);
  });
}
export async function clearDrafts(ownerId: string): Promise<void> {
  const drafts = await listDrafts(ownerId);
  await Promise.all(drafts.map((d) => removeDraft(d.clientId)));
}
