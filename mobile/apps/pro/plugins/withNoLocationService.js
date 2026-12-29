// expo-location's own manifest declares a location foreground service (LocationTaskService) for background tracking.
// Servigic Pro only uses location while the app is open and never starts that service, so it is removed from the
// final manifest (Play then sees no location foreground service). FOREGROUND_SERVICE itself is blocked in app.json.
const { withAndroidManifest } = require("expo/config-plugins");

const SERVICE = "expo.modules.location.services.LocationTaskService";

module.exports = function withNoLocationService(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$ = { ...manifest.$, "xmlns:tools": "http://schemas.android.com/tools" };
    const app = manifest.application?.[0];
    if (app) {
      app.service = (app.service ?? []).filter((s) => s.$?.["android:name"] !== SERVICE);
      app.service.push({ $: { "android:name": SERVICE, "tools:node": "remove" } });
    }
    return cfg;
  });
};
