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
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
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
    // Render's free tier sleeps the API after ~15 idle minutes, and a cold
    // start takes 30-60s — longer than the app's fetch timeout. A tiny
    // keep-warm ping (well under the idle window) keeps the API hot so the
    // app feels instant instead of "Failed to fetch" on launch.
    private static final String WARM_URL = "https://flopram.onrender.com/api/health";
    private static final long WARM_INTERVAL_MS = 4 * 60 * 1000;
    private PowerManager.WakeLock wakeLock;
    private Handler warmHandler;
    private Runnable warmRunnable;
    // Current FGS mode ("data" | "call") and the real connection state pushed
    // from the WebView via the JS bridge, so the notice never lies.
    private volatile String currentMode = "data";
    private static volatile KeepAliveService instance;
    private static volatile String connectionState = null;

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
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

        String title;
        String text;
        if ("call".equals(mode)) {
            title = "Flopram call in progress";
            text = "Tap to return to your call";
        } else {
            // Reflect the REAL socket state pushed from the WebView
            // (setConnectionState), never a hardcoded claim.
            String state = connectionState;
            if ("connected".equals(state)) {
                title = "Flopram is connected";
                text = "Messages and calls stay live in the background";
            } else if ("connecting".equals(state)) {
                title = "Flopram is reconnecting...";
                text = "New messages arrive as soon as it connects";
            } else if ("offline".equals(state)) {
                title = "Flopram is offline";
                text = "Messages send automatically when you're back online";
            } else {
                title = "Flopram is active";
                text = "Messages and calls stay live in the background";
            }
        }
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(icon)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(pending)
            .setOngoing(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build();
    }

    /** Re-post the notification with current state (JS bridge entry). */
    private void refreshNotification() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            nm.notify(NOTIFICATION_ID, buildNotification(currentMode));
        } catch (Exception ignored) {}
    }

    private void startWarmPings() {
        if (warmHandler != null) return;
        warmHandler = new Handler(Looper.getMainLooper());
        warmRunnable = new Runnable() {
            @Override
            public void run() {
                warmHandler.postDelayed(this, WARM_INTERVAL_MS);
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            java.net.HttpURLConnection conn =
                                (java.net.HttpURLConnection) new java.net.URL(WARM_URL).openConnection();
                            conn.setConnectTimeout(8000);
                            conn.setReadTimeout(8000);
                            conn.setRequestMethod("GET");
                            conn.getResponseCode();
                            conn.disconnect();
                        } catch (Exception ignored) {}
                    }
                }).start();
            }
        };
        warmHandler.post(warmRunnable);
    }

    private void stopWarmPings() {
        if (warmHandler != null && warmRunnable != null) warmHandler.removeCallbacks(warmRunnable);
        warmHandler = null;
        warmRunnable = null;
    }

    /**
     * Called from the WebView (window.FlopramKeepAlive.setConnectionState)
     * whenever the socket actually connects / reconnects / drops, so the
     * foreground notice matches reality.
     */
    public static void setConnectionState(String state) {
        connectionState = state;
        KeepAliveService svc = instance;
        if (svc != null) svc.refreshNotification();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String mode = intent != null && intent.getStringExtra("mode") != null
            ? intent.getStringExtra("mode")
            : "data";
        currentMode = mode;
        startWarmPings();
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
        stopWarmPings();
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {}
        wakeLock = null;
        instance = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
`;

const MAIN_ACTIVITY_JAVA = `package __PACKAGE__;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;

import androidx.core.app.NotificationCompat;
// The compat Action.Builder accepts ONLY androidx.core.app.RemoteInput;
// the framework android.app.RemoteInput fails to compile here.
import androidx.core.app.RemoteInput;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // Singleton reference for ReplyReceiver -> JS dispatch.
    private static MainActivity instance;
    // Immersive state the WebView asked for. Android restores system bars
    // whenever the window loses and regains focus (notification shade,
    // permission dialogs, app switch), so we re-assert it in
    // onWindowFocusChanged - the exact reason the bars came back on-device.
    private static volatile boolean immersiveWanted = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        instance = this;
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().addJavascriptInterface(new KeepAliveBridge(), "FlopramKeepAlive");
            }
        } catch (Exception ignored) {}
        startKeepAlive("data");
    }

    @Override
    public void onDestroy() {
        instance = null;
        super.onDestroy();
    }

    public static MainActivity get() { return instance; }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && immersiveWanted) {
            applyImmersive(true);
        }
    }

    private void applyImmersive(boolean enabled) {
        try {
            android.view.View decor = getWindow().getDecorView();
            if (enabled) {
                if (Build.VERSION.SDK_INT >= 30) {
                    android.view.WindowInsetsController c = decor.getWindowInsetsController();
                    if (c != null) {
                        c.hide(android.view.WindowInsets.Type.systemBars());
                        c.setSystemBarsBehavior(
                            android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    }
                } else {
                    decor.setSystemUiVisibility(
                        android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | android.view.View.SYSTEM_UI_FLAG_FULLSCREEN
                        | android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
                }
            } else {
                if (Build.VERSION.SDK_INT >= 30) {
                    android.view.WindowInsetsController c = decor.getWindowInsetsController();
                    if (c != null) c.show(android.view.WindowInsets.Type.systemBars());
                } else {
                    decor.setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
                }
            }
        } catch (Exception ignored) {}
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

    /**
     * Posts a message notification with a direct-reply action (RemoteInput)
     * so the user can reply from the notification shade. The reply text
     * lands back in the WebView as a 'flopram:quick-reply' CustomEvent
     * (see ReplyReceiver) and the notification clears itself.
     */
    private void postQuickReplyNotification(String chatId, String title, String body) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                    != PackageManager.PERMISSION_GRANTED) {
                return; // no permission: never post silently
            }
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel("flopram-messages") == null) {
                NotificationChannel ch = new NotificationChannel(
                    "flopram-messages", "Messages", NotificationManager.IMPORTANCE_HIGH);
                ch.setDescription("New message alerts");
                nm.createNotificationChannel(ch);
            }
            int icon = getResources().getIdentifier("ic_stat_icon", "drawable", getPackageName());
            if (icon == 0) icon = android.R.drawable.stat_notify_sync;
            int id = ("flopram-msg-" + chatId).hashCode() & 0x7fffffff;

            Intent open = new Intent(this, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent openPending = PendingIntent.getActivity(this, id, open, flags);

            Intent reply = new Intent(this, ReplyReceiver.class);
            reply.setAction(ReplyReceiver.ACTION_REPLY);
            reply.putExtra(ReplyReceiver.EXTRA_CHAT_ID, chatId);
            reply.putExtra(ReplyReceiver.EXTRA_NOTIF_ID, id);
            PendingIntent replyPending = PendingIntent.getBroadcast(this, id, reply, flags);

            RemoteInput remoteInput = new RemoteInput.Builder(ReplyReceiver.KEY_REPLY)
                .setLabel("Reply")
                .build();
            NotificationCompat.Action replyAction =
                new NotificationCompat.Action.Builder(0, "Reply", replyPending)
                    .addRemoteInput(remoteInput)
                    .setAllowGeneratedReplies(false)
                    .build();

            Notification n = new NotificationCompat.Builder(this, "flopram-messages")
                .setSmallIcon(icon)
                .setContentTitle(title)
                .setContentText(body)
                .setContentIntent(openPending)
                .addAction(replyAction)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .build();
            nm.notify(id, n);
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
        public void setConnectionState(String state) {
            try {
                KeepAliveService.setConnectionState(state);
            } catch (Exception ignored) {}
        }

        /**
         * Immersive full-screen mode (hide the system nav/status bars) for
         * status viewing, calls and media. Sticky: a swipe reveals them
         * transiently, and focus changes re-assert it. False restores chrome.
         */
        @JavascriptInterface
        public void setImmersive(boolean enabled) {
            immersiveWanted = enabled;
            try {
                runOnUiThread(() -> applyImmersive(enabled));
            } catch (Exception ignored) {}
        }

        /** Shade notification with an inline reply box for this chat. */
        @JavascriptInterface
        public void notifyMessageNative(final String chatId, final String title, final String body) {
            try {
                runOnUiThread(() -> postQuickReplyNotification(chatId, title, body));
            } catch (Exception ignored) {}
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

const REPLY_RECEIVER_JAVA = `package __PACKAGE__;

import androidx.core.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import org.json.JSONObject;

/**
 * Receives direct replies typed into the notification shade (RemoteInput)
 * and forwards them into the WebView as a 'flopram:quick-reply'
 * CustomEvent, then cancels the notification. The WebView listener in
 * chat/page.tsx sends the message through the normal path.
 */
public class ReplyReceiver extends BroadcastReceiver {
    public static final String ACTION_REPLY = "__PACKAGE__.ACTION_REPLY";
    public static final String KEY_REPLY = "flopram_reply";
    public static final String EXTRA_CHAT_ID = "chatId";
    public static final String EXTRA_NOTIF_ID = "notifId";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION_REPLY.equals(intent.getAction())) return;
        final String chatId = intent.getStringExtra(EXTRA_CHAT_ID);
        final int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, -1);
        Bundle results = RemoteInput.getResultsFromIntent(intent);
        if (chatId == null || results == null) return;
        CharSequence typed = results.getCharSequence(KEY_REPLY);
        if (typed == null || typed.length() == 0) return;
        try {
            if (notifId >= 0) {
                android.app.NotificationManager nm =
                    (android.app.NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) nm.cancel(notifId);
            }
        } catch (Exception ignored) {}
        final MainActivity activity = MainActivity.get();
        if (activity == null) return; // app process killed: nothing to forward to
        final String safeText = JSONObject.quote(typed.toString());
        final String safeChat = JSONObject.quote(chatId);
        activity.runOnUiThread(() -> {
            try {
                activity.getBridge().getWebView().evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('flopram:quick-reply',{detail:{chatId:"
                        + safeChat + ",text:" + safeText + "}}));",
                    null);
            } catch (Exception ignored) {}
        });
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

  if (!s.includes("ReplyReceiver")) {
    const receiver = `        <receiver
            android:name=".ReplyReceiver"
            android:exported="false" />
`;
    s = s.replace("</application>", `${receiver}    </application>`);
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(manifest, s);
    console.log("[android-keepalive] manifest updated");
  }
}

/**
 * Synthesizes a short two-tone call ringtone (no asset dependency — a
 * chime: E5 then A5, soft attack/decay) as 16-bit PCM WAV into res/raw.
 * Android notification channels pick it up by raw resource name.
 */
function writeRingtone(root) {
  const rawDir = path.join(root, "app", "src", "main", "res", "raw");
  fs.mkdirSync(rawDir, { recursive: true });
  const target = path.join(rawDir, "flopram_ring.wav");
  const sampleRate = 22050;
  const notes = [
    { freq: 659.25, start: 0.0, dur: 0.30 }, // E5 "ding"
    { freq: 880.0, start: 0.26, dur: 0.60 }, // A5 "dong"
  ];
  const total = 1.0;
  const n = Math.floor(sampleRate * total);
  const mix = new Float64Array(n);
  for (const { freq, start, dur } of notes) {
    const s0 = Math.floor(start * sampleRate);
    const s1 = Math.min(n, Math.floor((start + dur) * sampleRate));
    for (let i = s0; i < s1; i++) {
      const t = (i - s0) / sampleRate;
      const rel = t / dur;
      const env = Math.min(1, rel * 14) * Math.pow(1 - rel, 1.8);
      const v = Math.sin(2 * Math.PI * freq * t) * 0.55
        + Math.sin(2 * Math.PI * freq * 2 * t) * 0.16;
      mix[i] += v * env;
    }
  }
  const dataSize = n * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, mix[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  fs.writeFileSync(target, buf);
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

    const receiverPath = path.join(pkgDir, "ReplyReceiver.java");
    fs.writeFileSync(receiverPath, REPLY_RECEIVER_JAVA.replace(/__PACKAGE__/g, pkg));

    writeRingtone(root);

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
        instance = this;
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().addJavascriptInterface(new KeepAliveBridge(), "FlopramKeepAlive");
            }
        } catch (Exception ignored) {}
        startKeepAlive("data");
    }

    public static MainActivity get() { return instance; }

    private static MainActivity instance;
    private static volatile boolean immersiveWanted = false;

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && immersiveWanted) applyImmersive(true);
    }

    private void applyImmersive(boolean enabled) {
        try {
            android.view.View decor = getWindow().getDecorView();
            if (enabled) {
                if (android.os.Build.VERSION.SDK_INT >= 30) {
                    android.view.WindowInsetsController c = decor.getWindowInsetsController();
                    if (c != null) {
                        c.hide(android.view.WindowInsets.Type.systemBars());
                        c.setSystemBarsBehavior(
                            android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    }
                } else {
                    decor.setSystemUiVisibility(
                        android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | android.view.View.SYSTEM_UI_FLAG_FULLSCREEN
                        | android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
                }
            } else {
                if (android.os.Build.VERSION.SDK_INT >= 30) {
                    android.view.WindowInsetsController c = decor.getWindowInsetsController();
                    if (c != null) c.show(android.view.WindowInsets.Type.systemBars());
                } else {
                    decor.setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
                }
            }
        } catch (Exception ignored) {}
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

    private void postQuickReplyNotification(String chatId, String title, String body) {
        try {
            android.app.NotificationManager nm =
                (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (android.os.Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                return;
            }
            int icon = getResources().getIdentifier("ic_stat_icon", "drawable", getPackageName());
            if (icon == 0) icon = android.R.drawable.stat_notify_sync;
            int id = ("flopram-msg-" + chatId).hashCode() & 0x7fffffff;
            int flags = android.app.PendingIntent.FLAG_UPDATE_CURRENT;
            if (android.os.Build.VERSION.SDK_INT >= 23) flags |= android.app.PendingIntent.FLAG_IMMUTABLE;

            android.content.Intent reply = new android.content.Intent(this, ReplyReceiver.class);
            reply.setAction(ReplyReceiver.ACTION_REPLY);
            reply.putExtra(ReplyReceiver.EXTRA_CHAT_ID, chatId);
            reply.putExtra(ReplyReceiver.EXTRA_NOTIF_ID, id);
            android.app.PendingIntent replyPending =
                android.app.PendingIntent.getBroadcast(this, id, reply, flags);

            androidx.core.app.RemoteInput remoteInput = new androidx.core.app.RemoteInput.Builder(ReplyReceiver.KEY_REPLY)
                .setLabel("Reply")
                .build();
            androidx.core.app.NotificationCompat.Action replyAction =
                new androidx.core.app.NotificationCompat.Action.Builder(0, "Reply", replyPending)
                    .addRemoteInput(remoteInput)
                    .setAllowGeneratedReplies(false)
                    .build();

            android.content.Intent open = new android.content.Intent(this, MainActivity.class);
            open.setFlags(android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP | android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP);
            android.app.PendingIntent openPending = android.app.PendingIntent.getActivity(this, id, open, flags);

            android.app.Notification n = new androidx.core.app.NotificationCompat.Builder(this, "flopram-messages")
                .setSmallIcon(icon)
                .setContentTitle(title)
                .setContentText(body)
                .setContentIntent(openPending)
                .addAction(replyAction)
                .setCategory(androidx.core.app.NotificationCompat.CATEGORY_MESSAGE)
                .setAutoCancel(true)
                .setPriority(androidx.core.app.NotificationCompat.PRIORITY_HIGH)
                .build();
            nm.notify(id, n);
        } catch (Exception ignored) {}
    }

    public class KeepAliveBridge {
        @android.webkit.JavascriptInterface
        public void start() { startKeepAlive("data"); }
        @android.webkit.JavascriptInterface
        public void startCallMode() { startKeepAlive("call"); }
        @android.webkit.JavascriptInterface
        public void setConnectionState(String state) {
            try { KeepAliveService.setConnectionState(state); } catch (Exception ignored) {}
        }
        @android.webkit.JavascriptInterface
        public void setImmersive(boolean enabled) {
            immersiveWanted = enabled;
            try { runOnUiThread(() -> applyImmersive(enabled)); } catch (Exception ignored) {}
        }
        @android.webkit.JavascriptInterface
        public void notifyMessageNative(final String chatId, final String title, final String body) {
            try { runOnUiThread(() -> postQuickReplyNotification(chatId, title, body)); } catch (Exception ignored) {}
        }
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
