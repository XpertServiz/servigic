// The Pro and Customer apps as direct APK downloads (until / alongside Google Play). The files are too big for our free
// storage (about 100-120 MB), so they are served from the public GitHub release that the build workflow publishes
// ("builds-vNN"). The newest release that holds each APK is looked up every 10 minutes; PRO_APK_URL / CUSTOMER_APK_URL
// override it (e.g. another host).
const REPO = "XpertServiz/servigic";

export type ApkApp = "pro" | "customer";

const ASSETS: Record<ApkApp, string> = { pro: "servigic-pro-preview.apk", customer: "servigic-customer-preview.apk" };

export interface AppApk {
  url: string;
  sizeMb: number | null;
  updatedAt: string | null;
  release: string | null;
}
export type ProApk = AppApk;

/** The short links we share (WhatsApp, QR code): always the newest APK. */
export const APK_LINKS: Record<ApkApp, string> = { pro: "/download/pro", customer: "/download/customer" };
export const PRO_APK_LINK = APK_LINKS.pro;

export async function getAppApk(app: ApkApp): Promise<AppApk> {
  const asset = ASSETS[app];
  const override = (app === "pro" ? process.env.PRO_APK_URL : process.env.CUSTOMER_APK_URL)?.trim();
  if (override) return { url: override, sizeMb: null, updatedAt: null, release: null };
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=15`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "servigic-web" },
      next: { revalidate: 600 },
    });
    if (!res.ok) throw new Error(String(res.status));
    const releases = (await res.json()) as { name: string | null; tag_name: string; draft: boolean; prerelease: boolean; assets: { name: string; size: number; browser_download_url: string; updated_at: string }[] }[];
    for (const r of releases) {
      if (r.draft) continue;
      const a = r.assets.find((x) => x.name === asset);
      if (a) return { url: a.browser_download_url, sizeMb: Math.round(a.size / 1048576), updatedAt: a.updated_at, release: r.name || r.tag_name };
    }
  } catch (e) {
    console.error("[appApk]", e);
  }
  return { url: `https://github.com/${REPO}/releases/latest/download/${asset}`, sizeMb: null, updatedAt: null, release: null };
}

export const getProApk = () => getAppApk("pro");
