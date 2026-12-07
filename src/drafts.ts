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
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDrafts();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("posts", mode);
      const request = operation(tx.objectStore("posts"));
      let result: T;
      request.onsuccess = () => {
        result = request.result;
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error ?? new Error("Draft storage aborted"));
      tx.onerror = () => reject(tx.error ?? new Error("Draft storage failed"));
    });
  } finally {
    db.close();
  }
}
export async function saveDraft(draft: Draft): Promise<void> {
  await transaction("readwrite", (store) => store.put(draft));
}
export function removeDraft(clientId: string): Promise<void> {
  return transaction("readwrite", (store) => store.delete(clientId));
}
export async function listDrafts(ownerId: string): Promise<Draft[]> {
  const drafts = await transaction<Draft[]>("readonly", (store) =>
    store.getAll(),
  );
  return drafts
    .filter((d) => d.ownerId === ownerId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function clearDrafts(ownerId: string): Promise<void> {
  const drafts = await listDrafts(ownerId);
  await Promise.all(drafts.map((d) => removeDraft(d.clientId)));
}
