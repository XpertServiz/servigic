import { randomUUID } from "node:crypto";
import { UTApi } from "uploadthing/server";
import { fileKeyOf } from "@/lib/directUpload";

// Private files (voice notes, ID card / police certificate / document images, guarantee claim photos).
// They are kept in a private Supabase Storage bucket (free plan; UploadThing's private files need a paid plan). The stored
// address (".../storage/v1/object/authenticated/<bucket>/<path>") does not open on its own: apps and the admin panel get a
// signed link that expires (default 1 hour). Files the apps upload to UploadThing first are moved here by toPrivate().
// When SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY are not set, everything stays on UploadThing
// as before (best-effort private ACL, which needs a paid UploadThing plan).
const utapi = new UTApi();

const SB_URL = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const BUCKET = process.env.PRIVATE_FILES_BUCKET || "private-files";
const MAX_BYTES = 10 * 1024 * 1024;

function sbOn(): boolean {
  return Boolean(SB_URL && SB_KEY);
}

function sbHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { Authorization: `Bearer ${SB_KEY}`, apikey: SB_KEY, ...extra };
}

/** The path inside the private bucket of a stored address, or null when it is not one. */
function sbPathOf(url: string | null | undefined): string | null {
  if (!url || !SB_URL || !url.startsWith(`${SB_URL}/storage/v1/object/`)) return null;
  const m = url.slice(SB_URL.length).match(new RegExp(`^/storage/v1/object/(?:authenticated/)?${BUCKET}/([^?#]+)$`));
  return m ? m[1] : null;
}

/** True for a signed (expiring) link to a private file: such a link is only ever handed out, never stored. */
export function isSignedPrivateLink(url: string | null | undefined): boolean {
  return Boolean(url && SB_URL && url.startsWith(`${SB_URL}/storage/v1/object/sign/${BUCKET}/`));
}

let bucketReady = false;
async function ensureBucket(): Promise<void> {
  if (bucketReady) return;
  const res = await fetch(`${SB_URL}/storage/v1/bucket/${BUCKET}`, { headers: sbHeaders() });
  if (!res.ok) {
    // First use: create the bucket as private (409 = someone else created it meanwhile).
    const made = await fetch(`${SB_URL}/storage/v1/bucket`, {
      method: "POST",
      headers: sbHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: MAX_BYTES }),
    });
    if (!made.ok && made.status !== 409) throw new Error(`Private storage bucket could not be created (${made.status})`);
  }
  bucketReady = true;
}

const EXT: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/heic": ".heic", "application/pdf": ".pdf", "audio/mp4": ".m4a", "audio/m4a": ".m4a", "audio/x-m4a": ".m4a", "audio/aac": ".aac" };

async function sbUpload(bytes: ArrayBuffer, contentType: string, folder: string): Promise<string> {
  await ensureBucket();
  const path = `${folder}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}${EXT[contentType] ?? ""}`;
  const res = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: sbHeaders({ "Content-Type": contentType || "application/octet-stream", "x-upsert": "false" }),
    body: bytes,
  });
  if (!res.ok) throw new Error(`Private upload failed (${res.status})`);
  return `${SB_URL}/storage/v1/object/authenticated/${BUCKET}/${path}`;
}

export async function uploadPrivate(file: File, folder = "voice"): Promise<string> {
  if (sbOn()) {
    try {
      return await sbUpload(await file.arrayBuffer(), file.type, folder);
    } catch (e) {
      console.error("[privateFiles] upload", e);
    }
  }
  const priv = await utapi.uploadFiles(file, { acl: "private" }).catch(() => null);
  if (priv && !priv.error) return priv.data.ufsUrl;
  const pub = await utapi.uploadFiles(file);
  if (pub.error) throw new Error(pub.error.message);
  return pub.data.ufsUrl;
}

/** A link to a stored file that stops working after `seconds`. null when it is not one of our files. */
export async function signedUrl(stored: string | null | undefined, seconds = 3600): Promise<string | null> {
  const path = sbPathOf(stored);
  if (path) {
    if (!sbOn()) return null;
    try {
      const res = await fetch(`${SB_URL}/storage/v1/object/sign/${BUCKET}/${path}`, {
        method: "POST",
        headers: sbHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ expiresIn: seconds }),
      });
      if (!res.ok) return null;
      const j = (await res.json()) as { signedURL?: string };
      return j.signedURL ? `${SB_URL}/storage/v1${j.signedURL}` : null;
    } catch {
      return null;
    }
  }
  const key = fileKeyOf(stored);
  if (!key) return null;
  try {
    return (await utapi.generateSignedURL(key, { expiresIn: seconds })).ufsUrl;
  } catch {
    return null;
  }
}

/**
 * Makes freshly uploaded files private and returns their new stored addresses (same order; an address that could not be
 * moved comes back unchanged). UploadThing files are copied into the private bucket and then deleted from UploadThing.
 * Save the returned addresses, not the ones the app sent.
 */
export async function toPrivate<T extends string | null | undefined>(urls: T[], folder = "kyc"): Promise<T[]> {
  return Promise.all(
    urls.map(async (url) => {
      const key = fileKeyOf(url);
      if (!url || !key || sbPathOf(url) || !isOurFile(url)) return url;
      if (sbOn()) {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`download ${res.status}`);
          const bytes = await res.arrayBuffer();
          if (bytes.byteLength > MAX_BYTES) throw new Error("too big");
          const moved = await sbUpload(bytes, (res.headers.get("content-type") ?? "").split(";")[0].trim(), folder);
          await utapi.deleteFiles(key).catch((e) => console.error("[privateFiles] delete", e));
          return moved as T;
        } catch (e) {
          console.error("[privateFiles] move", e);
        }
      }
      await utapi.updateACL(key, "private").catch(() => null);
      return url;
    }),
  );
}

/** True when the address is a file in our own storage (so a client cannot attach someone else's link). */
export function isOurFile(url: string | null | undefined): boolean {
  if (!url) return false;
  if (sbPathOf(url)) return true;
  try {
    const u = new URL(url);
    return (u.hostname.endsWith(".ufs.sh") || u.hostname === "utfs.io") && Boolean(fileKeyOf(url));
  } catch {
    return false;
  }
}

/** Audio files the apps may send: m4a / mp4 audio (AAC). Checked by content, not only the name. */
export function looksLikeM4a(bytes: Uint8Array): boolean {
  // ISO base media file: bytes 4..7 are "ftyp"; or a raw AAC (ADTS) stream starting 0xFFF.
  const ftyp = bytes.length > 8 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
  const adts = bytes.length > 2 && bytes[0] === 0xff && (bytes[1] & 0xf0) === 0xf0;
  return ftyp || adts;
}

export const VOICE_MAX_BYTES = 1_100_000; // ~1 MB (60 s at 64 kbps is about 480 KB)
export const VOICE_MAX_SECONDS = 60;
