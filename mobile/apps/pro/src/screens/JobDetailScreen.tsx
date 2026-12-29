import React, { useCallback, useEffect, useState } from "react";
import { View, Text, ScrollView, Pressable, StyleSheet, Alert, Image, Linking } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { JobsStackParamList } from "../navigation/RootNavigator";
import * as api from "../lib/api";
import { VoicePlayer } from "../components/VoicePlayer";
import { VoiceRecorder, type VoiceValue } from "../components/VoiceRecorder";
import { useFeatures } from "../components/AppNotices";
import { JobWhenTag } from "../components/JobTags";
import { FairPriceLine } from "../components/FairPriceLine";
import { Button, Card, Field } from "../components/ui";
import { PriceText, Chip, haptic } from "../components/ds";
import { sound } from "../lib/sound";
import { colors } from "../lib/theme";
import { enumLabel } from "../lib/status";
import { intlLocale, useI18n } from "../lib/i18n";
import { windowText } from "../lib/scheduleSlots";

type Props = NativeStackScreenProps<JobsStackParamList, "JobDetail">;

const ETA_MINUTES = [30, 60, 120];
const EMERGENCY_ETA_MINUTES = [15, 30, 45, 60];
// A pro who is finishing another job: longer arrival choices (the customer sees he is finishing one first).
const BUSY_ETA_MINUTES = [30, 60, 120, 180];

type VisitRules = { min: number; max: number; typical: number | null; distanceKm: number | null };

/** The hint under the visit charge: against the usual charge here when known, else against the allowed maximum. */
function visitHint(v: number, r: VisitRules): "free" | "great" | "fair" | "high" {
  if (v <= 0) return "free";
  if (r.typical != null && r.typical > 0) return v <= r.typical ? "great" : v <= r.typical * 1.3 ? "fair" : "high";
  return v <= r.max * 0.4 ? "great" : v <= r.max * 0.7 ? "fair" : "high";
}

// Step of the price buttons: about 5% of the customer's offer (or the suggested price), in a round number.
function stepFor(base: number) {
  const raw = base * 0.05;
  return raw < 10 ? 5 : raw < 100 ? Math.round(raw / 5) * 5 : Math.round(raw / 50) * 50;
}

