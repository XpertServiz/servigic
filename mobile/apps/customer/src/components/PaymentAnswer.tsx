// Honest payment check (Customer 55 / Pro 51): the amount choice ("agreed price" or "different amount" with a reason), the
// hadees cards (Urdu script + English only, never shortened, Pakistan bookings only, decided by the server) and the answer
// status. Shared verbatim by apps/customer and apps/pro.
import React from "react";
import { View, Text, StyleSheet, Pressable, TextInput, Switch } from "react-native";
import { colors } from "../lib/theme";
import { currencyCode } from "../lib/currency";
import { useI18n } from "../lib/i18n";
import { useHadeesHidden } from "../lib/honestyPref";

export type HonestyCardText = { ur: string; refUr: string; en: string; refEn: string };
export type Honesty = { cards: { a: HonestyCardText; b: HonestyCardText } | null } | null | undefined;
export type AmountCheck = {
  agreedPKR: number;
  mine: number | null;
  mineReason: string | null;
  otherAnswered: boolean;
  other: number | null;
  check: string | null;
  decidedPKR: number | null;
} | null | undefined;
export type AmountValue = { mode: "agreed" | "different"; amount: string; reason: string };

const URDU_FONT = "NotoNastaliqUrdu_400Regular";
const SAW = "ﷺ";

/** English text with ﷺ drawn in the Nastaliq font (the Latin font has no such letter). */
function WithSalawat({ text, style }: { text: string; style: object }) {
  const parts = text.split(SAW);
  return (
    <Text style={style}>
      {parts.map((p, i) => (
        <React.Fragment key={i}>
          {p}
          {i < parts.length - 1 && <Text style={{ fontFamily: URDU_FONT }}>{SAW}</Text>}
        </React.Fragment>
      ))}
    </Text>
  );
}

export function HadeesCard({ card }: { card: HonestyCardText }) {
  return (
    <View style={styles.card} accessibilityRole="text">
      <Text style={styles.urdu}>{card.ur}</Text>
      <Text style={[styles.urdu, styles.urduRef]}>{card.refUr}</Text>
      <View style={styles.divider} />
      <WithSalawat text={card.en} style={styles.en} />
      <Text style={styles.enRef}>{card.refEn}</Text>
    </View>
  );
}

/** Card A (or B) when the server sends cards and the user has not hidden them; otherwise (card A only) the plain note. */
export function HonestyBlock({ honesty, which }: { honesty: Honesty; which: "a" | "b" }) {
  const { t } = useI18n();
  const [hidden] = useHadeesHidden();
  const card = !hidden && honesty?.cards ? honesty.cards[which] : null;
  if (card) return <HadeesCard card={card} />;
  return which === "a" ? <Text style={styles.exact}>{t("pay.exactNote")}</Text> : null;
}

export function AmountChoice({ agreedPKR, value, onChange }: { agreedPKR: number; value: AmountValue; onChange: (v: AmountValue) => void }) {
  const { t } = useI18n();
  const money = `${currencyCode()} ${agreedPKR.toLocaleString()}`;
  const opt = (mode: AmountValue["mode"], label: string) => (
    <Pressable onPress={() => onChange({ ...value, mode })} style={[styles.opt, value.mode === mode && styles.optOn]} accessibilityRole="radio" accessibilityState={{ checked: value.mode === mode }}>
      <Text style={{ fontSize: 16, color: value.mode === mode ? colors.accent : colors.textMuted }}>{value.mode === mode ? "◉" : "○"}</Text>
      <Text style={{ color: colors.text, fontWeight: "700", flex: 1 }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }}>
      {opt("agreed", t("pay.agreed", { amount: money }))}
      {opt("different", t("pay.different"))}
      {value.mode === "different" && (
        <View style={{ gap: 8 }}>
          <TextInput style={styles.input} keyboardType="number-pad" placeholder={t("pay.amountLabel")} placeholderTextColor={colors.textFaint} value={value.amount} onChangeText={(v) => onChange({ ...value, amount: v.replace(/\D/g, "") })} />
          <TextInput style={[styles.input, { minHeight: 64, textAlignVertical: "top" }]} multiline maxLength={300} placeholder={t("pay.reason")} placeholderTextColor={colors.textFaint} value={value.reason} onChangeText={(v) => onChange({ ...value, reason: v })} />
        </View>
      )}
    </View>
  );
}

