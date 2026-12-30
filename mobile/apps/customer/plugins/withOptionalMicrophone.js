// RECORD_AUDIO and CAMERA make Google Play assume the app needs a microphone and a camera (with autofocus), which hides it
// from phones and tablets that don't report one. In the Customer app the voice note is optional and every photo can also
// come from the gallery, so these are declared not required (no new permission).
const { withAndroidManifest } = require("expo/config-plugins");

const FEATURES = ["android.hardware.microphone", "android.hardware.camera", "android.hardware.camera.autofocus"];

module.exports = function withOptionalMicrophone(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest["uses-feature"] = (manifest["uses-feature"] ?? []).filter((f) => !FEATURES.includes(f.$?.["android:name"]));
    for (const name of FEATURES) manifest["uses-feature"].push({ $: { "android:name": name, "android:required": "false" } });
    return cfg;
  });
};
