// The price at the home, pro side: at the home the real price is higher than the bid. Ask the customer for a new total;
// if he refuses, the job ends and he pays only the visit charge (cash, the pro keeps all of it). Then confirm the cash.
import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, Alert } from "react-native";
import * as api from "../lib/api";
import { Button, Field } from "./ui";
import { colors } from "../lib/theme";
import { currencyCode } from "../lib/currency";
import { useI18n } from "../lib/i18n";
import { haptic } from "./ds";

export function VisitChargeCard({ bookingId, status, totalPKR, visitChargePKR = 0, visit, onChanged }: { bookingId: string; status: string; totalPKR: number; visitChargePKR?: number; visit?: api.VisitInfo | null; onChanged: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const cur = currencyCode();
  const money = (n: number) => `${cur} ${n.toLocaleString()}`;

  async function send(body: api.VisitAction) {
    setBusy(true);
    try {
      await api.visitAction(bookingId, body);
      haptic.success();
      setOpen(false);
      onChanged();
    } catch (e) {
      Alert.alert(t("common.error"), e instanceof Error ? e.message : "");
    } finally {
      setBusy(false);
    }
  }

  if (!visit) {
    if (!["ARRIVED", "WORKING"].includes(status)) return null;
    if (!open) {
      return (
        <Pressable onPress={() => setOpen(true)} style={styles.link}>
          <Text style={{ color: colors.accent, fontWeight: "700", fontSize: 13 }}>💬 {t("visit.askOpen")}</Text>
        </Pressable>
      );
    }
    const n = Number(price.replace(/\D/g, "")) || 0;
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{t("visit.askOpen")}</Text>
        <Text style={styles.body}>{visitChargePKR > 0 ? t("visit.askHelp", { charge: money(visitChargePKR) }) : t("visit.askHelpFree")}</Text>
        <View style={{ marginTop: 10 }}>
          <Field label={t("visit.newPrice")} keyboardType="number-pad" value={price} onChangeText={(v) => setPrice(v.replace(/\D/g, ""))} placeholder={String(totalPKR)} />
          {n > 0 && n <= totalPKR && <Text style={{ color: colors.dangerSoft, fontSize: 12, marginTop: -8, marginBottom: 8 }}>{t("visit.mustBeHigher", { bid: money(totalPKR) })}</Text>}
          <Field label={t("visit.reason")} value={note} onChangeText={setNote} />
        </View>
        <Button title={t("visit.send")} onPress={() => send({ action: "ASK", pricePKR: n, ...(note.trim() ? { note: note.trim() } : {}) })} loading={busy} disabled={n <= totalPKR} />
        <Pressable onPress={() => setOpen(false)} style={{ marginTop: 10, alignSelf: "center" }}>
          <Text style={{ color: colors.textMuted, fontSize: 12.5 }}>{t("common.cancel")}</Text>
        </Pressable>
      </View>
    );
  }

  if (visit.status === "OWED") {
    return (
      <View style={styles.card}>
        <Text style={styles.big}>{t("visit.refusedCollect", { charge: money(visit.chargePKR) })}</Text>
        <View style={{ marginTop: 12 }}>
          <Button title={t("visit.received")} onPress={() => send({ action: "PRO_RECEIVED" })} loading={busy} />
        </View>
      </View>
    );
  }

  const line =
    visit.status === "ASKED"
      ? t("visit.waiting", { price: money(visit.askedPricePKR) })
      : visit.status === "WAIVED"
        ? t("visit.accepted", { price: money(visit.askedPricePKR) })
        : visit.status === "PRO_MARKED"
          ? t("visit.markedWait")
          : visit.status === "PAID"
            ? t("visit.paid", { charge: money(visit.chargePKR) })
            : visit.status === "DISPUTED"
              ? t("visit.proDisputed")
              : visit.status === "FREE"
                ? t("visit.free")
                : null;
  if (!line) return null;
  return (
    <View style={[styles.card, visit.status === "DISPUTED" && { borderColor: colors.dangerSoft }]}>
      <Text style={[styles.big, { fontSize: 14 }]}>🏠 {line}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  link: { marginTop: 12, paddingVertical: 8 },
  card: { marginTop: 14, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.accentBorder, backgroundColor: colors.accentTint },
  title: { color: colors.accent, fontSize: 12, fontWeight: "800", textTransform: "uppercase" },
  big: { color: colors.text, fontSize: 15, fontWeight: "800", lineHeight: 21 },
  body: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 6 },
});
