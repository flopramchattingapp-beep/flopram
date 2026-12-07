# Native Android push and network setup

## Firebase Cloud Messaging

The Android app uses Firebase project `flopram-cd259` and package `com.flopram.app`. The native client registers its FCM token with the authenticated API at `POST /api/push/device`. The API stores one token per installation in `PushDevice` and sends data-only FCM messages using the HTTP v1 API.

Before native push delivery can work in production:

1. In the Firebase project, enable the **Firebase Cloud Messaging API**.
2. Create a service account for the same Firebase/Google Cloud project with permission to send Firebase Cloud Messaging messages.
3. Generate a JSON key for that service account.
4. In the backend hosting dashboard, add the entire JSON document as a protected secret named `FIREBASE_SERVICE_ACCOUNT_JSON`.
5. Never commit that JSON key to Git, include it in the APK, or paste it into chat.
6. Deploy the backend schema before running the server version that uses the `PushDevice` table. The repository's Render build command runs `npx prisma db push`; if deploying outside that blueprint, apply the Prisma schema using your normal database migration procedure.

The backend derives short-lived OAuth access tokens from this service-account secret. No long-lived server key is placed in the Android app. If the secret is absent, browser Web Push continues to work, but native FCM delivery is skipped and logged.

## DNS resilience on Android

Native OkHttp, Socket.IO and Coil requests use Google DNS-over-HTTPS inside the Flopram process. This is an app-scoped DNS resolver, not a VPN: it does not create a tunnel, change Android's network route, or affect other apps.

The web browser and Android WebView still use Android's platform resolver. A custom domain with healthy authoritative DNS and working hosting is the durable solution for users whose carrier DNS fails to resolve Vercel hostnames.
