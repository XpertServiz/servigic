// Servigic Guarantee, customer side (on a completed booking): "Masla dobara aa gaya" with a short note, a photo or a voice note
// (one claim per job, within the guarantee days), then the claim's status, the parts cost to approve, and "fixed / not fixed".
import React, { useState } from "react";
import { Alert, Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as api from "../lib/api";
import { Button } from "./ui";
import { colors } from "../lib/theme";
import { intlLocale, useI18n } from "../lib/i18n";
import { haptic } from "./ds";
import { VoiceRecorder, type VoiceValue } from "./VoiceRecorder";
import { VoicePlayer } from "./VoicePlayer";
import { useFeatures } from "./AppNotices";

const rs = (n: number) => `Rs ${n.toLocaleString("en-US")}`;

export function GuaranteeCard({ bookingId, guarantee, onChanged }: { bookingId: string; guarantee: api.GuaranteeInfo | undefined; onChanged: () => void }) {
  const { t, lang } = useI18n();
  const features = useFeatures();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [voice, setVoice] = useState<VoiceValue>(null);
  const [busy, setBusy] = useState(false);
  if (!guarantee) return null;
  const claim = guarantee.claim;

  async function pickPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
    if (res.canceled || !res.assets[0]) return;
    setBusy(true);
    try {
      setPhoto(await api.uploadFile(res.assets[0].uri, res.assets[0].fileName ?? "photo.jpg", res.assets[0].mimeType ?? "image/jpeg"));
    } catch (e) {
      Alert.alert(t("common.error"), e instanceof Error ? e.message : "");
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setBusy(true);
    try {
      await api.claimGuarantee(bookingId, { note: note.trim(), photos: photo ? [photo] : [], ...(voice ? { voiceUrl: voice.url, voiceSeconds: voice.seconds } : {}) });
      haptic.success();
      Alert.alert(t("guarantee.statusTitle"), t("guarantee.sent", { hours: features?.guarantee?.proHours ?? 24 }));
      setOpen(false);
      onChanged();
    } catch (e) {
      Alert.alert(t("common.error"), e instanceof Error ? e.message : "");
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "PARTS_APPROVE" | "PARTS_DECLINE" | "CONFIRM_FIXED" | "NOT_FIXED") {
    if (!claim) return;
    setBusy(true);
    try {
      await api.guaranteeAction(claim.id, { action });
      haptic.success();
      onChanged();
    } catch (e) {
      Alert.alert(t("common.error"), e instanceof Error ? e.message : "");
    } finally {
      setBusy(false);
    }
  }

  if (claim) {
    const statusText =
      claim.status === "open" && (claim.needsAdmin || claim.declined) ? t("guarantee.status.openAdmin") : t(`guarantee.status.${claim.status}` as "guarantee.status.open");
    return (
      <View style={styles.card}>
        <Text style={styles.title}>🛡️ {t("guarantee.statusTitle")}</Text>
        <Text style={styles.status}>{statusText}</Text>
        {claim.status === "rejected" && claim.rejectReason && <Text style={styles.muted}>{t("guarantee.reason", { reason: claim.rejectReason })}</Text>}
        {claim.partsStatus === "PENDING" && claim.partsPKR != null && (
          <View style={{ marginTop: 10, gap: 8 }}>
            <Text style={styles.body}>{t("guarantee.partsAsk", { amount: rs(claim.partsPKR) })}</Text>
            {!!claim.partsNote && <Text style={styles.muted}>{claim.partsNote}</Text>}
            <Button title={t("guarantee.partsApprove")} onPress={() => act("PARTS_APPROVE")} loading={busy} />
            <Button title={t("guarantee.partsDecline")} variant="ghost" onPress={() => act("PARTS_DECLINE")} disabled={busy} />
          </View>
        )}
        {claim.status === "rework_done" && !claim.needsAdmin && (
          <View style={{ marginTop: 10, gap: 8 }}>
            <Button title={t("guarantee.confirmFixed")} onPress={() => act("CONFIRM_FIXED")} loading={busy} />
            <Button title={t("guarantee.notFixed")} variant="ghost" onPress={() => act("NOT_FIXED")} disabled={busy} />
          </View>
        )}
      </View>
    );
  }

  const until = guarantee.until ? new Date(guarantee.until) : null;
  let untilText = "";
  try {
    untilText = until ? new Intl.DateTimeFormat(intlLocale(lang), { day: "numeric", month: "short" }).format(until) : "";
  } catch {}

  if (!guarantee.canClaim) return null;
  if (!open) {
    return (
      <View style={styles.card}>
        <Text style={styles.body}>🛡️ {t("guarantee.line", { days: guarantee.days })}</Text>
        {!!untilText && <Text style={styles.muted}>{t("guarantee.until", { date: untilText })}</Text>}
        <View style={{ marginTop: 10 }}>
          <Button title={t("guarantee.claimBtn")} variant="ghost" onPress={() => setOpen(true)} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t("guarantee.claimTitle")}</Text>
      <Text style={styles.muted}>{t("guarantee.claimBody")}</Text>
      <TextInput value={note} onChangeText={setNote} placeholder={t("guarantee.notePlaceholder")} placeholderTextColor={colors.textFainter} multiline style={styles.input} maxLength={600} />
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center", marginBottom: 10 }}>
        {photo ? (
          <Pressable onPress={() => setPhoto(null)}>
            <Image source={{ uri: photo }} style={{ width: 60, height: 60, borderRadius: 10 }} />
          </Pressable>
        ) : (
          <Pressable onPress={pickPhoto} disabled={busy} style={styles.photoBtn}>
            <Text style={{ color: colors.accent, fontWeight: "700" }}>📷 {t("guarantee.addPhoto")}</Text>
          </Pressable>
        )}
      </View>
      {features?.voiceProblem && <VoiceRecorder value={voice} onChange={setVoice} />}
      <Text style={[styles.muted, { marginTop: 8 }]}>{t("guarantee.oneClaim")}</Text>
      <View style={{ marginTop: 10, gap: 8 }}>
        <Button title={t("guarantee.send")} onPress={send} loading={busy} disabled={busy || (note.trim().length < 5 && !photo && !voice)} />
        <Button title={t("common.cancel")} variant="ghost" onPress={() => setOpen(false)} disabled={busy} />
      </View>
    </View>
  );
}

/** For the claim's voice note in other places (kept here so the card file has everything about the guarantee). */
export function ClaimVoice({ claim }: { claim: api.GuaranteeClaim }) {
  return claim.voiceUrl ? <VoicePlayer url={claim.voiceUrl} seconds={claim.voiceSeconds} /> : null;
}

const styles = StyleSheet.create({
  card: { marginTop: 14, borderWidth: 1, borderColor: "rgba(30,194,139,0.35)", backgroundColor: "rgba(30,194,139,0.07)", borderRadius: 14, padding: 14 },
  title: { color: colors.text, fontWeight: "800", fontSize: 15, marginBottom: 4 },
  status: { color: colors.success, fontWeight: "700", fontSize: 13.5 },
  body: { color: colors.text, fontSize: 13, lineHeight: 19 },
  muted: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  input: { minHeight: 70, borderWidth: 1, borderColor: colors.borderSoft, borderRadius: 12, padding: 10, color: colors.text, marginVertical: 10, textAlignVertical: "top" },
  photoBtn: { borderWidth: 1, borderStyle: "dashed", borderColor: colors.accentBorder, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12 },
});
