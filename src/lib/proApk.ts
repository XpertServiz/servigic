// The Pro app as a direct APK download (until / alongside Google Play). The file is too big for our free storage
// (about 120 MB), so it is served from the public GitHub release that the build workflow publishes ("builds-vNN").
// The newest release that holds the Pro APK is looked up once an hour; PRO_APK_URL overrides it (e.g. another host).
const REPO = "XpertServiz/servigic";
const ASSET = "servigic-pro-preview.apk";
const FALLBACK = `https://github.com/${REPO}/releases/latest/download/${ASSET}`;

export interface ProApk {
  url: string;
  sizeMb: number | null;
  updatedAt: string | null;
  release: string | null;
}

export async function getProApk(): Promise<ProApk> {
  const override = process.env.PRO_APK_URL?.trim();
  if (override) return { url: override, sizeMb: null, updatedAt: null, release: null };
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=15`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "servigic-web" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) throw new Error(String(res.status));
    const releases = (await res.json()) as { name: string | null; tag_name: string; draft: boolean; prerelease: boolean; assets: { name: string; size: number; browser_download_url: string; updated_at: string }[] }[];
    for (const r of releases) {
      if (r.draft) continue;
      const a = r.assets.find((x) => x.name === ASSET);
      if (a) return { url: a.browser_download_url, sizeMb: Math.round(a.size / 1048576), updatedAt: a.updated_at, release: r.name || r.tag_name };
    }
  } catch (e) {
    console.error("[proApk]", e);
  }
  return { url: FALLBACK, sizeMb: null, updatedAt: null, release: null };
}

/** The short link we share (WhatsApp, QR code): always the newest APK. */
export const PRO_APK_LINK = "/download/pro";
