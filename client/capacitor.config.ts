import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: process.env.FLOPRAM_ADMIN_APP === 'true' ? 'com.flopram.admin' : 'com.flopram.app',
  appName: process.env.FLOPRAM_ADMIN_APP === 'true' ? 'Flopram Admin' : 'Flopram',
  webDir: 'out',
  // Production APK/IPA bundles are self-contained (out/); no live server.
  // Keeping server.url here would make every launch require Vercel and
  // show the landing page before /chat. So we ship fully offline.
  server: undefined,
  plugins: {
    // Deliberately OFF: when enabled, Capacitor patches window.fetch/XHR
    // to run through the native OkHttp stack, whose DNS/TLS/proxy behavior
    // differs from the WebView and produced "Unable to resolve host"
    // failures on real devices. With it off, the app uses Chromium
    // networking — identical to the mobile browser, where everything works.
    // Auth uses headers + localStorage (no cookies), so nothing needs it.
    CapacitorHttp: {
      enabled: false,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_icon',
      iconColor: '#16a34a',
    },
    App: {
      launchUrl: process.env.FLOPRAM_ADMIN_APP === 'true' ? '/admin' : '/chat',
    },
  },
  ios: {
    scheme: 'flopram',
    scrollEnabled: false,
    limitsNavBarToVisibleBounds: true,
    contentInset: 'automatic',
    allowsLinkPreview: false,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#050508',
      appendUserAgent: 'Flopram',
    permissions: [
      'INTERNET',
      'CAMERA',
      'RECORD_AUDIO',
      'READ_CONTACTS',
      'POST_NOTIFICATIONS',
      'VIBRATE',
    ],
  },
};

export default config;