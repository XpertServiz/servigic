"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

// The short links always redirect to the newest APK in the latest GitHub release (src/lib/proApk.ts).
const LINKS = { pro: "/download/pro", customer: "/download/customer" } as const;

/**
 * "Download the latest app" button. With autoKey set (e.g. the waitlist code), an Android phone starts the download by
 * itself once per key, right after the person joins; computers and iPhones only get the button.
 */
export function DirectApkDownload({ app, autoKey }: { app: "pro" | "customer"; autoKey?: string }) {
  const t = useTranslations("prelaunch");
  const href = LINKS[app];
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!autoKey || !/android/i.test(navigator.userAgent)) return;
    const flag = `sv_apk_${app}_${autoKey}`;
    try {
      if (localStorage.getItem(flag)) return;
      localStorage.setItem(flag, "1");
    } catch {
      /* storage blocked: still download once for this page view */
    }
    const a = document.createElement("a");
    a.href = href;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Shown after the click, not during render, so the note matches what the phone did.
    queueMicrotask(() => setStarted(true));
  }, [app, autoKey, href]);

  return (
    <div className="rounded-[14px] border border-accent/30 bg-accent/[0.07] p-4">
      {started && <p className="mb-3 text-[13.5px] text-text-muted">{t("apk_started")}</p>}
      <a
        href={href}
        download
        rel="noopener"
        data-testid={`apk-${app}`}
        className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-transform hover:-translate-y-0.5"
      >
        <span aria-hidden>⬇</span>
        {t(app === "pro" ? "apk_download_pro" : "apk_download_customer")}
      </a>
    </div>
  );
}
