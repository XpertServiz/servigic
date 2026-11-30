// The small reassurance rows of the sign-in screen: four trade icons in gold rings (above the form) and Safe / Fast / Reliable
// badges (below it), plus the line-art skyline of Pakistan at the very bottom.
import React, { useEffect, useState } from "react";
import * as api from "../lib/api";
import { Image, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { colors } from "../lib/theme";
import { useI18n, useT } from "../lib/i18n";

const G = colors.accent;
const sp = { stroke: G, strokeWidth: 1.8, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

function Glyph({ name }: { name: "ac" | "bolt" | "tap" | "broom" | "tools" | "saw" | "sun" | "washer" | "battery" | "flame" | "shield" | "clock" | "medal" }) {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24">
      {name === "ac" && (<><Rect x={3} y={6} width={18} height={8} rx={2} {...sp} /><Path d="M7 17c0 1.5-1 2-1 3M12 17c0 1.5-1 2-1 3M17 17c0 1.5-1 2-1 3" {...sp} /></>)}
      {name === "bolt" && <Path d="M13 2L5 14h6l-1 8 8-12h-6z" {...sp} />}
      {name === "tap" && (<><Path d="M4 9h9a3 3 0 013 3v1M8 9V6h4M16 13v2" {...sp} /><Path d="M16 19c-1 0-1.5-.8-1.2-1.6.2-.5.8-1.4 1.2-2 .4.6 1 1.5 1.2 2 .3.8-.2 1.6-1.2 1.6z" {...sp} /></>)}
      {name === "broom" && (<><Path d="M14 3l-4 8" {...sp} /><Path d="M7 11h6l2 4-3 6H6l-1-6z" {...sp} /></>)}
      {name === "tools" && (<><Path d="M5 19L14 10" {...sp} /><Path d="M14.5 5.5a3.5 3.5 0 004.5 4.5l-1.5-.5-1.5 1.5-.5-1.5-1.5-.5z" {...sp} /><Path d="M10 6L6 10l-2-2 2-3z M13 15l5 5" {...sp} /></>)}
      {name === "saw" && (<><Path d="M3 17L16 4l4 4-13 13z" {...sp} /><Path d="M6 17l1.5-.5M9 14l1.5-.5M12 11l1.5-.5" {...sp} /></>)}
      {name === "sun" && (<><Circle cx={12} cy={12} r={4} {...sp} /><Path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" {...sp} /></>)}
      {name === "washer" && (<><Rect x={5} y={3} width={14} height={18} rx={2} {...sp} /><Circle cx={12} cy={14} r={4} {...sp} /><Path d="M8 6.5h3" {...sp} /></>)}
      {name === "battery" && (<><Rect x={3} y={7} width={16} height={11} rx={2} {...sp} /><Path d="M21 11v3M11.5 9.5L9 13h4l-2.5 3.5" {...sp} /></>)}
      {name === "flame" && <Path d="M12 3c1 4 6 6 6 11a6 6 0 01-12 0c0-3 2-4 2.5-6 1.5 1 2 2.500 2 3.5C12 10 13 7 12 3z" {...sp} />}
      {name === "shield" && (<><Path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" {...sp} /><Path d="M8.5 12l2.5 2.5L15.5 10" {...sp} /></>)}
      {name === "clock" && (<><Circle cx={12} cy={13} r={7} {...sp} /><Path d="M12 9v4l2 2M10 3h4" {...sp} /></>)}
      {name === "medal" && (<><Circle cx={12} cy={10} r={5} {...sp} /><Path d="M9 15l-1.5 6L12 19l4.5 2L15 15" {...sp} /></>)}
    </Svg>
  );
}

const Ring = ({ children }: { children: React.ReactNode }) => <View style={styles.ring}>{children}</View>;

// Which icon stands for a trade, and the order we prefer when more than four are switched on.
const ICON_OF = { ELECTRICIAN: "bolt", PLUMBER: "tap", AC_TECHNICIAN: "ac", CARPENTER: "saw", CLEANER: "broom", SOLAR_INSTALLER: "sun", APPLIANCE_REPAIR: "washer", UPS_REPAIR: "battery", GEYSER_SERVICE: "flame" } as const;
type RingTrade = keyof typeof ICON_OF;
const ORDER: RingTrade[] = ["ELECTRICIAN", "PLUMBER", "AC_TECHNICIAN", "CARPENTER", "CARPENTER", "SOLAR_INSTALLER", "APPLIANCE_REPAIR", "GEYSER_SERVICE", "UPS_REPAIR", "CLEANER", "AC_TECHNICIAN"];

/** Four gold rings: only trades the admin has switched on for the country on screen. */
export function AuthTradeRow({ country }: { country: string }) {
  const { td } = useI18n();
  const [on, setOn] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    api
      .getPublicTrades(country, country === "PK" ? "Karachi" : undefined)
      .then(({ trades }) => live && setOn(trades.map((x) => x.trade)))
      .catch(() => live && setOn(["ELECTRICIAN", "PLUMBER", "CARPENTER", "APPLIANCE_REPAIR"]));
    return () => {
      live = false;
    };
  }, [country]);
  const items = Array.from(new Set(ORDER)).filter((x) => on?.includes(x)).slice(0, 4);
  return (
    <View style={[styles.row, { minHeight: 70, justifyContent: "space-around" }]}>
      {items.map((x) => (
        <View key={x} style={styles.item}>
          <Ring><Glyph name={ICON_OF[x]} /></Ring>
          <Text style={styles.label} numberOfLines={1}>{td(`trade.${x}`) ?? x}</Text>
        </View>
      ))}
    </View>
  );
}

export function AuthBadgeRow() {
  const t = useT();
  const items = [["shield", t("auth.badgeSafe")], ["clock", t("auth.badgeFast")], ["medal", t("auth.badgeReliable")]] as const;
  return (
    <View style={[styles.row, { gap: 14, justifyContent: "center" }]}>
      {items.map(([g, label]) => (
        <View key={g} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <View style={styles.small}><Glyph name={g} /></View>
          <Text style={styles.badge}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Line-art skyline of the country (Pakistan today); other countries show nothing until their artwork is added. */
export function AuthSkyline({ country }: { country: string }) {
  if (country.toUpperCase() !== "PK") return null;
  return <Image source={require("../../assets/auth/hero/skyline_pk.png")} style={styles.sky} resizeMode="contain" />;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", marginVertical: 14 },
  item: { alignItems: "center", width: 74 },
  ring: { width: 50, height: 50, borderRadius: 25, borderWidth: 1.5, borderColor: G, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(245,166,35,0.08)" },
  small: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: "rgba(245,166,35,0.6)", alignItems: "center", justifyContent: "center", transform: [{ scale: 0.8 }] },
  label: { color: colors.textSecondary, fontSize: 11, marginTop: 5 },
  badge: { color: colors.text, fontSize: 15, fontWeight: "600" },
  sky: { width: "100%", height: 80, marginTop: 14, opacity: 0.9 },
});
