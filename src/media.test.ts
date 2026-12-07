import { describe, expect, it } from "vitest";
import { mediaPath, prepareMedia } from "./media";

describe("media capture", () => {
  it("uses a stable owner-scoped path for retries", () => {
    const media = prepareMedia(
      new Blob(["photo"], { type: "image/jpeg" }),
      "photo",
      "page.jpg",
    );
    const path = mediaPath("owner-a", "post-a", media);
    expect(path).toBe(mediaPath("owner-a", "post-a", media));
    expect(path).toMatch(/^owner-a\/post-a\/.+\.jpg$/);
  });
  it("rejects unsupported and oversized media before local storage", () => {
    expect(() =>
      prepareMedia(new Blob(["x"], { type: "text/plain" }), "photo", "x"),
    ).toThrow();
    expect(() =>
      prepareMedia(
        new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: "image/png" }),
        "photo",
        "large",
      ),
    ).toThrow();
  });
});
