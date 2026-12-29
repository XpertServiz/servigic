// Play button for a voice note. Nothing is downloaded until the user taps play (the player is created on the first tap).
// Shared verbatim by apps/customer and apps/pro.
// It plays once and stops: at the end, when another voice note starts, when the screen is left and when the app goes to
// the background. (On Android a finished player that is sought back to 0 starts again by itself unless it is paused
// first, which made notes repeat endlessly.)
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { colors } from "../lib/theme";
import { useT } from "../lib/i18n";

// Only one voice note plays at a time, anywhere in the app.
let active: AudioPlayer | null = null;

function stop(p: AudioPlayer | null) {
  if (!p) return;
  try {
    p.pause();
    p.seekTo(0).catch(() => {});
  } catch {
    // already released
  }
  if (active === p) active = null;
}

export function VoicePlayer({ url, seconds, compact = false }: { url: string; seconds?: number | null; compact?: boolean }) {
  const t = useT();
  const player = useRef<AudioPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [failed, setFailed] = useState(false);

  const halt = useCallback(() => {
    stop(player.current);
    setPlaying(false);
    setPos(0);
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s !== "active" && halt());
    return () => {
      sub.remove();
      const p = player.current;
      player.current = null;
      if (p) {
        stop(p);
        p.remove();
      }
    };
  }, [halt]);

  // Leaving the screen (a new step opens on top, or going back) stops the note.
  useFocusEffect(useCallback(() => () => halt(), [halt]));

  function toggle() {
    try {
      if (!player.current) {
        setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
        const p = createAudioPlayer(url);
        p.loop = false;
        p.addListener("playbackStatusUpdate", (s) => {
          if (s.didJustFinish) {
            stop(p);
            setPlaying(false);
            setPos(0);
            return;
          }
          setPlaying(s.playing);
          setPos(Math.floor(s.currentTime));
        });
        player.current = p;
      }
      const p = player.current;
      if (p.playing) {
        halt();
      } else {
        if (active && active !== p) stop(active);
        active = p;
        p.play();
      }
    } catch {
      setFailed(true);
    }
  }

  const total = seconds ?? 0;
  return (
    <Pressable onPress={toggle} style={[styles.box, compact && styles.compact]} accessibilityRole="button" accessibilityLabel={t("voice.play")}>
      <View style={styles.btn}>
        <Text style={styles.btnText}>{playing ? "■" : "▶"}</Text>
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
