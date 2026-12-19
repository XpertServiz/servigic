import { UTApi } from "uploadthing/server";
import { fileKeyOf } from "@/lib/directUpload";

// Private files (voice notes, ID card / selfie / police certificate images): stored with UploadThing's "private" access setting,
// so the plain file address does not open. Apps and the admin panel get a signed link that expires (default 1 hour).
// If private files are not switched on for the UploadThing app (Dashboard > Settings > "Allow overriding ACL"), the upload falls
// back to the normal setting; the stored address is still never sent to anyone except through signedUrl() / the admin proxy.
const utapi = new UTApi();

export async function uploadPrivate(file: File): Promise<string> {
  const priv = await utapi.uploadFiles(file, { acl: "private" }).catch(() => null);
  if (priv && !priv.error) return priv.data.ufsUrl;
  const pub = await utapi.uploadFiles(file);
  if (pub.error) throw new Error(pub.error.message);
  return pub.data.ufsUrl;
}

/** A link to a stored file that stops working after `seconds`. null when it is not one of our files. */
export async function signedUrl(stored: string | null | undefined, seconds = 3600): Promise<string | null> {
  const key = fileKeyOf(stored);
  if (!key) return null;
  try {
    return (await utapi.generateSignedURL(key, { expiresIn: seconds })).ufsUrl;
  } catch {
    return null;
  }
}

/** Switch already-uploaded files to private (best effort: needs ACL overrides enabled in UploadThing). */
export async function makePrivate(urls: (string | null | undefined)[]): Promise<boolean> {
  const keys = urls.map(fileKeyOf).filter((k): k is string => Boolean(k));
  if (keys.length === 0) return true;
  try {
    return (await utapi.updateACL(keys, "private")).success;
  } catch {
    return false;
  }
}

/** True when the address is a file in our own UploadThing app (so a client cannot attach someone else's link). */
export function isOurFile(url: string | null | undefined): boolean {
  if (!url) return false;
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
