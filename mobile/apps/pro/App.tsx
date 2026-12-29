import React, { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from "@expo-google-fonts/inter";
// Proper script fonts for Urdu (Nastaliq), Arabic and Hindi; the language picks one (see src/lib/globalFont.ts).
import { NotoNastaliqUrdu_400Regular } from "@expo-google-fonts/noto-nastaliq-urdu";
import { Cairo_400Regular } from "@expo-google-fonts/cairo";
import { NotoSansDevanagari_400Regular } from "@expo-google-fonts/noto-sans-devanagari";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "./src/lib/auth";
import { I18nProvider } from "./src/lib/i18n";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { UpdateGate } from "./src/components/AppNotices";
import * as api from "./src/lib/api";
import { runtimeTradeNames } from "./src/lib/status";
import { TermsGate } from "./src/components/TermsGate";
import { FaceGate } from "./src/components/FaceGate";
import { LocationConsentHost } from "./src/lib/locationConsent";
import { configureApiClient } from "./src/lib/api";
import { initAds } from "./src/lib/ads";
import { hasVoiceAsset, playVoiceAlert, voiceEventForPushType } from "./src/lib/voiceAlerts";

SplashScreen.preventAutoHideAsync().catch(() => {});

// Guarded: this runs before any component mounts, so a native-module issue
// here (e.g. notifications not fully provisioned yet) must never be able to
// take down the whole app before it even has a chance to render.
try {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      // A voice alert (new job, first bid, pro on the way ...) arriving while the app is open is spoken in-app, in
      // the user's language, instead of the system's channel sound - never both. Closed/background pushes still use
      // the channel sound (set on the per-language channel).
      const event = voiceEventForPushType(notification.request.content.data?.type);
      const spoken = event !== null && hasVoiceAsset(event);
      if (spoken && event) playVoiceAlert(event);
      return { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: !spoken, shouldSetBadge: false };
    },
  });
} catch (e) {
  console.warn("[push] setNotificationHandler failed", e);
}

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000";

// Configured at module load (not in an effect) so the first request fired by
// I18nProvider's geo-suggestion can't race ahead of it.
configureApiClient(API_URL);

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    NotoNastaliqUrdu_400Regular,
    Cairo_400Regular,
    NotoSansDevanagari_400Regular,
  });

  // Categories an admin created show up by their own name.
  useEffect(() => {
    api
      .getPublicTrades()
      .then(({ trades }) => trades.forEach((x) => x.trade.startsWith("CUSTOM_") && (runtimeTradeNames[x.trade] = x.name)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      // The default font is set by the i18n provider for the chosen language (src/lib/globalFont.ts).
      SplashScreen.hideAsync().catch(() => {});
      // Consent + SDK init; placements stay empty until this resolves true.
      initAds();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <I18nProvider>
        {/* Admin can require a newer app version (Admin > Settings) - old builds then show an update screen. */}
        <UpdateGate>
          <AuthProvider>
            <RootNavigator />
            <TermsGate />
            <FaceGate />
            <LocationConsentHost />
          </AuthProvider>
        </UpdateGate>
      </I18nProvider>
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}
