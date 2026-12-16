// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { PhotoRefused, photoType, putPhoto } from "./r2.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const bytes = (...b: number[]) => new Uint8Array([...b, ...Array(12).fill(0)]);
const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");

it("knows a photo by its bytes, not its name", () => {
  expect(photoType(bytes(0xff, 0xd8, 0xff))?.type).toBe("image/jpeg");
  expect(photoType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.ext).toBe("png");
  expect(photoType(webp)?.ext).toBe("webp");
  expect(photoType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  expect(photoType(new TextEncoder().encode("RIFF\0\0\0\0WAVEfmt "))).toBeNull();
});

it("uploads only real photos, and only once R2 is set up", async () => {
  const jpeg = new File([bytes(0xff, 0xd8, 0xff)], "a.jpg");
  await expect(putPhoto(jpeg)).rejects.toThrow("aren't set up");

  for (const [k, v] of Object.entries({
    R2_ACCOUNT_ID: "acct",
    R2_ACCESS_KEY_ID: "id",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_BUCKET: "photos",
    R2_PUBLIC_URL: "https://img.example.com/",
  }))
    vi.stubEnv(k, v);
  const sent: Request[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (r: Request) => (sent.push(r), new Response(null, { status: 200 }))),
  );

  const svg = new File(["<svg/>"], "a.jpg", { type: "image/jpeg" });
  await expect(putPhoto(svg)).rejects.toBeInstanceOf(PhotoRefused);
  expect(sent).toHaveLength(0);

  const url = await putPhoto(jpeg);
  expect(url).toMatch(/^https:\/\/img\.example\.com\/photos\/[0-9a-f-]{36}\.jpg$/);
  expect(sent[0]!.url).toBe(
    `https://acct.r2.cloudflarestorage.com/photos/${url.split("/").slice(3).join("/")}`,
  );
  expect(sent[0]!.method).toBe("PUT");
  expect(sent[0]!.headers.get("content-type")).toBe("image/jpeg");
  expect(sent[0]!.headers.get("authorization")).toMatch(/^AWS4-HMAC-SHA256 /);
});

it("uses Cloudinary with a signed upload until R2 is set up", async () => {
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "gze");
  vi.stubEnv("CLOUDINARY_API_KEY", "key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "shh");
  const sent: { url: string; form: FormData }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const form = init.body as FormData;
      sent.push({ url, form });
      return Response.json({
        secure_url: `https://res.cloudinary.com/gze/image/upload/v1/photos/${form.get("public_id")}.jpg`,
      });
    }),
  );

  const url = await putPhoto(new File([bytes(0xff, 0xd8, 0xff)], "a.jpg"));
  const { url: endpoint, form } = sent[0]!;
  expect(endpoint).toBe("https://api.cloudinary.com/v1_1/gze/image/upload");
  expect(url).toBe(
    `https://res.cloudinary.com/gze/image/upload/f_auto,q_auto/v1/photos/${form.get("public_id")}.jpg`,
  );
  expect(form.get("api_key")).toBe("key");
  expect((form.get("file") as File).type).toBe("image/jpeg");
  // Cloudinary answers "Missing required parameter - file" to a nameless Blob.
  expect((form.get("file") as File).name).toBe(`${form.get("public_id")}.jpg`);
  const signed = `folder=photos&public_id=${form.get("public_id")}&timestamp=${form.get("timestamp")}shh`;
  const { createHash } = await import("node:crypto");
  expect(form.get("signature")).toBe(createHash("sha1").update(signed).digest("hex"));
  expect([...form.keys()].join()).not.toContain("secret");
});
