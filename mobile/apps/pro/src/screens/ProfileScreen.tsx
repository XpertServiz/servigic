import { VerificationNotice } from "../components/VerificationNotice";
import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, Pressable, Linking, StyleSheet, Switch, Alert } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Location from "expo-location";
import { ensureLocationPermission } from "../lib/locationConsent";
import * as ImagePicker from "expo-image-picker";
import * as api from "../lib/api";
import { useFeatures } from "../components/AppNotices";
import { SelfieCaptureModal } from "../components/SelfieCaptureModal";
import { captureImage } from "../lib/capture";
import { WorkingHoursEditor } from "../components/WorkingHoursEditor";
import { MyDocuments } from "../components/MyDocuments";
import { defaultCenter } from "../lib/defaultCenter";
import { useAuth } from "../lib/auth";
import { Button, Field } from "../components/ui";
import { Chip } from "../components/ds";
import { RangeSlider } from "../components/RangeSlider";
import { HeaderActions } from "../components/HeaderActions";
import { Icon } from "../components/Icon";
import { colors } from "../lib/theme";
import { enumLabel } from "../lib/status";
import { LANGUAGES, useI18n } from "../lib/i18n";
import { HadeesSettingRow } from "../components/PaymentAnswer";
import { navigateRoot } from "../navigation/ref";
import { ReferralCard } from "../components/ReferralCard";
import { SupportRow } from "../components/AppNotices";
import { readIdCard, type IdOcr } from "../lib/idOcr";
import { countryWord, useMarketConfig } from "../lib/market";

const QUIET_PRESETS: { label: string; start: number | null; end: number | null }[] = [
  { label: "", start: null, end: null },
  { label: "22:00 – 07:00", start: 22 * 60, end: 7 * 60 },
  { label: "23:00 – 06:00", start: 23 * 60, end: 6 * 60 },
];
const DAILY_CAPS = [5, 10, 20, 50];

function requestAccountDeletion(phone?: string) {
  const body = `Registered phone number/email:\n${phone ?? ""}\nAccount type (Customer/Pro): Pro\n`;
  Linking.openURL(
    `mailto:xpertserviz@gmail.com?subject=${encodeURIComponent("Servigic Account Deletion Request")}&body=${encodeURIComponent(body)}`
  );
}


import { useTradeOptions } from "../lib/tradeList";

