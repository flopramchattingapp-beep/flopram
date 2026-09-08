import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.flopram.app',
  appName: 'Flopram',
  webDir: 'out',
  // Production APK/IPA bundles are self-contained (out/); no live server.
  // Keeping server.url here would make every launch require Vercel and
  // show the landing page before /chat. So we ship fully offline.
  server: undefined,
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_icon',
      iconColor: '#16a34a',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    Contacts: {
      enabled: true,
    },
    BackgroundTask: {
      enabled: true,
    },
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#050508',
      showSpinner: false,
    },
    StatusBar: {
      style: 'dark',
      backgroundColor: '#050508',
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
    App: {
      launchUrl: '/chat',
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
      overrideUserAgent: 'Flopram/3.4.3',
    permissions: [
      'INTERNET',
      'CAMERA',
      'RECORD_AUDIO',
      'READ_CONTACTS',
      'POST_NOTIFICATIONS',
      'VIBRATE',
      'WAKE_LOCK',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      'FOREGROUND_SERVICE_CAMERA',
      'FOREGROUND_SERVICE_MICROPHONE',
    ],
  },
};

export default config;