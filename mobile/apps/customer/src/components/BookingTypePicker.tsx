// Normal | Urgent booking (FEATURE_URGENT_BOOKING). Normal = a day and a part of the day (Morning 9-12, Afternoon 12-4,
// Evening 4-8, Night 8-11); Urgent = as soon as possible. Times are the phone's local time.
import React, { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Slot } from "../lib/api";
import { colors } from "../lib/theme";
import { intlLocale, useI18n } from "../lib/i18n";

export const SLOTS: { value: Slot; start: number; hours: number }[] = [
  { value: "MORNING", start: 9, hours: 3 },
  { value: "AFTERNOON", start: 12, hours: 4 },
  { value: "EVENING", start: 16, hours: 4 },
  { value: "NIGHT", start: 20, hours: 3 },
];
const DAYS_AHEAD = 7;
const LEAD_MIN = 90; // a slot must still have at least 90 minutes left to be booked today

export type BookingTypeValue = { type: "urgent" } | { type: "normal"; day: string | null; slot: Slot | null };

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayOf = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export function slotOpen(day: string, slot: Slot, now = new Date()): boolean {
  const s = SLOTS.find((x) => x.value === slot)!;
  const end = dayOf(day);
  end.setHours(s.start + s.hours, 0, 0, 0);
  return end.getTime() - now.getTime() >= LEAD_MIN * 60_000;
}

/** What to send with the job: the new fields plus the old urgency / scheduledAt ones (older parts of the system read those). */
export function bookingPayload(v: BookingTypeValue): Record<string, unknown> | null {
  if (v.type === "urgent") return { bookingType: "urgent", urgency: "EMERGENCY" };
  if (!v.day || !v.slot || !slotOpen(v.day, v.slot)) return null;
  const s = SLOTS.find((x) => x.value === v.slot)!;
  const start = dayOf(v.day);
  start.setHours(s.start, 0, 0, 0);
  // Today, a slot that already started: the arrival window starts now-ish (at least 30 minutes ahead).
  const from = new Date(Math.max(start.getTime(), Date.now() + 30 * 60_000));
  const end = dayOf(v.day);
  end.setHours(s.start + s.hours, 0, 0, 0);
  return {
    bookingType: "normal",
    urgency: "SCHEDULED",
    scheduledAt: from.toISOString(),
    scheduledWindowMins: Math.max(30, Math.round((end.getTime() - from.getTime()) / 60_000)),
    preferredDate: v.day,
    preferredSlot: v.slot,
  };
}

export function BookingTypePicker({ value, onChange }: { value: BookingTypeValue; onChange: (v: BookingTypeValue) => void }) {
  const { t, lang } = useI18n();
  const days = useMemo(() => {
    const today = new Date();
    return Array.from({ length: DAYS_AHEAD }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i))
      .map(ymd)
      .filter((d) => SLOTS.some((s) => slotOpen(d, s.value)));
  }, []);
  const locale = intlLocale(lang);
  const dayLabel = (d: string, i: number) => {
    if (d === ymd(new Date())) return t("booking.today");
    if (i <= 1 && d === ymd(new Date(Date.now() + 86_400_000))) return t("booking.tomorrow");
    try {
      return new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" }).format(dayOf(d));
    } catch {
      return d;
    }
  };

  const normal = value.type === "normal" ? value : null;
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={styles.label}>{t("booking.type")}</Text>
      <View style={styles.toggle}>
        <Pressable onPress={() => onChange({ type: "normal", day: normal?.day ?? days[0] ?? null, slot: normal?.slot ?? null })} style={[styles.tab, normal && styles.tabOn]} accessibilityRole="button">
          <Text style={[styles.tabText, normal && styles.tabTextOn]}>{t("booking.normal")}</Text>
        </Pressable>
        <Pressable onPress={() => onChange({ type: "urgent" })} style={[styles.tab, !normal && styles.tabUrgent]} accessibilityRole="button">
          <Text style={[styles.tabText, !normal && { color: colors.danger, fontWeight: "900" }]}>⚡ {t("booking.urgent")}</Text>
        </Pressable>
      </View>

      {!normal ? (
        <Text style={styles.note}>{t("booking.urgentNote")}</Text>
      ) : (
        <>
          <Text style={[styles.label, { marginTop: 12 }]}>{t("booking.pickDay")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {days.map((d, i) => {
              const on = normal.day === d;
              return (
                <Pressable key={d} onPress={() => onChange({ type: "normal", day: d, slot: normal.slot && slotOpen(d, normal.slot) ? normal.slot : null })} style={[styles.chip, on && styles.chipOn]}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{dayLabel(d, i)}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Text style={[styles.label, { marginTop: 12 }]}>{t("booking.pickSlot")}</Text>
          <View style={styles.slots}>
            {SLOTS.map((s) => {
              const open = normal.day ? slotOpen(normal.day, s.value) : false;
              const on = normal.slot === s.value;
              return (
                <Pressable key={s.value} disabled={!open} onPress={() => onChange({ type: "normal", day: normal.day, slot: s.value })} style={[styles.slot, on && styles.chipOn, !open && { opacity: 0.35 }]}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{t(`slot.${s.value}` as "slot.MORNING")}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.textMuted, fontSize: 12, fontWeight: "700", marginBottom: 8 },
  toggle: { flexDirection: "row", backgroundColor: colors.bgElevated, borderRadius: 12, padding: 4, gap: 4 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: "center" },
  tabOn: { backgroundColor: colors.accentTint, borderWidth: 1, borderColor: colors.accentBorder },
  tabUrgent: { backgroundColor: "rgba(226,87,76,0.12)", borderWidth: 1, borderColor: "rgba(226,87,76,0.45)" },
  tabText: { color: colors.textSecondary, fontWeight: "700", fontSize: 14 },
  tabTextOn: { color: colors.accent, fontWeight: "900" },
  note: { color: colors.textMuted, fontSize: 12.5, marginTop: 8 },
  chip: { borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.bgElevated, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  chipOn: { borderColor: colors.accentBorder, backgroundColor: colors.accentTint },
  chipText: { color: colors.textSecondary, fontSize: 13, fontWeight: "600" },
  chipTextOn: { color: colors.accent, fontWeight: "800" },
  slots: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  slot: { width: "48%", borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.bgElevated, borderRadius: 10, paddingVertical: 11, alignItems: "center" },
});
