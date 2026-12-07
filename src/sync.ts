import type { SupabaseClient } from "@supabase/supabase-js";
import { listDrafts, removeDraft, type Draft, type DraftMedia } from "./drafts";
import { mediaPath } from "./media";

export type SyncedEntry = {
  id: string;
  user_note: string;
  page_ref: string | null;
  media_refs: string[];
};

export type PostPayload = {
  owner_id: string;
  book_id: string;
  client_id: string;
  type: "post";
  user_note: string;
  page_ref: string | null;
  media_refs: string[];
};

export type SyncGateway = {
  uploadMedia(path: string, attachment: DraftMedia): Promise<void>;
  insertEntry(payload: PostPayload): Promise<SyncedEntry>;
  findEntry(clientId: string): Promise<SyncedEntry>;
};

export function supabaseSyncGateway(client: SupabaseClient): SyncGateway {
  return {
    async uploadMedia(path, attachment) {
      const { error } = await client.storage
        .from("post-media")
        .upload(path, attachment.blob, {
          upsert: true,
          contentType: attachment.mime,
        });
      if (error) throw error;
    },
    async insertEntry(payload) {
      const { data, error } = await client
        .from("entries")
        .insert(payload)
        .select("id,user_note,page_ref,media_refs")
        .single();
      if (error) throw error;
      return data as SyncedEntry;
    },
    async findEntry(clientId) {
      const { data, error } = await client
        .from("entries")
        .select("id,user_note,page_ref,media_refs")
        .eq("client_id", clientId)
        .single();
      if (error) throw error;
      return data as SyncedEntry;
    },
  };
}

export async function syncDrafts(
  ownerId: string,
  gateway: SyncGateway,
  onAcknowledged?: (entry: SyncedEntry, draft: Draft) => void,
): Promise<void> {
  for (const draft of await listDrafts(ownerId)) {
    const paths: string[] = [];
    for (const attachment of draft.media ?? []) {
      const path = mediaPath(draft.ownerId, draft.clientId, attachment);
      await gateway.uploadMedia(path, attachment);
      paths.push(path);
    }
    const payload: PostPayload = {
      owner_id: draft.ownerId,
      book_id: draft.bookId,
      client_id: draft.clientId,
      type: "post",
      user_note: draft.note,
      page_ref: draft.pageRef,
      media_refs: paths,
    };
    let acknowledged: SyncedEntry;
    try {
      acknowledged = await gateway.insertEntry(payload);
    } catch (error) {
      if ((error as { code?: string }).code !== "23505") throw error;
      acknowledged = await gateway.findEntry(draft.clientId);
    }
    await removeDraft(draft.clientId);
    onAcknowledged?.(acknowledged, draft);
  }
}
