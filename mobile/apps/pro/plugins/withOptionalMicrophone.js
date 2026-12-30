// RECORD_AUDIO makes Google Play assume the app needs a microphone, which hides it from phones and tablets that
// don't report one. The voice note is optional, so the microphone is declared not required (no new permission).
const { withAndroidManifest } = require("expo/config-plugins");

const FEATURE = "android.hardware.microphone";

module.exports = function withOptionalMicrophone(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest["uses-feature"] = (manifest["uses-feature"] ?? []).filter((f) => f.$?.["android:name"] !== FEATURE);
    manifest["uses-feature"].push({ $: { "android:name": FEATURE, "android:required": "false" } });
    return cfg;
  });
};
