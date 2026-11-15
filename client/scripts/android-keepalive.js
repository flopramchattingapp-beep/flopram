#!/usr/bin/env node
/**
 * No-Firebase background keepalive for the Android shell.
 *
 * Runs in CI after `npx cap add android` / `npm run android:manifest`
 * (android/ is gitignored and regenerated each build). It:
 *   1. writes a small foreground service (data-sync; mic/camera mode for calls)
 *   2. starts it from MainActivity and exposes window.FlopramKeepAlive
 *   3. declares the FGS permissions + service in AndroidManifest.xml
 *
 * With the process alive the existing Socket.IO connection keeps receiving
 * message/call events, so local notifications and WebRTC calls work while
 * the app is backgrounded — without Firebase. A force-stopped app still
 * needs to be relaunched; that is an Android platform limit.
 *
 * Never fails the build: on any error the previous native sources stand.
 */
const fs = require("fs");
const path = require("path");

function readAppId() {
  try {
    const cfg = fs.readFileSync(path.join(__dirname, "..", "capacitor.config.ts"), "utf8");
    const m = cfg.match(/appId:\s*['"]([^'"]+)['"]/);
    if (m) return m[1];
  } catch {}
  return "com.flopram.app";
}

const PERMISSIONS = [
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
  "android.permission.FOREGROUND_SERVICE_MICROPHONE",
  "android.permission.FOREGROUND_SERVICE_CAMERA",
  "android.permission.WAKE_LOCK",
];

const SERVICE_JAVA = `package __PACKAGE__;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;

/**
 * Keeps the Flopram process (WebSocket + WebRTC) alive in the background.
 * This is the Firebase-free notification/call path: events arrive over the
 * existing socket and the WebView raises local notifications.
 */
public class KeepAliveService extends Service {
    private static final String CHANNEL_ID = "flopram_keepalive";
    private static final int NOTIFICATION_ID = 4107;
    private PowerManager.WakeLock wakeLock;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Flopram::KeepAlive");
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire();
            }
        } catch (Exception ignored) {}
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Connection",
                NotificationManager.IMPORTANCE_MIN
            );
            channel.setDescription("Keeps messages and calls connected in the background");
            channel.setShowBadge(false);
            nm.createNotificationChannel(channel);
        } catch (Exception ignored) {}
    }

    private Notification buildNotification(String mode) {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pending = PendingIntent.getActivity(this, 0, open, flags);

        int icon = getResources().getIdentifier("ic_stat_icon", "drawable", getPackageName());
        if (icon == 0) icon = android.R.drawable.stat_notify_sync;

        boolean inCall = "call".equals(mode);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(icon)
            .setContentTitle(inCall ? "Flopram call in progress" : "Flopram is connected")
            .setContentText(inCall
                ? "Tap to return to your call"
                : "Messages and calls stay live in the background")
            .setContentIntent(pending)
            .setOngoing(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String mode = intent != null && intent.getStringExtra("mode") != null
            ? intent.getStringExtra("mode")
            : "data";
        Notification notification = buildNotification(mode);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                int type = ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
                if ("call".equals(mode)) {
                    // Android 14 rejects mic/camera FGS types without the
                    // matching runtime permission; fall back to dataSync.
                    boolean micAllowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.M
                        || checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                            == android.content.pm.PackageManager.PERMISSION_GRANTED;
                    boolean cameraAllowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.M
                        || checkSelfPermission(android.Manifest.permission.CAMERA)
                            == android.content.pm.PackageManager.PERMISSION_GRANTED;
                    if (micAllowed) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
                    if (cameraAllowed) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA;
                }
                startForeground(NOTIFICATION_ID, notification, type);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception ignored) {
            try {
                startForeground(NOTIFICATION_ID, notification);
            } catch (Exception ignoredToo) {}
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {}
        wakeLock = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
`;

const MAIN_ACTIVITY_JAVA = `package __PACKAGE__;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().addJavascriptInterface(new KeepAliveBridge(), "FlopramKeepAlive");
            }
        } catch (Exception ignored) {}
        startKeepAlive("data");
    }

    private void startKeepAlive(String mode) {
        try {
            Intent intent = new Intent(this, KeepAliveService.class);
            intent.putExtra("mode", mode);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent);
            } else {
                startService(intent);
            }
        } catch (Exception ignored) {}
    }

    public class KeepAliveBridge {
        @JavascriptInterface
        public void start() {
            startKeepAlive("data");
        }

        @JavascriptInterface
        public void startCallMode() {
            startKeepAlive("call");
        }

        @JavascriptInterface
        public void stop() {
            try {
                stopService(new Intent(MainActivity.this, KeepAliveService.class));
            } catch (Exception ignored) {}
        }
    }
}
`;

