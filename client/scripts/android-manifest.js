#!/usr/bin/env node
/**
 * Declare the native permissions the app actually needs.
 * Runs in CI after `cap add android` (android/ is gitignored and
 * regenerated every build). Without these, voice notes, calls, the QR
 * scanner and vibration fail silently at the OS level on real devices.
 * Never fails the build: worst case the previous manifest stands.
 */
const fs = require("fs");
const path = require("path");

const PERMISSIONS = [
  "android.permission.INTERNET",
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
  "android.permission.READ_CONTACTS",
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.VIBRATE",
  "android.permission.BLUETOOTH_CONNECT",
  "android.permission.REQUEST_INSTALL_PACKAGES",
];

const FEATURES = [
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  '<uses-feature android:name="android.hardware.camera.any" android:required="false" />',
  '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
];

async function main() {
  try {
    const manifest = path.join(
      __dirname, "..", "android", "app", "src", "main", "AndroidManifest.xml"
    );
    if (!fs.existsSync(manifest)) {
      console.warn("[android-manifest] manifest missing (cap add not run?), skipping");
      return;
    }
    let s = fs.readFileSync(manifest, "utf8");
    if (!s.includes("<application")) {
      console.warn("[android-manifest] unexpected manifest shape, skipping");
      return;
    }

    let changed = false;

    const shareTarget = `
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
                <data android:mimeType="image/*" />
                <data android:mimeType="video/*" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND_MULTIPLE" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />
                <data android:mimeType="video/*" />
            </intent-filter>`;

    if (!s.includes("android.intent.action.SEND")) {
      s = s.replace(
        "</activity>",
        `${shareTarget}\n        </activity>`
      );
      changed = true;
    }

    for (const p of PERMISSIONS) {
      if (!s.includes(p)) {
        s = s.replace(
          "<application",
          `    <uses-permission android:name="${p}" />\n    <application`
        );
        changed = true;
      }
    }
    for (const f of FEATURES) {
      const name = f.match(/android:name="([^"]+)"/)[1];
      if (!s.includes(name)) {
        s = s.replace("<application", `    ${f}\n    <application`);
        changed = true;
      }
    }
    if (!changed) {
      console.log("[android-manifest] permissions already present");
      return;
    }
    fs.writeFileSync(manifest, s);
    console.log(`[android-manifest] declared ${PERMISSIONS.map((permission) => permission.replace("android.permission.", "")).join(", ")}`);
  } catch (e) {
    console.warn("[android-manifest] failed (previous manifest kept):", e && e.message);
  }
}

main();
