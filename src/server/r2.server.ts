// Server-only: listing/category photos go to Cloudflare R2 over its S3 API and are served
// from the bucket's public URL. Until R2 keys exist, Cloudinary is used instead (R2 wins
// once both are set). Keys are read per request and never reach the browser.
import { AwsClient } from "aws4fetch";

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

const env = () => {
  const e = process.env;
  const [account, keyId, secret, bucket, publicUrl] = [
    e["R2_ACCOUNT_ID"],
    e["R2_ACCESS_KEY_ID"],
    e["R2_SECRET_ACCESS_KEY"],
    e["R2_BUCKET"],
    e["R2_PUBLIC_URL"],
  ];
  return account && keyId && secret && bucket && publicUrl
    ? { account, keyId, secret, bucket, publicUrl: publicUrl.replace(/\/+$/, "") }
    : null;
};

const cloudinary = () => {
  const e = process.env;
  const [cloud, key, secret] = [
    e["CLOUDINARY_CLOUD_NAME"],
    e["CLOUDINARY_API_KEY"],
    e["CLOUDINARY_API_SECRET"],
  ];
  return cloud && key && secret ? { cloud, key, secret } : null;
};

export const photosConnected = () => env() !== null || cloudinary() !== null;

/**
 * The image type from the file's first bytes; the browser's claimed type is ignored, so
 * nothing but a JPEG/PNG/WebP is ever stored (no SVG/HTML served from the photo domain).
 */
export function photoType(head: Uint8Array): { ext: string; type: string } | null {
  const at = (i: number, ...b: number[]) => b.every((x, j) => head[i + j] === x);
  if (at(0, 0xff, 0xd8, 0xff)) return { ext: "jpg", type: "image/jpeg" };
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
    return { ext: "png", type: "image/png" };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50))
    return { ext: "webp", type: "image/webp" };
  return null;
}

export class PhotoRefused extends Error {}

/** Stores the photo under a random key and returns its public https URL. */
export async function putPhoto(file: File): Promise<string> {
  const r2 = env();
  const cl = r2 ? null : cloudinary();
  if (!r2 && !cl) throw new PhotoRefused("Photo uploads aren't set up yet.");
  if (file.size > MAX_PHOTO_BYTES) throw new PhotoRefused("Please use a photo under 8 MB.");
  const body = new Uint8Array(await file.arrayBuffer());
  const kind = photoType(body.subarray(0, 12));
  if (!kind) throw new PhotoRefused("Please use a JPEG, PNG or WebP photo.");
  const id = crypto.randomUUID();
  if (!r2)
    return putCloudinary(cl!, id, new File([body], `${id}.${kind.ext}`, { type: kind.type }));
  const key = `photos/${id}.${kind.ext}`;
  const aws = new AwsClient({
    accessKeyId: r2.keyId,
    secretAccessKey: r2.secret,
    service: "s3",
    region: "auto",
  });
  const res = await aws.fetch(
    `https://${r2.account}.r2.cloudflarestorage.com/${r2.bucket}/${key}`,
    {
      method: "PUT",
      body,
      headers: {
        "Content-Type": kind.type,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    },
  );
  // R2's error body is XML naming the bucket/key, never the secret.
  if (!res.ok) throw new Error(`R2 ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return `${r2.publicUrl}/${key}`;
}

/** Signed upload (signature = SHA-1 of the sorted params + secret, per Cloudinary's docs). */
async function putCloudinary(
  cl: { cloud: string; key: string; secret: string },
  id: string,
  photo: File,
): Promise<string> {
  const params = `folder=photos&public_id=${id}&timestamp=${Math.floor(Date.now() / 1000)}`;
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(params + cl.secret));
  const form = new FormData();
  for (const [k, v] of new URLSearchParams(params)) form.set(k, v);
  form.set("api_key", cl.key);
  form.set(
    "signature",
    [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join(""),
  );
  form.set("file", photo);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cl.cloud}/image/upload`, {
    method: "POST",
    body: form,
  });
  // Cloudinary's error body is a JSON message, never the secret.
  if (!res.ok) throw new Error(`Cloudinary ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const { secure_url } = (await res.json()) as { secure_url: string };
  // Serve WebP/AVIF at a sensible quality to phones automatically.
  return secure_url.replace("/image/upload/", "/image/upload/f_auto,q_auto/");
}
