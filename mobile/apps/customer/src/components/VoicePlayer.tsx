// Play button for a voice note. Nothing is downloaded until the user taps play (the player is created on the first tap).
// Shared verbatim by apps/customer and apps/pro.
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { colors } from "../lib/theme";
import { useT } from "../lib/i18n";

export function VoicePlayer({ url, seconds, compact = false }: { url: string; seconds?: number | null; compact?: boolean }) {
  const t = useT();
  const player = useRef<AudioPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(
    () => () => {
      player.current?.remove();
      player.current = null;
    },
    [],
  );

  function toggle() {
    try {
      if (!player.current) {
        setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
        const p = createAudioPlayer(url);
        p.addListener("playbackStatusUpdate", (s) => {
          setPlaying(s.playing);
          setPos(Math.floor(s.currentTime));
          if (s.didJustFinish) {
            p.seekTo(0).catch(() => {});
            setPlaying(false);
            setPos(0);
          }
        });
        player.current = p;
      }
      if (player.current.playing) player.current.pause();
      else player.current.play();
    } catch {
      setFailed(true);
    }
  }

  const total = seconds ?? 0;
  return (
    <Pressable onPress={toggle} style={[styles.box, compact && styles.compact]} accessibilityRole="button" accessibilityLabel={t("voice.play")}>
      <View style={styles.btn}>
        <Text style={styles.btnText}>{playing ? "❚❚" : "▶"}</Text>
      </View>
      <Text style={styles.label} numberOfLines={1}>
        {failed ? t("voice.playFailed") : `🎙️ ${t("voice.note")}${total ? ` · ${playing || pos ? `${pos}/` : ""}${total}s` : ""}`}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: colors.accentBorder, backgroundColor: colors.accentTint, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10, alignSelf: "flex-start" },
  compact: { paddingVertical: 5, paddingHorizontal: 8, borderRadius: 999 },
  btn: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  btnText: { color: colors.accentForeground, fontWeight: "900", fontSize: 12 },
  label: { color: colors.text, fontSize: 13, fontWeight: "700", flexShrink: 1 },
});
