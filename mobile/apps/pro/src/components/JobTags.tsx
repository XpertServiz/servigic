// Small labels used on jobs and offers: the "URGENT" badge or the day + time slot of a normal booking, and the pro's
// "Verified" / "Police verified" badges. Shared verbatim by apps/customer and apps/pro.
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import type { ProBadges } from "../lib/api";
import { colors } from "../lib/theme";
import { intlLocale, useI18n } from "../lib/i18n";

const dayOf = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** "URGENT", or "Mon 22 Dec · Morning 9-12". Nothing for jobs without either. */
export function JobWhenTag({ bookingType, preferredDate, preferredSlot }: { bookingType?: string | null; preferredDate?: string | null; preferredSlot?: string | null }) {
  const { t, lang } = useI18n();
  if (bookingType === "urgent") {
    return (
      <View style={[styles.tag, styles.urgent]}>
        <Text style={styles.urgentText}>🚨 {t("booking.urgentBadge")}</Text>
      </View>
    );
  }
  if (!preferredDate || !preferredSlot) return null;
  let day = preferredDate;
  try {
    day = new Intl.DateTimeFormat(intlLocale(lang), { weekday: "short", day: "numeric", month: "short" }).format(dayOf(preferredDate));
  } catch {}
  return (
    <View style={styles.tag}>
      <Text style={styles.tagText}>
        📅 {day} · {t(`slot.${preferredSlot}` as "slot.MORNING")}
      </Text>
    </View>
  );
}

export function ProBadgesRow({ badges }: { badges?: ProBadges }) {
  const { t } = useI18n();
  if (!badges || (!badges.verified && !badges.police)) return null;
  return (
    <View style={styles.row}>
      {badges.verified && (
        <View style={[styles.tag, styles.ok]}>
          <Text style={styles.okText}>✔ {t("badge.verified")}</Text>
        </View>
      )}
      {badges.police && (
        <View style={[styles.tag, styles.ok]}>
          <Text style={styles.okText}>🛡 {t("badge.police")}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  tag: { alignSelf: "flex-start", borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.bgElevated, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  tagText: { color: colors.textSecondary, fontSize: 11.5, fontWeight: "700" },
  urgent: { borderColor: "rgba(226,87,76,0.55)", backgroundColor: "rgba(226,87,76,0.14)" },
  urgentText: { color: colors.danger, fontSize: 11.5, fontWeight: "900", letterSpacing: 0.5 },
  ok: { borderColor: "rgba(59,130,246,0.45)", backgroundColor: "rgba(59,130,246,0.12)" },
  okText: { color: "#7FB2FF", fontSize: 11.5, fontWeight: "800" },
});
