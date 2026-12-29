// The ID photos and selfie a pro picks on the sign-up screen. There is no account session until the phone is verified and he signs
// in, so they are kept on the phone (private app storage) and uploaded automatically after the first sign-in (RootNavigator).
//
// Pro 50: the photos are made smaller when saved (the server takes at most 4 MB a photo, and a phone camera can make bigger ones),
// each upload is remembered as soon as it succeeds (a weak connection does not start again from zero), and the pro sees the
// upload with a "Try again" button instead of an empty documents screen when it fails. He never has to take the photos again.
import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";
import * as ImageManipulator from "expo-image-manipulator";
import * as api from "./api";
import { readIdCard } from "./idOcr";

const KEY = "servigic.pendingSignupDocs";
type Pending = {
  phone: string;
  cnic: string;
  cnicBack?: string;
  selfie: string;
  photoConsent: boolean;
  trades?: string[];
  // Filled in as each part reaches the server.
  cnicUrl?: string;
  cnicBackUrl?: string;
  selfieUrl?: string;
  tradesSent?: boolean;
};
const digits = (s: string) => s.replace(/\D/g, "");

/** A smaller JPEG copy in the app's own storage (long side about 1600 px for the ID, 1080 px for the selfie: well under 4 MB). */
async function keep(uri: string, name: string, width: number): Promise<string> {
  const dest = `${FileSystem.documentDirectory}${name}`;
  try {
    const small = await ImageManipulator.manipulateAsync(uri, [{ resize: { width } }], { compress: 0.75, format: ImageManipulator.SaveFormat.JPEG });
    await FileSystem.copyAsync({ from: small.uri, to: dest });
  } catch {
    await FileSystem.copyAsync({ from: uri, to: dest });
  }
  return dest;
}

export async function savePendingDocs(input: { phone: string; cnicUri: string; cnicBackUri: string; selfieUri: string; photoConsent: boolean; trades?: string[] }): Promise<void> {
  const stamp = Date.now();
  const pending: Pending = {
    phone: input.phone,
    cnic: await keep(input.cnicUri, `signup-${stamp}-id.jpg`, 1600),
    cnicBack: await keep(input.cnicBackUri, `signup-${stamp}-id-back.jpg`, 1600),
    selfie: await keep(input.selfieUri, `signup-${stamp}-selfie.jpg`, 1080),
    photoConsent: input.photoConsent,
    trades: input.trades,
  };
  await SecureStore.setItemAsync(KEY, JSON.stringify(pending));
}

async function read(): Promise<Pending | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    return raw ? (JSON.parse(raw) as Pending) : null;
  } catch {
    return null;
  }
}

async function write(p: Pending) {
  await SecureStore.setItemAsync(KEY, JSON.stringify(p)).catch(() => {});
}

/** Removes the saved sign-up photos (after they reached the server, or when the pro chooses to upload different ones). */
export async function clearPendingDocs() {
  const p = await read();
  await SecureStore.deleteItemAsync(KEY).catch(() => {});
  if (!p) return;
  for (const f of [p.cnic, p.selfie, p.cnicBack]) if (f) await FileSystem.deleteAsync(f, { idempotent: true }).catch(() => {});
}

/** Sign-up photos waiting on this phone for this account? */
export async function hasPendingDocs(userPhone: string): Promise<boolean> {
  const p = await read();
  return Boolean(p && digits(p.phone) === digits(userPhone));
}

async function upload(uri: string, name: string): Promise<string> {
  // One quick retry: a short drop in the connection is common on mobile data.
  try {
    return await api.uploadFile(uri, name, "image/jpeg");
  } catch {
    await new Promise((r) => setTimeout(r, 1500));
    return api.uploadFile(uri, name, "image/jpeg");
  }
}

/** After sign-in: uploads the documents picked at sign-up and submits them for verification. "none" = nothing waiting here. */
export async function submitPendingDocs(userPhone: string): Promise<"done" | "failed" | "none"> {
  const p = await read();
  if (!p || digits(p.phone) !== digits(userPhone)) return "none";
  // The trades go on their own, so a problem with one of them never holds back the documents (and the other way round).
  // Pro 50 also sends them with the sign-up itself, so they usually are already there.
  if (p.trades?.length && !p.tradesSent) {
    try {
      await api.updateProviderProfile({ trades: p.trades });
      p.tradesSent = true;
    } catch (e) {
      // A trade not open here (or over the limit) cannot be fixed by retrying: he picks again in Profile.
      if (e instanceof api.ApiError && e.status && e.status < 500) p.tradesSent = true;
    }
    await write(p);
  }
  try {
    if (!p.cnicUrl) {
      p.cnicUrl = await upload(p.cnic, "id.jpg");
      await write(p);
    }
    if (p.cnicBack && !p.cnicBackUrl) {
      p.cnicBackUrl = await upload(p.cnicBack, "id-back.jpg");
      await write(p);
    }
    if (!p.selfieUrl) {
      p.selfieUrl = await upload(p.selfie, "selfie.jpg");
      await write(p);
    }
    const ocr = await readIdCard(p.cnic).catch(() => null);
    await api.updateProviderProfile({
      cnicUrl: p.cnicUrl,
      selfieUrl: p.selfieUrl,
      ...(p.cnicBackUrl ? { cnicBackUrl: p.cnicBackUrl } : {}),
      agreementAccepted: true,
      photoConsentPublic: p.photoConsent,
      ...(ocr ? { cnicOcr: ocr } : {}),
    });
    await clearPendingDocs();
    return "done";
  } catch {
    return "failed";
  }
}
