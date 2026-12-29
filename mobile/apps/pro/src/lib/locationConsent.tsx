// Location explanation shown BEFORE Android's own location permission box (Google Play prominent disclosure).
// Every place that asks for location calls ensureLocationPermission(); the app keeps working when the Pro says no.
import React, { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import * as Location from "expo-location";
import { colors } from "./theme";

type Resolver = (ok: boolean) => void;
let show: ((resolve: Resolver) => void) | null = null;
let pending: Promise<boolean> | null = null;
// "Not now" pauses the automatic asks (opening the Home screen) until the app is restarted; buttons the Pro taps still ask.
let declinedThisSession = false;

function askWithExplanation(): Promise<boolean> {
  if (!show) return Promise.resolve(false);
  if (!pending) {
    pending = new Promise<boolean>((resolve) => show?.(resolve)).finally(() => {
      pending = null;
    });
  }
  return pending;
}

/**
 * True when location may be read. Already granted: no screen. Otherwise the explanation screen first, then (on Continue)
 * Android's permission box. auto: an ask the Pro did not start (skipped after "Not now" in this session).
 */
export async function ensureLocationPermission(opts: { auto?: boolean } = {}): Promise<boolean> {
  try {
    const cur = await Location.getForegroundPermissionsAsync();
    if (cur.granted) return true;
    if (!cur.canAskAgain) return false;
    if (opts.auto && declinedThisSession) return false;
    const go = await askWithExplanation();
    if (!go) {
      declinedThisSession = true;
      return false;
    }
    const res = await Location.requestForegroundPermissionsAsync();
    return res.granted;
  } catch {
    return false;
  }
}

/** Mounted once at the app root. */
export function LocationConsentHost() {
  const [resolver, setResolver] = useState<Resolver | null>(null);

  useEffect(() => {
    show = (resolve) => setResolver(() => resolve);
    return () => {
      show = null;
    };
  }, []);

  const answer = (ok: boolean) => {
    resolver?.(ok);
    setResolver(null);
  };

  return (
    <Modal visible={resolver !== null} transparent animationType="fade" onRequestClose={() => answer(false)}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.icon}>📍</Text>
          <Text style={styles.title}>Location / Location ki ijazat</Text>
          <Text style={styles.body}>
            Servigic Pro uses your location to show nearby jobs, share your route with the customer while you are on the way, and record
            your position if you cancel because the customer was not available.
          </Text>
          <Text style={styles.body}>
            Servigic Pro aap ki location qareeb ki jobs dikhane, raste mein customer ko aap ka route dikhane, aur customer na milne par
            cancel karne ki soorat mein aap ki jagah record karne ke liye istemal karta hai.
          </Text>
          <Text style={styles.note}>Only while the app is open · Sirf jab app khuli ho</Text>
          <Pressable onPress={() => answer(true)} style={styles.primary} accessibilityRole="button">
            <Text style={styles.primaryText}>Continue · Jari rakhein</Text>
          </Pressable>
          <Pressable onPress={() => answer(false)} style={styles.secondary} accessibilityRole="button">
            <Text style={styles.secondaryText}>Not now · Abhi nahin</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", alignItems: "center", justifyContent: "center", padding: 22 },
  card: { width: "100%", maxWidth: 420, backgroundColor: colors.bgElevated, borderRadius: 20, borderWidth: 1, borderColor: colors.accentBorder, padding: 22 },
  icon: { fontSize: 34, textAlign: "center", marginBottom: 6 },
  title: { color: colors.text, fontSize: 19, fontWeight: "800", textAlign: "center", marginBottom: 12 },
  body: { color: colors.textSecondary, fontSize: 14.5, lineHeight: 21, marginBottom: 10 },
  note: { color: colors.textMuted, fontSize: 12.5, marginBottom: 16, textAlign: "center" },
  primary: { backgroundColor: colors.accent, borderRadius: 999, paddingVertical: 13, alignItems: "center" },
  primaryText: { color: colors.accentForeground, fontWeight: "800", fontSize: 15 },
  secondary: { paddingVertical: 12, alignItems: "center", marginTop: 6 },
  secondaryText: { color: colors.textMuted, fontWeight: "700", fontSize: 14.5 },
});