export default function JobDetailScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { t, td, lang } = useI18n();
  const { jobId } = route.params;
  const [job, setJob] = useState<Record<string, unknown> | null>(null);
  const [myBid, setMyBid] = useState<Record<string, unknown> | null>(null);
  const [verificationLevel, setVerificationLevel] = useState(0);
  const [price, setPrice] = useState(1500);
  const [eta, setEta] = useState("");
  const [message, setMessage] = useState("");
  const [partsNote, setPartsNote] = useState("");
  // Visit charge: charged only if the customer refuses a higher price at the home (0 = free visit).
  const [visitCharge, setVisitCharge] = useState(0);
  // Urgent job: the pro may say the price includes an urgent charge (shown to the customer; nothing is added automatically).
  const [urgentCharge, setUrgentCharge] = useState(false);
  // "Price after visit": no price in the bid; the pro names it at the home and the customer accepts it before work starts.
  const [priceAfterVisit, setPriceAfterVisit] = useState(false);
  // Optional voice note to the customer with the bid (max 60 s).
  const [voice, setVoice] = useState<VoiceValue>(null);
  const features = useFeatures();
  const [busy, setBusy] = useState(false);
  const [winHint, setWinHint] = useState<{ winProbability: number; isHeuristic: boolean } | null>(null);
  const [online, setOnlineState] = useState(true);
  const [goingOnline, setGoingOnline] = useState(false);
  const [finishingJob, setFinishingJob] = useState(false);

  const load = useCallback(() => {
    // Opened from an alert while offline? Offer a one-tap "Go online and bid".
    api
      .getMe()
      .then(({ user }) => setOnlineState((user.providerProfile as { isOnline?: boolean } | null)?.isOnline !== false))
      .catch(() => {});
    api.getProviderJobDetail(jobId).then((data) => {
      // Once the customer accepts this bid, there's nothing left to do on
      // the job screen — the booking (contact, map, chat, status buttons)
      // is the real destination, so jump straight there instead of
      // stranding the pro on a dead "Bid status: ACCEPTED" card.
      if (data.bookingId) {
        navigation.replace("BookingDetail", { bookingId: data.bookingId });
        return;
      }
      setJob(data.job);
      setFinishingJob(Boolean((data as { afterCurrentJob?: boolean }).afterCurrentJob));
      setMyBid(data.myBid);
      setVerificationLevel(data.verificationLevel);
      if (!data.myBid) {
        // Start from what the customer offers (inDrive style), else from the usual price for this service.
        const offered = Number(data.job.budgetPKR) || 0;
        const guided = (data.job.guide as { suggested?: number } | null)?.suggested ?? 0;
        if (offered > 0 || guided > 0) setPrice(offered > 0 ? offered : guided);
        // Start from the usual visit charge here, else 40% of the allowed maximum, in a round number.
        const vr = data.job.visit as VisitRules | undefined;
        if (vr && vr.max > 0) setVisitCharge(Math.min(vr.max, Math.max(vr.min, vr.typical ?? Math.round((vr.max * 0.4) / 50) * 50)));
      }
      if (data.myBid) {
        setPrice((data.myBid as { pricePKR: number }).pricePKR);
        setEta(String((data.myBid as { etaMinutes: number }).etaMinutes));
        setPartsNote((data.myBid as { estimatedPartsNote?: string | null }).estimatedPartsNote ?? "");
        setVisitCharge((data.myBid as { visitChargePKR?: number }).visitChargePKR ?? 0);
        setUrgentCharge(Boolean((data.myBid as { urgentChargeIncluded?: boolean }).urgentChargeIncluded));
        const pav = (data.myBid as { priceAfterVisit?: boolean | null }).priceAfterVisit === true;
        setPriceAfterVisit(pav);
        if (pav) {
          // A price-after-visit bid is stored with price 0: start the stepper from the offer / usual price if he switches back.
          const offered = Number(data.job.budgetPKR) || 0;
          const guided = (data.job.guide as { suggested?: number } | null)?.suggested ?? 0;
          setPrice(offered > 0 ? offered : guided > 0 ? guided : 1500);
        }
      }
    });
  }, [jobId, navigation]);

  useFocusEffect(load);

  useEffect(() => {
    if (priceAfterVisit || !price || !eta || price <= 0 || Number(eta) <= 0) {
      setWinHint(null);
      return;
    }
    const timeout = setTimeout(() => {
      api
        .getBidWinProbability(jobId, price, Number(eta))
        .then(setWinHint)
        .catch(() => setWinHint(null));
    }, 500);
    return () => clearTimeout(timeout);
  }, [jobId, price, eta, priceAfterVisit]);

  const visitRules = (job?.visit as VisitRules | undefined) ?? null;

  const isUrgent = Boolean(job && ((job as { bookingType?: string }).bookingType === "urgent" || job.urgency === "EMERGENCY"));
  async function submitBid() {
    const isFirstSubmit = !myBid;
    setBusy(true);
    try {
      await api.submitBid({
        jobId,
        ...(priceAfterVisit ? { priceAfterVisit: true } : { pricePKR: price }),
        etaMinutes: Number(eta),
        ...(voice ? { voiceNoteUrl: voice.url, voiceNoteSeconds: voice.seconds } : {}),
        message: message || undefined,
        estimatedPartsNote: partsNote || undefined,
        ...(visitRules && visitRules.max > 0 ? { visitChargePKR: visitCharge } : {}),
        ...(isUrgent ? { urgentChargeIncluded: urgentCharge } : {}),
      });
      haptic.success();
      sound.bidSent();
      if (isFirstSubmit) {
        // A brand-new bid has nothing left to do on this screen until the
        // customer responds — sitting here with no next step reads as
        // "stuck." Head back to the Jobs list where it'll show under
        // Available with the "Bid sent" pill.
        Alert.alert(t("bid.sentTitle"), t("bid.sentBody"));
        navigation.goBack();
        return;
      }
      load();
    } catch (e) {
      if (e instanceof api.ApiError && e.code === "PHOTO_REQUIRED") Alert.alert(t("profile.photoRequiredTitle"), t("profile.photoRequiredBody"));
      else if (e instanceof api.ApiError && e.code === "DOCS_EXPIRED") Alert.alert(t("docs.blockedTitle"), t("docs.blockedBody"));
      else Alert.alert(t("common.error"), e instanceof Error ? e.message : t("bid.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function goOnline() {
    setGoingOnline(true);
    try {
      const res = await api.setOnline(true);
      setOnlineState(res.isOnline);
      haptic.success();
    } catch (e) {
      Alert.alert(t("common.error"), e instanceof Error ? e.message : t("bid.failed"));
    } finally {
      setGoingOnline(false);
    }
  }

  async function respondToCounter(action: "accept" | "decline") {
    if (!myBid) return;
    setBusy(true);
    try {
      await api.respondToCounter((myBid as { id: string }).id, action);
      load();
    } finally {
      setBusy(false);
    }
  }

  if (!job) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  const bidStatus = myBid ? (myBid as { status: string }).status : null;

  // The customer names his price: the pro can accept it as it is, or answer with his own, lower or higher.
  const offer = Number(job.budgetPKR) > 0 ? Number(job.budgetPKR) : 0;
  const step = stepFor(offer || (job.guide as { suggested?: number } | null)?.suggested || 1500);
  const cur = (job.currency as string | undefined) ?? "";
  const diffPct = offer > 0 && price > 0 ? Math.round(((price - offer) / offer) * 100) : 0;
  const visitStep = visitRules && visitRules.max >= 1000 ? 100 : 50;
  const hint = visitRules && visitRules.max > 0 ? visitHint(visitCharge, visitRules) : null;
  const extras = job as { bookingType?: string | null; preferredDate?: string | null; preferredSlot?: string | null; voiceNote?: api.VoiceNote; fairPrice?: api.FairRange | null };
  const hintColor = hint === "high" ? colors.dangerSoft : hint === "fair" ? colors.accent : colors.success;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 18, paddingBottom: 40 + insets.bottom }}>
      <Text style={{ color: colors.text, fontSize: 22, fontWeight: "800" }}>{job.title as string}</Text>
      {!!job.description && <Text style={{ color: colors.textSecondary, marginTop: 8, lineHeight: 20 }}>{job.description as string}</Text>}
      {extras.voiceNote && (
        <View style={{ marginTop: 10 }}>
          <VoicePlayer url={extras.voiceNote.url} seconds={extras.voiceNote.seconds} />
          {/* Phone numbers / addresses are not allowed in voice notes: one report hides it from every pro and tells the customer. */}
          <Pressable
            onPress={() =>
              Alert.alert(t("voice.report"), t("voice.reportConfirm"), [
                { text: t("common.cancel"), style: "cancel" },
                {
                  text: t("voice.reportYes"),
                  style: "destructive",
                  onPress: () =>
                    api
                      .reportVoiceNote(jobId)
                      .then(() => {
                        setJob((j) => (j ? { ...j, voiceNote: null } : j));
                        Alert.alert(t("voice.reported"));
                      })
                      .catch((e) => Alert.alert(e instanceof Error ? e.message : String(e))),
                },
              ])
            }
            style={{ marginTop: 6, alignSelf: "flex-start", paddingVertical: 4 }}
            accessibilityRole="button"
          >
            <Text style={{ color: colors.dangerSoft, fontSize: 12, fontWeight: "700" }}>{t("voice.report")}</Text>
          </Pressable>
        </View>
      )}
      {(extras.bookingType === "urgent" || extras.preferredSlot) && (
        <View style={{ marginTop: 10 }}>
          <JobWhenTag bookingType={extras.bookingType} preferredDate={extras.preferredDate} preferredSlot={extras.preferredSlot} />
        </View>
      )}
      <Text style={{ color: colors.textMuted, marginTop: 10, fontSize: 13 }}>
        {job.customerFirstName as string} · {job.distanceBand as string} · {job.areaLabel as string}
      </Text>
      {(Array.isArray(job.photos) && job.photos.length > 0) || typeof job.videoUrl === "string" ? (
        <View style={{ flexDirection: "row", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
          {(job.photos as string[] | undefined)?.map((u) => (
            <Pressable key={u} onPress={() => Linking.openURL(u)}>
              <Image source={{ uri: u }} style={{ width: 84, height: 84, borderRadius: 12 }} />
            </Pressable>
          ))}
          {typeof job.videoUrl === "string" && (
            <Pressable onPress={() => Linking.openURL(job.videoUrl as string)} style={{ width: 84, height: 84, borderRadius: 12, borderWidth: 1, borderColor: colors.accentBorder, alignItems: "center", justifyContent: "center", backgroundColor: colors.accentTint }}>
              <Text style={{ fontSize: 24 }}>▶</Text>
              <Text style={{ color: colors.accent, fontSize: 11, fontWeight: "700" }}>{t("post.watchVideo")}</Text>
            </Pressable>
          )}
        </View>
      ) : null}
      {job.urgency === "EMERGENCY" && (
        <View style={{ marginTop: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.dangerTint }}>
          <Text style={{ color: colors.danger, fontWeight: "800" }}>{"🚨 " + t("emergency.proTitle")}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 4 }}>{t("emergency.proBody")}</Text>
        </View>
      )}
      {job.urgency === "SCHEDULED" && typeof job.scheduledAt === "string" && (
        <View style={{ marginTop: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.accentBorder, backgroundColor: colors.accentTint }}>
          <Text style={{ color: colors.accent, fontWeight: "800" }}>{"🗓 " + t("schedule.scheduledFor", { when: windowText(job.scheduledAt, job.scheduledWindowMins as number | null, intlLocale(lang)) })}</Text>
        </View>
      )}

      {!online && verificationLevel >= 1 && (
        <Card style={{ marginTop: 20, borderColor: colors.accentBorder }}>
          <Text style={{ color: colors.accent, fontWeight: "700", marginBottom: 10 }}>{t("alerts.goOnlineBid")}</Text>
          <Button title={t("alerts.goOnlineButton")} onPress={goOnline} loading={goingOnline} />
        </Card>
      )}

      {verificationLevel < 1 ? (
        <Card style={{ marginTop: 20, borderColor: colors.accentBorder }}>
          <Text style={{ color: colors.accent, fontWeight: "700" }}>{t("bid.verifyFirst")}</Text>
        </Card>
      ) : bidStatus === "COUNTERED" ? (
        <Card style={{ marginTop: 20 }}>
          <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 8 }}>{t("bid.counteredWith")}</Text>
          <PriceText pkr={(myBid as { counterPricePKR: number }).counterPricePKR ?? 0} size="lg" color={colors.accent} />
          <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
            <View style={{ flex: 1 }}>
              <Button title={t("common.accept")} onPress={() => respondToCounter("accept")} loading={busy} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={t("common.decline")} variant="ghost" onPress={() => respondToCounter("decline")} loading={busy} />
            </View>
          </View>
        </Card>
      ) : bidStatus && bidStatus !== "PENDING" ? (
        <Card style={{ marginTop: 20 }}>
          <Text style={{ color: colors.textMuted }}>
            {t("bid.status")} <Text style={{ color: colors.text, fontWeight: "700" }}>{enumLabel(td, "bid", bidStatus)}</Text>
          </Text>
        </Card>
      ) : (
        <Card style={{ marginTop: 20 }}>
          {offer > 0 && (
            <View style={styles.offerBox}>
              <Text style={{ color: colors.accent, fontSize: 12, fontWeight: "800", textTransform: "uppercase" }}>{t("offer.customerOffer")}</Text>
              <View style={{ marginVertical: 6 }}>
                <PriceText pkr={offer} size="lg" color={colors.accent} />
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Chip label={t("offer.accept", { price: `${cur} ${offer.toLocaleString()}` })} active={price === offer} onPress={() => setPrice(offer)} />
                <Chip label={`${t("offer.lower")} (${Math.max(step, offer - step).toLocaleString()})`} onPress={() => setPrice(Math.max(step, offer - step))} />
                <Chip label={`${t("offer.higher")} (${(offer + step).toLocaleString()})`} onPress={() => setPrice(offer + step)} />
              </View>
              <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 8 }}>{t("offer.acceptNote")}</Text>
            </View>
          )}
          <Text style={{ color: colors.text, fontWeight: "700", marginBottom: 14 }}>{myBid ? t("bid.edit") : t("bid.submit")}</Text>

          <FairPriceLine range={extras.fairPrice} />
          {/* Fixed price now, or "price after visit" (named at the home, accepted by the customer before the work starts). */}
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
            <Chip label={t("pav.fixed")} active={!priceAfterVisit} onPress={() => setPriceAfterVisit(false)} />
            <Chip label={`🏠 ${t("pav.badge")}`} active={priceAfterVisit} onPress={() => setPriceAfterVisit(true)} />
          </View>
          {priceAfterVisit ? (
            <View style={styles.offerBox}>
              <Text style={{ color: colors.accent, fontWeight: "800" }}>🏠 {t("pav.badge")}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 6, lineHeight: 18 }}>{t("pav.toggleSub")}</Text>
              {visitRules && visitRules.max > 0 && visitCharge > 0 && (
                <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 6, lineHeight: 17 }}>{t("pav.visitIncludedPro", { amount: `${cur} ${visitCharge.toLocaleString()}` })}</Text>
              )}
            </View>
          ) : (
          <>
          <Text style={styles.label}>{t("bid.price")}</Text>
          <View style={styles.stepperRow}>
            <Pressable onPress={() => setPrice((p) => Math.max(step, p - step))} style={styles.stepperBtn}>
              <Text style={styles.stepperBtnText}>−</Text>
            </Pressable>
            <View style={{ flex: 1, alignItems: "center" }}>
              <PriceText pkr={price} size="lg" />
            </View>
            <Pressable onPress={() => setPrice((p) => p + step)} style={styles.stepperBtn}>
              <Text style={styles.stepperBtnText}>+</Text>
            </Pressable>
          </View>

          {offer > 0 && price > 0 && (
            <Text style={{ marginTop: 8, fontSize: 12, fontWeight: "600", color: diffPct > 20 ? colors.dangerSoft : diffPct > 0 ? colors.accent : colors.success }}>
              {diffPct === 0 ? t("offer.same") : diffPct < 0 ? t("offer.below", { pct: Math.abs(diffPct) }) : t("offer.above", { pct: diffPct })}
            </Text>
          )}
          </>
          )}

          <Text style={[styles.label, { marginTop: 18 }]}>{finishingJob ? t("bid.etaAfterJob") : t("bid.eta")}</Text>
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 4 }}>
            {(job.urgency === "EMERGENCY" ? EMERGENCY_ETA_MINUTES : finishingJob ? BUSY_ETA_MINUTES : ETA_MINUTES).map((m) => (
              <Chip
                key={m}
                label={m < 60 ? t("time.minutesShort", { n: m }) : t("time.hoursShort", { n: m / 60 })}
                active={eta === String(m)}
                onPress={() => setEta(String(m))}
              />
            ))}
          </View>
          <View style={{ marginTop: 8 }}>
            <Field label={t("bid.customEta")} keyboardType="number-pad" value={eta} onChangeText={setEta} />
          </View>

          {visitRules && visitRules.max > 0 && (
            <View style={{ marginBottom: 16 }}>
              <Text style={styles.label}>{t("bid.visitLabel")}</Text>
              <View style={styles.stepperRow}>
                <Pressable onPress={() => setVisitCharge((v) => Math.max(visitRules.min, v - visitStep))} style={styles.stepperBtn}>
                  <Text style={styles.stepperBtnText}>−</Text>
                </Pressable>
                <View style={{ flex: 1, alignItems: "center" }}>
                  {visitCharge > 0 ? <PriceText pkr={visitCharge} size="md" /> : <Text style={{ color: colors.success, fontSize: 18, fontWeight: "800" }}>{t("bids.freeVisit")}</Text>}
                </View>
                <Pressable onPress={() => setVisitCharge((v) => Math.min(visitRules.max, v + visitStep))} style={styles.stepperBtn}>
                  <Text style={styles.stepperBtnText}>+</Text>
                </Pressable>
              </View>
              {visitRules.min === 0 && visitCharge > 0 && (
                <Pressable onPress={() => setVisitCharge(0)} style={{ marginTop: 8, alignSelf: "center" }}>
                  <Text style={{ color: colors.success, fontWeight: "700", fontSize: 12.5 }}>{t("bids.freeVisit")}?</Text>
                </Pressable>
              )}
              {hint && (
                <Text style={{ marginTop: 8, fontSize: 12.5, fontWeight: "700", color: hintColor }}>
                  {hint === "free" ? "🎁 " + t("bid.hintFree") : hint === "great" ? "👍 " + t("bid.hintGreat") : hint === "fair" ? "👌 " + t("bid.hintFair") : "⚠️ " + t("bid.hintHigh")}
                </Text>
              )}
              <Text style={{ color: colors.textFainter, fontSize: 11, marginTop: 4 }}>
                {t("bid.visitRange", { min: `${cur} ${visitRules.min.toLocaleString()}`, max: `${cur} ${visitRules.max.toLocaleString()}` })}
                {visitRules.distanceKm != null ? ` · ${t("bid.visitDistance", { km: visitRules.distanceKm })}` : ""}
              </Text>
            </View>
          )}

          {winHint && (
            <Text style={{ color: colors.accent, fontWeight: "700", marginBottom: 10 }}>
              💡 {t("bid.winHint", { pct: Math.round(winHint.winProbability * 100) })} {winHint.isHeuristic ? t("bid.estimate") : ""}
            </Text>
          )}
          {isUrgent && (
            <Pressable onPress={() => setUrgentCharge((v) => !v)} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", marginBottom: 14 }} accessibilityRole="checkbox" accessibilityState={{ checked: urgentCharge }}>
              <Text style={{ fontSize: 18, color: urgentCharge ? colors.danger : colors.textMuted }}>{urgentCharge ? "☑" : "☐"}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>⚡ {t("booking.urgentCharge")}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 11.5, marginTop: 2, lineHeight: 16 }}>{t("booking.urgentChargeHint")}</Text>
              </View>
            </Pressable>
          )}
          <Field label={t("bid.partsLabel")} value={partsNote} onChangeText={setPartsNote} placeholder={t("bid.partsPlaceholder")} />
          <Text style={{ color: colors.textFainter, fontSize: 11, marginTop: -10, marginBottom: 14 }}>{t("bid.partsNote")}</Text>
          <Field label={t("bid.message")} multiline numberOfLines={3} value={message} onChangeText={setMessage} />
          {features?.voiceProblem && (
            <View style={{ marginBottom: 16 }}>
              <Text style={styles.label}>{t("bidVoice.title")}</Text>
              <VoiceRecorder value={voice} onChange={setVoice} label={t("bidVoice.hint")} texts={{ permBody: t("bidVoice.permBody"), denied: t("bidVoice.denied"), warn: t("bidVoice.noContact") }} />
            </View>
          )}
          <Button title={myBid ? t("bid.update") : t("bid.send")} onPress={submitBid} loading={busy} disabled={(!priceAfterVisit && !price) || !eta} />
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.textMuted, fontSize: 13, fontWeight: "600", marginBottom: 8 },
  offerBox: { backgroundColor: colors.accentTint, borderColor: colors.accentBorder, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 18 },
  stepperRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bgElevated2,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperBtnText: { color: colors.accent, fontSize: 22, fontWeight: "800" },
});