export default function ProfileScreen() {
  const { t, td, lang } = useI18n();
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const [projectsOn, setProjectsOn] = useState(false);
  useEffect(() => { api.getProProjects().then((r) => setProjectsOn(r.enabled)).catch(() => {}); }, []);
  const [displayName, setDisplayName] = useState("");
  const [trades, setTrades] = useState<string[]>([]); // approved + pending selection
  const [tradeRequests, setTradeRequests] = useState<api.TradeRequest[]>([]);
  const [radiusKm, setRadiusKm] = useState("10");
  const [coords, setCoords] = useState({ lat: 24.8607, lng: 67.0011 });
  const [cnicUrl, setCnicUrl] = useState("");
  const [selfieUrl, setSelfieUrl] = useState("");
  const [policeCertUrl, setPoliceCertUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [verificationLevel, setVerificationLevel] = useState(0);
  // Verified / Police verified badges (shown to customers on the profile and on every offer).
  const [police, setPolice] = useState<{ at: string | null; rejected: string | null }>({ at: null, rejected: null });
  const [selfieOpen, setSelfieOpen] = useState(false);
  const features = useFeatures();
  const cameraOnly = Boolean(features?.verifiedBadges);
  const [ratingAvg, setRatingAvg] = useState(0);
  const [jobsCompleted, setJobsCompleted] = useState(0);
  const [editing, setEditing] = useState(false);
  const [ocr, setOcr] = useState<IdOcr | null>(null);
  const { config } = useMarketConfig();
  // Every trade open in the pro's own city (as on the sign-up screen), straight away: the account's city is known before the
  // market lookup finishes, so the list does not wait for it (or come from a guess by the connection's location).
  const tradeOptions = useTradeOptions(config?.country, (user as { city?: string | null } | null)?.city || config?.market?.cities?.[0], trades);
  // The country's own document names and payout methods (Iqama in Saudi Arabia, CNIC in Pakistan ...).
  const words = { id: countryWord(config, "id", lang, t("docs.type.ID")), police: countryWord(config, "police", lang, t("docs.type.POLICE")), payout: countryWord(config, "payout", lang, "") };
  const [status, setStatus] = useState<api.ProviderStatus | null>(null);

  useEffect(() => {
    api
      .getProviderStatus()
      .then(setStatus)
      .catch(() => {});
  }, []);

  async function saveAlerts(patch: Parameters<typeof api.updateAlertSettings>[0]) {
    if (!status) return;
    // Optimistic: flip the control immediately, roll back if the server says no.
    const prev = status;
    setStatus({
      ...status,
      alerts: {
        paused: patch.paused ?? status.alerts.paused,
        quietStartMin: patch.quietStartMin !== undefined ? patch.quietStartMin : status.alerts.quietStartMin,
        quietEndMin: patch.quietEndMin !== undefined ? patch.quietEndMin : status.alerts.quietEndMin,
        dailyCap: patch.dailyCap ?? status.alerts.dailyCap,
        emailAlerts: patch.emailAlerts ?? status.alerts.emailAlerts,
      },
    });
    try {
      const { alerts } = await api.updateAlertSettings(patch);
      setStatus((cur) => (cur ? { ...cur, alerts } : cur));
    } catch {
      setStatus(prev);
    }
  }

  useEffect(() => {
    api
      .getProviderProfile()
      .then(({ profile, tradeRequests: requests }) => {
        if (!profile) return;
        const p = profile as Record<string, unknown>;
        setDisplayName((p.displayName as string) ?? "");
        // The selection = approved trades plus the ones still waiting for approval.
        const pending = (requests ?? []).filter((r) => r.status === "PENDING").map((r) => r.trade);
        setTrades(Array.from(new Set([...((p.trades as string[]) ?? []), ...pending])));
        setTradeRequests(requests ?? []);
        setRadiusKm(String(p.serviceRadiusKm ?? 10));
        if (p.baseLat && p.baseLng) setCoords({ lat: p.baseLat as number, lng: p.baseLng as number });
        else defaultCenter((user as { city?: string | null } | null)?.city).then(setCoords);
        setCnicUrl((p.cnicUrl as string) ?? "");
        setSelfieUrl((p.selfieUrl as string) ?? "");
        setPoliceCertUrl((p.policeCertUrl as string) ?? "");
        setVerificationLevel((p.verificationLevel as number) ?? 0);
        setPolice({ at: (p.policeVerifiedAt as string | null) ?? null, rejected: (p.policeRejectedReason as string | null) ?? null });
        setRatingAvg((p.ratingAvg as number) ?? 0);
        setJobsCompleted((p.jobsCompleted as number) ?? 0);
      })
      .catch(() => {});
  }, []);

  const maxTrades = status?.limits.maxTrades ?? 3;
  const radiusMin = status?.limits.radiusMinKm ?? 2;
  const radiusMax = status?.limits.radiusMaxKm ?? 15;
  const radiusValue = Math.min(radiusMax, Math.max(radiusMin, Number(radiusKm) || status?.limits.radiusDefaultKm || 10));
  const requestOf = (trade: string) => tradeRequests.find((r) => r.trade === trade);

  function toggleTrade(trade: string) {
    setTrades((cur) => (cur.includes(trade) ? cur.filter((x) => x !== trade) : cur.length >= maxTrades ? cur : [...cur, trade]));
  }

  async function uploadCertificate(trade: string) {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    try {
      const url = await api.uploadFile(asset.uri, asset.fileName ?? "certificate.jpg", asset.mimeType ?? "image/jpeg");
      await api.uploadTradeCertificate(trade, url);
      setTradeRequests((cur) => cur.map((r) => (r.trade === trade ? { ...r, certificateUploaded: true } : r)));
    } catch (e) {
      Alert.alert(t("common.error"), e instanceof Error ? e.message : t("common.tryAgain"));
    }
  }

  async function useMyLocation() {
    if (!(await ensureLocationPermission())) return;
    const pos = await Location.getCurrentPositionAsync({});
    setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
  }

  async function pickDoc(setUrl: (url: string) => void, isCnic = false) {
    const asset = await captureImage(isCnic && cameraOnly);
    if (asset === "denied") return Alert.alert(t("common.error"), t("signup.cameraNeeded"));
    if (!asset) return;
    const [url, read] = await Promise.all([
      api.uploadFile(asset.uri, asset.fileName ?? "doc.jpg", asset.mimeType ?? "image/jpeg"),
      isCnic ? readIdCard(asset.uri) : Promise.resolve(null),
    ]);
    if (isCnic) setOcr(read);
    setUrl(url);
  }

  async function save() {
    setSaving(true);
    try {
      const res = await api.updateProviderProfile({
        displayName,
        trades,
        serviceRadiusKm: radiusValue,
        baseLat: coords.lat,
        baseLng: coords.lng,
        cnicUrl: cnicUrl || undefined,
        selfieUrl: selfieUrl || undefined,
        policeCertUrl: policeCertUrl || undefined,
        agreementAccepted: true,
        ...(ocr ? { cnicOcr: ocr } : {}),
      });
      if (res.tradeRequests) setTradeRequests(res.tradeRequests);
      if (res.profile.serviceRadiusKm != null) setRadiusKm(String(res.profile.serviceRadiusKm));
      setEditing(false);
    } catch (e) {
      Alert.alert(t("common.error"), e instanceof Error ? e.message : t("common.tryAgain"));
    } finally {
      setSaving(false);
    }
  }

  const docsDone = [cnicUrl, selfieUrl, policeCertUrl].filter(Boolean).length;
  const currentLanguage = LANGUAGES.find((l) => l.code === lang);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: 40 + insets.bottom }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.titleRow}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14, flex: 1 }}>
          <View style={styles.avatar}>
            <Text style={{ fontSize: 23, fontWeight: "800", color: colors.text }}>{(user?.name ?? "?").charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 19, fontWeight: "800", color: colors.text }}>{user?.name}</Text>
            <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 3 }}>
              {user?.phone} · {t("common.level", { n: verificationLevel })}
            </Text>
          </View>
        </View>
        <HeaderActions />
      </View>

      <View style={styles.chipRow}>
        {cnicUrl ? <DocChip label={t("account.cnic", words)} /> : null}
        {selfieUrl ? <DocChip label={t("account.selfie")} /> : null}
        {policeCertUrl ? <DocChip label={t("account.police", words)} /> : null}
        {features?.verifiedBadges && verificationLevel >= 1 ? <DocChip label={`✔ ${t("badge.verified")}`} /> : null}
        {features?.verifiedBadges && police.at ? <DocChip label={`🛡 ${t("badge.police")}`} /> : null}
        {status?.foundingPro ? <DocChip label={t("pro.foundingPro")} /> : null}
      </View>
      {status?.foundingPro && status.commissionFreeJobsLeft > 0 && (
        <Text style={{ color: colors.accent, fontSize: 12, fontWeight: "700", marginTop: 8 }}>
          {t("pro.freeJobsLeft", { n: status.commissionFreeJobsLeft })}
        </Text>
      )}

      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={[styles.statValue, { color: colors.accent }]}>{ratingAvg.toFixed(1)}★</Text>
          <Text style={styles.statLabel}>{t("account.rating")}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{jobsCompleted}</Text>
          <Text style={styles.statLabel}>{t("account.jobsDone")}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{radiusKm}km</Text>
          <Text style={styles.statLabel}>{t("account.radius")}</Text>
        </View>
      </View>

      <Text style={styles.sectionLabel}>{t("account.trades")}</Text>
      <View style={styles.wrapRow}>
        {trades.length === 0 && <Text style={{ color: colors.textMuted, fontSize: 12 }}>{t("account.noTrades")}</Text>}
        {trades.map((trade) => {
          const req = requestOf(trade);
          const pending = req?.status === "PENDING";
          return (
            <View key={trade} style={[styles.tradeChip, pending && { borderStyle: "dashed", opacity: 0.85 }]}>
              <Text style={{ color: colors.accent, fontWeight: "700", fontSize: 11 }}>
                {enumLabel(td, "trade", trade)}
                {pending ? ` · ${t("trades.pending")}` : ""}
              </Text>
            </View>
          );
        })}
        {tradeRequests
          .filter((r) => r.status === "REJECTED")
          .map((r) => (
            <View key={r.trade} style={[styles.tradeChip, { borderColor: "rgba(226,87,76,0.4)", backgroundColor: "rgba(226,87,76,0.08)" }]}>
              <Text style={{ color: colors.dangerSoft, fontWeight: "700", fontSize: 11 }}>
                {enumLabel(td, "trade", r.trade)} · {t("trades.rejected")}
              </Text>
            </View>
          ))}
      </View>
      {tradeRequests
        .filter((r) => r.status === "PENDING" && r.certificateRequested)
        .map((r) => (
          <View key={`cert-${r.trade}`} style={styles.certCard}>
            <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>
              {enumLabel(td, "trade", r.trade)}: {r.certificateUploaded ? t("trades.certUploaded") : t("trades.certNeeded")}
            </Text>
            {!!r.adminNote && <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>{r.adminNote}</Text>}
            {!r.certificateUploaded && (
              <Pressable onPress={() => uploadCertificate(r.trade)} style={{ marginTop: 8 }}>
                <Text style={{ color: colors.accent, fontWeight: "800", fontSize: 13 }}>📷 {t("trades.uploadCert")}</Text>
              </Pressable>
            )}
          </View>
        ))}

      {verificationLevel < 1 && (
        <View style={{ marginBottom: 12 }}>
          <VerificationNotice />
        </View>
      )}
      {features?.verifiedBadges && policeCertUrl ? (
        <Text style={{ color: police.at ? colors.success : police.rejected ? colors.dangerSoft : colors.textMuted, fontSize: 12.5, marginBottom: 10 }}>
          {police.at ? t("kyc.policeStatus.ok") : police.rejected ? t("kyc.policeStatus.rejected", { reason: police.rejected }) : t("kyc.policeStatus.pending")}
        </Text>
      ) : null}
      <View style={styles.verifyHeader}>
        <Text style={styles.sectionLabelInline}>{t("account.verifiedLevel", { n: verificationLevel })}</Text>
        <Text style={{ fontSize: 11, color: colors.textMuted }}>{t("account.docsProgress", { done: docsDone, total: 3 })}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${(docsDone / 3) * 100}%` }]} />
      </View>
      {!policeCertUrl && <Text style={styles.verifyHint}>{t("account.policeHint", words)}</Text>}

      <ReferralCard />

      {status && (
        <View style={styles.editCard}>
          <Text style={styles.sectionLabel}>{t("alerts.title")}</Text>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowText}>{t("alerts.pause")}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>{t("alerts.pauseHint")}</Text>
            </View>
            <Switch
              value={status.alerts.paused}
              onValueChange={(v) => saveAlerts({ paused: v })}
              trackColor={{ true: colors.accent, false: colors.border }}
            />
          </View>

          <View style={[styles.switchRow, { marginTop: 14 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowText}>{t("alerts.email")}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>{t("alerts.emailHint")}</Text>
            </View>
            <Switch
              value={status.alerts.emailAlerts}
              onValueChange={(v) => saveAlerts({ emailAlerts: v })}
              trackColor={{ true: colors.accent, false: colors.border }}
            />
          </View>

          <Text style={[styles.fieldLabel, { marginTop: 14 }]}>{t("alerts.quiet")}</Text>
          <View style={styles.wrapRow}>
            {QUIET_PRESETS.map((q) => (
              <Chip
                key={q.label || "off"}
                label={q.label || t("alerts.quietOff")}
                active={status.alerts.quietStartMin === q.start && status.alerts.quietEndMin === q.end}
                onPress={() => saveAlerts({ quietStartMin: q.start, quietEndMin: q.end })}
              />
            ))}
          </View>

          <Text style={[styles.fieldLabel, { marginTop: 14 }]}>{t("alerts.dailyCap")}</Text>
          <View style={styles.wrapRow}>
            {DAILY_CAPS.map((n) => (
              <Chip key={n} label={String(n)} active={status.alerts.dailyCap === n} onPress={() => saveAlerts({ dailyCap: n })} />
            ))}
          </View>
          <WorkingHoursEditor />
          <MyDocuments />

          <Pressable onPress={() => navigateRoot("NeverMiss")} style={[styles.row, { marginTop: 16 }]}>
            <Text style={styles.rowText}>🔔 {t("neverMiss.title")}</Text>
            <Icon name="chevron-right" size={14} color={colors.textFaint} />
          </Pressable>
        </View>
      )}

      <SupportRow rowStyle={styles.row} textStyle={styles.rowText} />

      {projectsOn && (
        <Pressable onPress={() => navigateRoot("Projects")} style={styles.row}>
          <Text style={styles.rowText}>{t("proj.pro.entry")}</Text>
          <Icon name="chevron-right" size={14} color={colors.textFaint} />
        </Pressable>
      )}
      <Pressable onPress={() => navigateRoot("Language")} style={styles.row}>
        <Icon name="globe" size={18} />
        <Text style={styles.rowText}>{t("lang.title")}</Text>
        <Text style={styles.rowValue}>{currentLanguage?.native}</Text>
        <Icon name="chevron-right" size={14} color={colors.textFaint} />
      </Pressable>

      <HadeesSettingRow rowStyle={styles.row} />

      <Pressable onPress={() => setEditing((v) => !v)} style={styles.row}>
        <Icon name="account" size={18} />
        <Text style={styles.rowText}>{t("account.editProfile")}</Text>
        <Icon name="chevron-right" size={14} color={colors.textFaint} />
      </Pressable>

      {editing && (
        <View style={styles.editCard}>
          <Field label={t("account.displayName")} value={displayName} onChangeText={setDisplayName} />

          <Text style={styles.fieldLabel}>{t("account.trades")}</Text>
          <View style={[styles.wrapRow, { marginBottom: 16 }]}>
            {tradeOptions.map((trade) => {
              // At the cap, unselected trades are locked until one is removed.
              const full = !trades.includes(trade) && trades.length >= maxTrades;
              const pending = requestOf(trade)?.status === "PENDING";
              const base = enumLabel(td, "trade", trade);
              return (
                <Chip
                  key={trade}
                  label={pending ? `${base} · ${t("trades.pending")}` : base}
                  active={trades.includes(trade)}
                  onPress={() => (full ? undefined : toggleTrade(trade))}
                />
              );
            })}
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: -8, marginBottom: 14 }}>
            {t("trades.limit", { n: maxTrades })} {trades.length >= maxTrades ? t("trades.full") : ""}
          </Text>

          <Text style={styles.fieldLabel}>{t("profile.radiusSlider", { n: radiusValue })}</Text>
          <RangeSlider min={radiusMin} max={radiusMax} value={radiusValue} onChange={(v) => setRadiusKm(String(v))} />
          <Text style={{ color: colors.textMuted, fontSize: 11, marginBottom: 14 }}>{t("profile.radiusHint")}</Text>

          <Pressable onPress={useMyLocation} style={{ marginBottom: 16 }}>
            <Text style={{ color: colors.accent, fontWeight: "700" }}>📍 {t("account.useLocation")}</Text>
          </Pressable>

          <View style={{ gap: 12, marginBottom: 16 }}>
            <Pressable onPress={() => pickDoc(setCnicUrl, true)}>
              <Text style={{ color: cnicUrl ? colors.secondary : colors.accent, fontWeight: "700" }}>{cnicUrl ? t("account.cnicDone", words) : t("account.uploadCnic", words)}</Text>
            </Pressable>
            <SelfieCaptureModal
              visible={selfieOpen}
              onClose={() => setSelfieOpen(false)}
              onPicked={(uri) => api.uploadFile(uri, "selfie.jpg", "image/jpeg").then(setSelfieUrl).catch((e) => Alert.alert(t("common.error"), e instanceof Error ? e.message : t("common.tryAgain")))}
            />
            <Pressable onPress={() => (cameraOnly ? setSelfieOpen(true) : pickDoc(setSelfieUrl))}>
              <Text style={{ color: selfieUrl ? colors.secondary : colors.accent, fontWeight: "700" }}>{selfieUrl ? t("account.selfieDone") : t("account.uploadSelfie")}</Text>
            </Pressable>
            <Pressable onPress={() => pickDoc(setPoliceCertUrl)}>
              <Text style={{ color: policeCertUrl ? colors.secondary : colors.accent, fontWeight: "700" }}>
                {policeCertUrl ? t("account.policeDone", words) : t("account.uploadPolice", words)}
              </Text>
            </Pressable>
          </View>

          <Button title={t("account.save")} onPress={save} loading={saving} />
        </View>
      )}

      <Text style={[styles.sectionLabel, { marginTop: 26 }]}>{t("account.legal")}</Text>
      <Pressable onPress={() => Linking.openURL("https://www.servigic.com/privacy-policy.html")}>
        <Text style={styles.legalLink}>{t("account.privacy")}</Text>
      </Pressable>
      <Pressable onPress={() => Linking.openURL("https://www.servigic.com/delete-account.html")}>
        <Text style={styles.legalLink}>{t("account.deleteHow")}</Text>
      </Pressable>

      <View style={{ marginTop: 16, gap: 12 }}>
        <Button title={t("account.logOut")} variant="danger" onPress={signOut} />
        <Button title={t("account.deleteAccount")} variant="ghost" onPress={() => requestAccountDeletion(user?.phone)} />
      </View>
    </ScrollView>
  );
}

function DocChip({ label }: { label: string }) {
  return (
    <View style={styles.docChip}>
      <Icon name="check" size={11} color={colors.accent} strokeWidth={3} />
      <Text style={{ color: colors.accent, fontSize: 11, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  avatar: { width: 62, height: 62, borderRadius: 31, backgroundColor: "rgba(245,166,35,0.16)", borderWidth: 1, borderColor: colors.accentBorder, alignItems: "center", justifyContent: "center" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14, marginBottom: 2 },
  docChip: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(245,166,35,0.12)", borderWidth: 1, borderColor: "rgba(245,166,35,0.3)", borderRadius: 999, paddingVertical: 6, paddingHorizontal: 11 },
  statsRow: { flexDirection: "row", gap: 10, marginVertical: 18 },
  stat: { flex: 1, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: "rgba(255,255,255,0.05)", borderRadius: 14, padding: 13, alignItems: "center" },
  statValue: { fontSize: 17, fontWeight: "800", color: colors.text },
  statLabel: { fontSize: 10, color: colors.textMuted, marginTop: 3 },
  sectionLabel: { fontSize: 13, fontWeight: "700", color: "#D9D2C4", marginBottom: 10 },
  sectionLabelInline: { fontSize: 13, fontWeight: "700", color: "#D9D2C4" },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tradeChip: { backgroundColor: "rgba(245,166,35,0.12)", borderWidth: 1, borderColor: "rgba(245,166,35,0.25)", borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  verifyHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 22, marginBottom: 8 },
  track: { height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.06)", overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
  verifyHint: { fontSize: 11, color: "#8A8378", marginTop: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 15,
    marginTop: 12,
  },
  rowText: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "600" },
  rowValue: { color: colors.textMuted, fontSize: 13 },
  editCard: { marginTop: 12, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.borderSoft, borderRadius: 16, padding: 16 },
  fieldLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "600", marginBottom: 8 },
  certCard: { marginTop: 10, backgroundColor: colors.accentTint, borderWidth: 1, borderColor: colors.accentBorder, borderRadius: 12, padding: 12 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  legalLink: { color: colors.text, fontSize: 14, paddingVertical: 8 },
});
