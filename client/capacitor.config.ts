import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.flopram.app",
  appName: "Flopram",
  webDir: "out",
  // For dev with live server (no store, direct APK):
  // server: { url: "https://your-api.onrender.com", cleartext: true },
  // For production static export: use out/ + server url
  server: {
    url: process.env.CAPACITOR_SERVER_URL || undefined,
    cleartext: true,
  },
  plugins: {
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