function injectManifest(root) {
  const manifest = path.join(root, "app", "src", "main", "AndroidManifest.xml");
  if (!fs.existsSync(manifest)) {
    console.warn("[android-keepalive] manifest missing, skipping");
    return;
  }
  let s = fs.readFileSync(manifest, "utf8");
  let changed = false;

  for (const p of PERMISSIONS) {
    if (!s.includes(p)) {
      s = s.replace("<application", `    <uses-permission android:name="${p}" />\n    <application`);
      changed = true;
    }
  }

  if (!s.includes("KeepAliveService")) {
    const service = `        <service
            android:name=".KeepAliveService"
            android:exported="false"
            android:stopWithTask="false"
            android:foregroundServiceType="dataSync|microphone|camera" />
`;
    s = s.replace("</application>", `${service}    </application>`);
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(manifest, s);
    console.log("[android-keepalive] manifest updated");
  }
}

async function main() {
  try {
    const root = path.join(__dirname, "..", "android");
    if (!fs.existsSync(root)) {
      console.warn("[android-keepalive] android/ missing (cap add not run?), skipping");
      return;
    }
    const appId = readAppId();
    const pkg = appId.replace(/-/g, "_");
    const pkgDir = path.join(root, "app", "src", "main", "java", ...pkg.split("."));
    fs.mkdirSync(pkgDir, { recursive: true });

    const servicePath = path.join(pkgDir, "KeepAliveService.java");
    fs.writeFileSync(servicePath, SERVICE_JAVA.replace(/__PACKAGE__/g, pkg));

    const activityPath = path.join(pkgDir, "MainActivity.java");
    if (!fs.existsSync(activityPath)) {
      fs.writeFileSync(activityPath, MAIN_ACTIVITY_JAVA.replace(/__PACKAGE__/g, pkg));
    } else {
      const current = fs.readFileSync(activityPath, "utf8");
      if (current.includes("FlopramKeepAlive")) {
        // Already patched (cap sync keeps files between local runs).
      } else if (/public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{\s*\}/.test(current)) {
        // Stock generated stub: safe to replace wholesale.
        fs.writeFileSync(activityPath, MAIN_ACTIVITY_JAVA.replace(/__PACKAGE__/g, pkg));
      } else {
        // Custom MainActivity: add the bridge and kickoff without destroying work.
        let patched = current;
        if (!patched.includes("import android.os.Bundle;")) {
          patched = patched.replace("import com.getcapacitor.BridgeActivity;", "import android.os.Bundle;\nimport com.getcapacitor.BridgeActivity;");
        }
        if (!patched.includes("KeepAliveBridge")) {
          patched = patched.replace(
            /}\s*$/,
            `
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().addJavascriptInterface(new KeepAliveBridge(), "FlopramKeepAlive");
            }
        } catch (Exception ignored) {}
        startKeepAlive("data");
    }

    private void startKeepAlive(String mode) {
        try {
            android.content.Intent intent = new android.content.Intent(this, KeepAliveService.class);
            intent.putExtra("mode", mode);
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                startForegroundService(intent);
            } else {
                startService(intent);
            }
        } catch (Exception ignored) {}
    }

    public class KeepAliveBridge {
        @android.webkit.JavascriptInterface
        public void start() { startKeepAlive("data"); }
        @android.webkit.JavascriptInterface
        public void startCallMode() { startKeepAlive("call"); }
        @android.webkit.JavascriptInterface
        public void stop() {
            try {
                stopService(new android.content.Intent(MainActivity.this, KeepAliveService.class));
            } catch (Exception ignored) {}
        }
    }
}
`
          );
        }
        fs.writeFileSync(activityPath, patched);
      }
    }

    injectManifest(root);
    console.log(`[android-keepalive] service installed for ${appId}`);
  } catch (e) {
    console.warn("[android-keepalive] failed (previous native sources kept):", e && e.message);
  }
}

main();