/** The amount to send, or an error key when the choice is incomplete. */
export function amountToSend(agreedPKR: number, v: AmountValue): { amount: number; reason?: string } | { error: "pay.reasonNeeded" | "pay.amountLabel" } {
  if (v.mode === "agreed") return { amount: agreedPKR };
  const n = Number(v.amount);
  if (!v.amount || !Number.isFinite(n)) return { error: "pay.amountLabel" };
  if (n !== agreedPKR && v.reason.trim().length < 3) return { error: "pay.reasonNeeded" };
  return n === agreedPKR ? { amount: n } : { amount: n, reason: v.reason.trim() };
}

/** After answering: his own amount, the other side's once both answered, and the result. */
export function AmountStatus({ check, otherRole }: { check: AmountCheck; otherRole: "CUSTOMER" | "PROVIDER" }) {
  const { t } = useI18n();
  if (!check || check.mine == null) return null;
  const m = (n: number) => `${currencyCode()} ${n.toLocaleString()}`;
  return (
    <View style={styles.status}>
      <Text style={styles.statusLine}>✓ {t("pay.yours", { amount: m(check.mine) })}</Text>
      {check.other != null ? (
        <Text style={styles.statusLine}>{t(otherRole === "CUSTOMER" ? "pay.theirsCustomer" : "pay.theirsPro", { amount: m(check.other) })}</Text>
      ) : (
        <Text style={[styles.statusLine, { color: colors.textMuted }]}>{t("pay.waitingOther")}</Text>
      )}
      {check.check === "MATCHED" && <Text style={[styles.statusLine, { color: colors.success }]}>{t("pay.matched")}</Text>}
      {check.check === "REVIEW" && <Text style={[styles.statusLine, { color: colors.accent }]}>{t("pay.review")}</Text>}
      {check.check === "RESOLVED" && check.decidedPKR != null && <Text style={styles.statusLine}>{t("pay.decided", { amount: m(check.decidedPKR) })}</Text>}
    </View>
  );
}

/** Profile > settings row: show or hide the hadees cards on the payment screens (kept on this phone). */
export function HadeesSettingRow({ rowStyle }: { rowStyle?: object }) {
  const { t } = useI18n();
  const [hidden, setHidden] = useHadeesHidden();
  return (
    <View style={[rowStyle, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
      <Text style={{ fontSize: 16 }}>📿</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: "600" }}>{t("pay.hadeesSetting")}</Text>
        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>{t("pay.hadeesSettingSub")}</Text>
      </View>
      <Switch value={!hidden} onValueChange={(v) => setHidden(!v)} trackColor={{ true: colors.accent, false: colors.border }} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 14, borderRadius: 14, borderWidth: 1, borderColor: "rgba(46,160,103,0.35)", backgroundColor: "rgba(46,160,103,0.08)", paddingHorizontal: 14, paddingVertical: 12 },
  // Nastaliq letters reach far above and below the line: a tall line height and some padding keep dots and tails from being cut.
  urdu: { fontFamily: URDU_FONT, fontSize: 17, lineHeight: 42, color: colors.text, textAlign: "right", writingDirection: "rtl", paddingTop: 4, paddingBottom: 2 },
  urduRef: { fontSize: 14, lineHeight: 34, color: colors.textSecondary },
  divider: { height: 1, backgroundColor: "rgba(255,255,255,0.08)", marginVertical: 8 },
  en: { fontFamily: "Inter_400Regular", fontSize: 13.5, lineHeight: 21, color: colors.text, textAlign: "left", writingDirection: "ltr" },
  enRef: { fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 18, color: colors.textSecondary, marginTop: 4, textAlign: "left", writingDirection: "ltr" },
  exact: { marginTop: 14, color: colors.textSecondary, fontSize: 12.5, lineHeight: 18, fontWeight: "600" },
  opt: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: colors.borderSoft, borderRadius: 12, padding: 12, backgroundColor: colors.bgElevated },
  optOn: { borderColor: colors.accent },
  input: { borderWidth: 1, borderColor: colors.borderSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: colors.text, backgroundColor: colors.bgElevated, fontSize: 15 },
  status: { marginTop: 12, gap: 4 },
  statusLine: { color: colors.text, fontSize: 13, lineHeight: 19, fontWeight: "600" },
});
