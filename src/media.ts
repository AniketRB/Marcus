import type { DraftMedia } from "./drafts";

const allowedPhotos = new Set(["image/jpeg", "image/png", "image/webp"]);
const allowedAudio = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
]);
export function prepareMedia(
  blob: Blob,
  kind: "photo" | "audio",
  name: string,
): DraftMedia {
  const mime = blob.type.split(";")[0].toLowerCase();
  if (!(kind === "photo" ? allowedPhotos : allowedAudio).has(mime))
    throw new Error(
      "This media format is not supported. Use JPEG, PNG or WebP photos, or a common audio format.",
    );
  if (blob.size === 0 || blob.size > 10 * 1024 * 1024)
    throw new Error("Media must be between 1 byte and 10 MB.");
  return {
    id: crypto.randomUUID(),
    kind,
    blob,
    mime,
    name: name.slice(0, 120),
  };
}
export function mediaPath(
  ownerId: string,
  clientId: string,
  media: DraftMedia,
): string {
  const extension: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "audio/webm": "webm",
    "audio/mp4": "m4a",
    "audio/ogg": "ogg",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
  };
  const suffix = extension[media.mime];
  if (!suffix) throw new Error("Unsupported media type.");
  return `${ownerId}/${clientId}/${media.id}.${suffix}`;
}
