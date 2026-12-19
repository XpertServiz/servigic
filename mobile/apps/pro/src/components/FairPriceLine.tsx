// "Karachi mein aam qeemat: Rs 800 - 1,500" + "Sirf andaza hai..." (fair price guide). A guide only, never a limit.
// Shared verbatim by apps/customer and apps/pro.
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import type { FairRange } from "../lib/api";
import { colors } from "../lib/theme";
import { useT } from "../lib/i18n";

const rs = (n: number) => `Rs ${n.toLocaleString("en-US")}`;

export function FairPriceLine({ range }: { range: FairRange | null | undefined }) {
  const t = useT();
  if (!range) return null;
  return (
    <View style={styles.box}>
      <Text style={styles.main}>💡 {t("price.usual", { city: range.city, min: rs(range.min), max: rs(range.max).replace("Rs ", "") })}</Text>
      <Text style={styles.sub}>{t("price.onlyGuide")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.bgElevated, borderRadius: 12, padding: 10, marginBottom: 14 },
  main: { color: colors.text, fontSize: 13, fontWeight: "700" },
  sub: { color: colors.textMuted, fontSize: 11.5, marginTop: 3 },
});
