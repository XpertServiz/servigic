import QRCode from "qrcode";
import { getTranslations } from "next-intl/server";
import { LogoMark3D } from "@/components/brand/LogoMark3D";
import { Reveal } from "@/components/ui/Reveal";
import { getAppApk, APK_LINKS, type ApkApp } from "@/lib/proApk";
import { getPrelaunchConfig } from "@/lib/prelaunch";

const SITE = (process.env.NEXT_PUBLIC_APP_URL || "https://www.servigic.com").replace(/\/$/, "");

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v11M7 10.5 12 15.5 17 10.5M5 20h14" />
    </svg>
  );
}

// "Download the Servigic (Pro) app": a direct APK download (button + QR code for desktop visitors), the size and date of
// the newest build, and the three install steps. Pro on the For Pros page, Customer on the home and Services pages.
// The Google Play link shows once it is set in Admin > Settings.
export async function AppApkDownload({ app }: { app: ApkApp }) {
  const [t, apk, cfg] = await Promise.all([getTranslations(app === "pro" ? "pro.apk" : "services.apk"), getAppApk(app), getPrelaunchConfig()]);
  const href = APK_LINKS[app];
  const storeUrl = app === "pro" ? cfg.proStoreUrl : cfg.customerStoreUrl;
  const link = `${SITE}${href}`;
  const qr = await QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0b0f17", light: "#ffffff" } });
  const steps = t.raw("steps") as string[];
  const updated = apk.updatedAt ? new Date(apk.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" }) : null;

  return (
    <section id="download" className="container-x max-w-[960px] scroll-mt-24 pb-12" aria-label={t("title")}>
      <Reveal>
        <div className="sv-card relative overflow-hidden p-6 sm:p-10">
          <div className="pointer-events-none absolute -end-24 -top-24 h-72 w-72 rounded-full bg-accent/15 blur-3xl" aria-hidden />
          <div className="relative grid items-center gap-10 md:grid-cols-[1fr_auto]">
            <div>
              <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-start">
                <LogoMark3D size={84} />
                <div>
                  <h2 className="text-2xl font-extrabold md:text-3xl">{t("title")}</h2>
                  <p className="mt-1 text-text-muted">{t("sub")}</p>
                  <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs sm:justify-start">
                    <span className="rounded-full bg-white/10 px-3 py-1">Android</span>
                    {apk.sizeMb && <span className="rounded-full bg-white/10 px-3 py-1" dir="ltr">{apk.sizeMb} MB</span>}
                    {updated && <span className="rounded-full bg-white/10 px-3 py-1">{t("updated", { date: updated })}</span>}
                    <span className="rounded-full bg-secondary/20 px-3 py-1 text-secondary">{t("free")}</span>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex flex-col items-center gap-3 sm:items-start">
                {/* A plain link (not a localized one): the short URL redirects to the newest APK file. */}
                <a
                  href={href}
                  download
                  rel="noopener"
                  className="sv-shine inline-flex items-center justify-center gap-3 rounded-full bg-gradient-to-b from-[#ffc24a] to-accent px-8 py-4 text-lg font-semibold text-accent-foreground shadow-[0_6px_24px_-6px_var(--accent-glow)] transition-transform hover:-translate-y-0.5"
                >
                  <DownloadIcon />
                  <span>{t("button")}</span>
                </a>
                {storeUrl && (
                  <a href={storeUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-text-muted underline underline-offset-4 hover:text-accent">
                    {t("play")}
                  </a>
                )}
                <p className="max-w-md text-xs text-text-muted">{t("safe")}</p>
              </div>

              <ol className="mt-8 grid gap-3 sm:grid-cols-3">
                {steps.map((s, i) => (
                  <li key={s} className="flex items-start gap-3 rounded-2xl bg-white/5 p-4 text-sm text-text-muted">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent font-bold text-accent-foreground">{i + 1}</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="hidden flex-col items-center gap-3 md:flex">
              <div className="rounded-2xl bg-white p-3 shadow-[0_0_40px_rgba(255,176,32,.25)]" style={{ width: 196 }} dangerouslySetInnerHTML={{ __html: qr }} />
              <p className="max-w-[200px] text-center text-xs text-text-muted">{t("qr")}</p>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

export const ProApkDownload = () => <AppApkDownload app="pro" />;
