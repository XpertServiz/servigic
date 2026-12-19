// Servigic Guarantee, pro side: the customer says the problem came back. Accept (and redo the work with no labour charge),
// or say you can't come (Servigic support takes over). Optional parts cost for the customer to approve, then "Rework done".
import React, { useCallback, useEffect, useState } from "react";
import { Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { JobsStackParamList } from "../navigation/RootNavigator";
import * as api from "../lib/api";
import { Button } from "../components/ui";
import { VoicePlayer } from "../components/VoicePlayer";
import { colors } from "../lib/theme";
import { intlLocale, useI18n } from "../lib/i18n";

type Props = NativeStackScreenProps<JobsStackParamList, "Guarantee">;
const rs = (n: number) => `Rs ${n.toLocaleString("en-US")}`;

export default function GuaranteeScreen({ route }: Props) {
  const { claimId } = route.params;
  const { t, lang } = useI18n();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getGuaranteeClaim>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [partsOpen, setPartsOpen] = useState(false);
  const [parts, setParts] = useState("");
  const [partsNote, setPartsNote] = useState("");

  const load = useCallback(() => {
    api
      .getGuaranteeClaim(claimId)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : t("common.error")));
  }, [claimId, t]);
  useEffect(load, [load]);

  async function act(body: api.GuaranteeActionBody) {
    setBusy(true);
    try {
      await api.guaranteeAction(claimId, body);
      setPartsOpen(false);
      load();
    } catch (e) {
      Alert.alert(t("common.error"), e instanceof Error ? e.message : "");
    } finally {
      setBusy(false);
    }
  }

  function decline() {
    Alert.alert(t("guarantee.proDecline"), t("guarantee.proWaitingAdmin"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("guarantee.proDecline"), style: "destructive", onPress: () => act({ action: "DECLINE" }) },
    ]);
  }

  if (error) return <Text style={{ color: colors.dangerSoft, padding: 18 }}>{error}</Text>;
  if (!data) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  const { claim, job } = data;
  const respondBy = (() => {
    try {
      return new Intl.DateTimeFormat(intlLocale(lang), { weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(claim.respondBy));
    } catch {
      return "";
    }
  })();
  const active = ["pro_accepted", "reassigned"].includes(claim.status);
  const waitingForMe = claim.status === "open" && !claim.declined && !claim.needsAdmin;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 18, paddingBottom: 40 + insets.bottom }}>
      <Text style={styles.title}>🛡️ {t("guarantee.proCardTitle")}</Text>
      <Text style={styles.sub}>{t("guarantee.proCardBody", { title: job.title, area: job.areaLabel })}</Text>
      <Text style={styles.status}>{t(`guarantee.status.${claim.status}` as "guarantee.status.open")}</Text>

      <View style={styles.card}>
        <Text style={styles.body}>{claim.reassigned ? t("guarantee.proReassignedIntro") : t("guarantee.proIntro")}</Text>
        <Text style={styles.muted}>{t("guarantee.proOriginal", { amount: rs(job.originalPricePKR) })}</Text>
      </View>

      <View style={styles.card}>
        {!!claim.note && <Text style={styles.body}>“{claim.note}”</Text>}
        {claim.photos.length > 0 && (
          <ScrollView horizontal contentContainerStyle={{ gap: 8, marginTop: 10 }}>
            {claim.photos.map((p) => (
              <Pressable key={p} onPress={() => Linking.openURL(p)}>
                <Image source={{ uri: p }} style={{ width: 90, height: 90, borderRadius: 10 }} />
              </Pressable>
            ))}
          </ScrollView>
        )}
        {claim.voiceUrl && (
          <View style={{ marginTop: 10 }}>
            <VoicePlayer url={claim.voiceUrl} seconds={claim.voiceSeconds} />
          </View>
        )}
      </View>

      {(job.customerPhone || job.exactAddress) && (
        <View style={styles.card}>
          {job.customerPhone && (
            <Pressable onPress={() => Linking.openURL(`tel:${job.customerPhone}`)}>
              <Text style={[styles.body, { color: colors.accent, fontWeight: "700" }]}>📞 {t("guarantee.proCustomer", { name: job.customerName ?? "", phone: job.customerPhone })}</Text>
            </Pressable>
          )}
          {job.exactAddress && (
            <Pressable onPress={() => job.lat != null && job.lng != null && Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${job.lat},${job.lng}`)}>
              <Text style={[styles.body, { marginTop: 8 }]}>📍 {t("guarantee.proAddress", { address: job.exactAddress })}</Text>
            </Pressable>
          )}
        </View>
      )}

      {waitingForMe && (
        <View style={{ gap: 10, marginTop: 6 }}>
          {!!respondBy && <Text style={styles.muted}>⏱ {t("guarantee.proRespondBy", { time: respondBy })}</Text>}
          <Button title={t("guarantee.proAccept")} onPress={() => act({ action: "ACCEPT" })} loading={busy} />
          <Button title={t("guarantee.proDecline")} variant="ghost" onPress={decline} disabled={busy} />
        </View>
      )}
      {claim.status === "open" && (claim.declined || claim.needsAdmin) && <Text style={styles.muted}>{t("guarantee.proWaitingAdmin")}</Text>}

      {active && (
        <View style={{ gap: 10, marginTop: 6 }}>
          {claim.partsStatus === "PENDING" && claim.partsPKR != null && <Text style={styles.muted}>🔧 {t("guarantee.proPartsPending")} ({rs(claim.partsPKR)})</Text>}
          {claim.partsStatus !== "PENDING" &&
            (partsOpen ? (
              <View style={styles.card}>
                <TextInput value={parts} onChangeText={(v) => setParts(v.replace(/[^0-9]/g, ""))} keyboardType="number-pad" placeholder={t("guarantee.proPartsAmount")} placeholderTextColor={colors.textFainter} style={styles.input} />
                <TextInput value={partsNote} onChangeText={setPartsNote} placeholder={t("guarantee.proPartsNote")} placeholderTextColor={colors.textFainter} style={styles.input} maxLength={300} />
                <Button title={t("guarantee.proPartsSend")} onPress={() => act({ action: "PARTS", partsPKR: Number(parts), partsNote: partsNote.trim() || undefined })} loading={busy} disabled={busy || !(Number(parts) > 0)} />
              </View>
            ) : (
              <Button title={`🔧 ${t("guarantee.proParts")}`} variant="ghost" onPress={() => setPartsOpen(true)} disabled={busy} />
            ))}
          <Button title={`✅ ${t("guarantee.proDone")}`} onPress={() => act({ action: "DONE" })} loading={busy} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 20, fontWeight: "800" },
  sub: { color: colors.textSecondary, marginTop: 4 },
  status: { color: colors.success, fontWeight: "700", marginTop: 8 },
  card: { marginTop: 14, borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.bgElevated, borderRadius: 14, padding: 14 },
  body: { color: colors.text, fontSize: 13.5, lineHeight: 20 },
  muted: { color: colors.textMuted, fontSize: 12.5, lineHeight: 18, marginTop: 6 },
  input: { borderWidth: 1, borderColor: colors.borderSoft, borderRadius: 10, padding: 10, color: colors.text, marginBottom: 10 },
});
