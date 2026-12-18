// Type a job address and pick it from the suggestions (Google while this month's free amount lasts, then a free map search,
// both through our server: the app never holds a Google key). Picking gives the full address and the map position.
import React, { useEffect, useRef, useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator } from "react-native";
import * as api from "../lib/api";
import { colors } from "../lib/theme";
import { useI18n } from "../lib/i18n";

const newSession = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export function AddressSearch({ country, near, onPick }: { country?: string | null; near?: api.GeoPoint | null; onPick: (p: api.AddressPlace) => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const [items, setItems] = useState<api.AddressSuggestion[]>([]);
  const [source, setSource] = useState<"google" | "free">("google");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = useRef(newSession());
  const picked = useRef(false);
  const nearLat = near?.lat;
  const nearLng = near?.lng;

  useEffect(() => {
    const text = q.trim();
    if (picked.current || text.length < 3) {
      setItems([]);
      return;
    }
    // One request per pause in typing, not one per letter.
    const timer = setTimeout(() => {
      api
        .searchAddress(text, session.current, country, nearLat != null && nearLng != null ? { lat: nearLat, lng: nearLng } : null)
        .then((r) => {
          setItems(r.items);
          setSource(r.source);
        })
        .catch(() => setItems([]));
    }, 450);
    return () => clearTimeout(timer);
  }, [q, country, nearLat, nearLng]);

  async function pick(item: api.AddressSuggestion) {
    setBusy(true);
    setError(null);
    try {
      const { place } = await api.getAddressPlace(item.id, session.current);
      picked.current = true;
      setQ([item.title, item.subtitle].filter(Boolean).join(", "));
      setItems([]);
      session.current = newSession(); // the next search is a new session
      onPick(place);
    } catch {
      setError(t("post.addressNotFound"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{t("post.findAddress")}</Text>
      <View>
        <TextInput
          style={styles.input}
          value={q}
          onChangeText={(v) => {
            picked.current = false;
            setQ(v);
          }}
          placeholder={t("post.findPlaceholder")}
          placeholderTextColor={colors.textFainter}
          autoCorrect={false}
        />
        {busy && <ActivityIndicator color={colors.accent} style={{ position: "absolute", right: 12, top: 14 }} />}
      </View>
      {items.length > 0 && (
        <View style={styles.list}>
          {items.map((it) => (
            <Pressable key={it.id} onPress={() => pick(it)} style={styles.item} disabled={busy}>
              <Text style={styles.title} numberOfLines={1}>
                📍 {it.title}
              </Text>
              {!!it.subtitle && (
                <Text style={styles.sub} numberOfLines={1}>
                  {it.subtitle}
                </Text>
              )}
            </Pressable>
          ))}
          <Text style={styles.credit}>{source === "google" ? t("post.poweredGoogle") : t("post.osm")}</Text>
        </View>
      )}
      {error && <Text style={{ color: colors.dangerSoft, fontSize: 12, marginTop: 6 }}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.textMuted, fontSize: 12, fontWeight: "700", marginBottom: 8 },
  input: { backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.accentBorder, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: colors.text, fontSize: 14 },
  list: { marginTop: 6, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.borderSoft, borderRadius: 12, overflow: "hidden" },
  item: { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  title: { color: colors.text, fontSize: 13.5, fontWeight: "700" },
  sub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  credit: { color: colors.textFainter, fontSize: 10.5, textAlign: "right", paddingHorizontal: 10, paddingVertical: 5 },
});
