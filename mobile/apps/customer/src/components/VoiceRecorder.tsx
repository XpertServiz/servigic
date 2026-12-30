// "Tap and speak": a voice note about the problem (max 60 s). Tap to start, tap to stop (it stops by itself at 60 s), then
// play it back, record again or delete it. The microphone permission is asked only when the button is tapped, after a short
// explanation; if it is refused the customer just types instead. The file (m4a/AAC, mono, 48 kbps: about 360 KB a minute)
// is uploaded as soon as the recording ends, so posting is quick.
import React, { useEffect, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import {
  RecordingPresets,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from "expo-audio";
import * as api from "../lib/api";
import { colors } from "../lib/theme";
import { useT } from "../lib/i18n";
import { VoicePlayer } from "./VoicePlayer";

const MAX_SECONDS = 60;
const OPTIONS: RecordingOptions = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, sampleRate: 22050, bitRate: 48000 };

export type VoiceValue = { url: string; seconds: number; localUri: string } | null;

/** `texts`: other wording for the permission explanation, the "refused" line and the warning (the Pro app's bid voice note). */
export type VoiceTexts = { permBody?: string; denied?: string; warn?: string };

// Shared verbatim by apps/customer and apps/pro.
export function VoiceRecorder({ value, onChange, label, texts }: { value: VoiceValue; onChange: (v: VoiceValue) => void; label?: string; texts?: VoiceTexts }) {
  const t = useT();
  const recorder = useAudioRecorder(OPTIONS);
  const state = useAudioRecorderState(recorder, 250);
  const [phase, setPhase] = useState<"idle" | "recording" | "uploading">("idle");
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stopping = useRef(false);
  const seconds = Math.min(MAX_SECONDS, Math.floor(state.durationMillis / 1000));

  async function stop() {
    if (stopping.current) return;
    stopping.current = true;
    try {
      const secs = Math.max(1, Math.min(MAX_SECONDS, Math.round(recorder.getStatus().durationMillis / 1000)));
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      const uri = recorder.uri;
      if (!uri) throw new Error(t("voice.failed"));
      setPhase("uploading");
      const url = await api.uploadVoice(uri);
      onChange({ url, seconds: secs, localUri: uri });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("voice.failed"));
    } finally {
      setPhase("idle");
      stopping.current = false;
    }
  }

  // Stops by itself at 60 seconds.
  useEffect(() => {
    if (phase === "recording" && state.durationMillis >= MAX_SECONDS * 1000) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, state.durationMillis]);

  async function ensurePermission(): Promise<boolean> {
    const current = await getRecordingPermissionsAsync().catch(() => null);
    if (current?.granted) return true;
    const go = await new Promise<boolean>((resolve) =>
      Alert.alert(t("voice.permTitle"), texts?.permBody ?? t("voice.permBody"), [
        { text: t("common.cancel"), style: "cancel", onPress: () => resolve(false) },
        { text: t("voice.permAllow"), onPress: () => resolve(true) },
      ]),
    );
    if (!go) return false;
    const res = await requestRecordingPermissionsAsync().catch(() => null);
    return Boolean(res?.granted);
  }

  async function start() {
    setError(null);
    if (!(await ensurePermission())) {
      setDenied(true);
      return;
    }
    setDenied(false);
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setPhase("recording");
    } catch {
      // No microphone (or it can't be opened): a short message; the voice note is optional, so the form still works.
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      setError(t("voice.noMic"));
    }
  }

  if (value) {
    return (
      <View style={styles.wrap}>
        <VoicePlayer url={value.localUri} seconds={value.seconds} />
        <View style={styles.row}>
          <Pressable onPress={() => onChange(null)} style={styles.small} accessibilityRole="button">
            <Text style={styles.smallText}>🗑 {t("voice.delete")}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              onChange(null);
              start();
            }}
            style={styles.small}
            accessibilityRole="button"
          >
            <Text style={styles.smallText}>🔁 {t("voice.again")}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const recording = phase === "recording";
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={recording ? stop : start}
        disabled={phase === "uploading"}
        style={[styles.mic, recording && styles.micOn]}
        accessibilityRole="button"
        accessibilityLabel={recording ? t("voice.stop") : t("voice.tap")}
      >
        <Text style={styles.micIcon}>{recording ? "⏹" : "🎙️"}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.micTitle}>{phase === "uploading" ? t("voice.saving") : recording ? t("voice.recording", { s: seconds, max: MAX_SECONDS }) : t("voice.tap")}</Text>
          {!recording && phase !== "uploading" && <Text style={styles.micSub}>{label ?? t("voice.hint")}</Text>}
          {recording && (
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${(seconds / MAX_SECONDS) * 100}%` }]} />
            </View>
          )}
        </View>
      </Pressable>
      {/* Phone numbers and addresses must not be spoken: pros get them only once an offer is accepted (pros can report it). */}
      <Text style={[styles.warn, recording && { color: colors.dangerSoft }]}>⚠️ {texts?.warn ?? t("voice.noContact")}</Text>
      {denied && <Text style={styles.note}>{texts?.denied ?? t("voice.denied")}</Text>}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: "row", gap: 10 },
  mic: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: colors.accentBorder, backgroundColor: colors.bgElevated, borderRadius: 14, padding: 12 },
  micOn: { borderColor: colors.danger, backgroundColor: "rgba(226,87,76,0.10)" },
  micIcon: { fontSize: 24 },
  micTitle: { color: colors.text, fontWeight: "800", fontSize: 14 },
  micSub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  bar: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.12)", marginTop: 6, overflow: "hidden" },
  barFill: { height: 4, backgroundColor: colors.danger },
  small: { borderWidth: 1, borderColor: colors.borderSoft, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
  smallText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700" },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  warn: { color: colors.accent, fontSize: 12, lineHeight: 17, fontWeight: "700" },
  error: { color: colors.dangerSoft, fontSize: 12 },
});
