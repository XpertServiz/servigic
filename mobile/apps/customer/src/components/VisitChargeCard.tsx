// The price at the home, customer side: the pro asked more than his bid. Accept (no visit charge) or refuse (the job ends
// and the customer pays only the visit charge, in cash to the pro). Afterwards: confirm the visit charge was paid.
import React, { useState } from "react";
import { View, Text, StyleSheet, Alert } from "react-native";
import * as api from "../lib/api";
import { Button } from "./ui";
import { colors } from "../lib/theme";
import { currencyCode } from "../lib/currency";
import { useI18n } from "../lib/i18n";
import { haptic } from "./ds";

export function VisitChargeCard({ bookingId, visit, visitChargePKR, status, onChanged }: { bookingId: string; visit: api.VisitInfo | null | undefined; visitChargePKR?: number; status: string; onChanged: () => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const cur = currencyCode();
  const money = (n: number) => `${cur} ${n.toLocaleString()}`;

  async function act(action: "ACCEPT" | "REFUSE" | "CONFIRM_PAID" | "NOT_PAID") {
    setBusy(true);
    try {
      await api.visitAction(bookingId, { action });
      haptic.success();
      onChanged();
    } catch (e) {
      Alert.alert(t("common.error"), e instanceof Error ? e.message : "");
    } finally {
      setBusy(false);
    }
  }

  // Before any price request: remind the customer what the visit charge is for (only while the pro is coming or there).
  if (!visit) {
    if (!visitChargePKR || !["CONFIRMED", "ON_MY_WAY", "ARRIVED"].includes(status)) return null;
    return <Text style={styles.note}>🏠 {t("visit.onBooking", { charge: money(visitChargePKR) })}</Text>;
  }

  if (visit.status === "ASKED") {
    const charge = visit.chargePKR;
    return (
      <View style={[styles.card, { borderColor: colors.accent }]}>
        <Text style={styles.title}>{t("visit.askTitle")}</Text>
        <Text style={styles.big}>{t("visit.askBody", { bid: money(visit.bidPricePKR), price: money(visit.askedPricePKR) })}</Text>
        {!!visit.note && <Text style={styles.body}>“{visit.note}”</Text>}
        <View style={{ marginTop: 12 }}>
          <Button title={t("visit.acceptBtn", { price: money(visit.askedPricePKR) })} onPress={() => act("ACCEPT")} loading={busy} />
          <Text style={[styles.body, { marginTop: 4 }]}>{t("visit.acceptNote")}</Text>
        </View>
        <View style={{ marginTop: 12 }}>
          <Button
            title={t("visit.refuseBtn")}
            variant="ghost"
            loading={busy}
            onPress={() =>
              Alert.alert(t("visit.refuseConfirm"), charge > 0 ? t("visit.refuseNote", { charge: money(charge) }) : t("visit.refuseNoteFree"), [
                { text: t("common.cancel"), style: "cancel" },
                { text: t("visit.refuseBtn"), style: "destructive", onPress: () => act("REFUSE") },
              ])
            }
          />
          <Text style={[styles.body, { marginTop: 4 }]}>{charge > 0 ? t("visit.refuseNote", { charge: money(charge) }) : t("visit.refuseNoteFree")}</Text>
        </View>
      </View>
    );
  }

  if (visit.status === "OWED" || visit.status === "PRO_MARKED") {
    return (
      <View style={styles.card}>
        <Text style={styles.big}>{visit.status === "OWED" ? t("visit.owed", { charge: money(visit.chargePKR) }) : t("visit.confirmQ", { charge: money(visit.chargePKR) })}</Text>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <Button title={t("visit.yesPaid")} onPress={() => act("CONFIRM_PAID")} loading={busy} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title={t("visit.notPaid")} variant="ghost" onPress={() => act("NOT_PAID")} loading={busy} />
          </View>
        </View>
      </View>
    );
  }

  const line =
    visit.status === "WAIVED" ? t("visit.waived") : visit.status === "PAID" ? t("visit.paid", { charge: money(visit.chargePKR) }) : visit.status === "DISPUTED" ? t("visit.disputed") : visit.status === "FREE" ? t("visit.free") : null;
  return line ? <Text style={[styles.note, visit.status === "DISPUTED" && { color: colors.dangerSoft }]}>🏠 {line}</Text> : null;
}

const styles = StyleSheet.create({
  card: { marginTop: 16, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.accentBorder, backgroundColor: colors.accentTint },
  title: { color: colors.accent, fontSize: 12, fontWeight: "800", textTransform: "uppercase" },
  big: { color: colors.text, fontSize: 15, fontWeight: "800", marginTop: 6, lineHeight: 21 },
  body: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 6 },
  note: { color: colors.textSecondary, fontSize: 12.5, lineHeight: 18, marginTop: 14 },
});
