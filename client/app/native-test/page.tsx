import NativeBuildInfo from "./BuildInfo";

export const metadata = {
  title: "Flopram Native Android Test Build",
  description: "Unlisted Android preview download for Flopram testing.",
  robots: { index: false, follow: false },
};

export default function NativeTestDownloadPage() {
  return (
    <main className="min-h-screen bg-[#050508] text-white px-5 py-12">
      <div className="mx-auto max-w-xl">
        <p className="text-xs uppercase tracking-[0.22em] text-white/40">Flopram • Internal testing</p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Native Android test build</h1>
        <p className="mt-3 text-sm leading-6 text-white/60">
          This page is for installing the separate Kotlin and Jetpack Compose native Android app.
          It is not the Capacitor version and is not a public release.
        </p>
        <section className="mt-8 rounded-2xl border border-white/10 bg-white/[0.04] p-5">
          <p className="text-sm font-medium">Latest available preview</p>
          <p className="mt-1 text-xs text-white/45">
            The download, version and checksum below are replaced when a new native preview build
            is verified and published.
          </p>
          <a
            href="/downloads/native/Flopram-native-Android-preview.apk"
            className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black hover:bg-white/90"
          >
            Download native Android APK
          </a>
          <a
            href="/downloads/native/build-info.txt"
            className="mt-3 block text-center text-xs text-white/50 underline underline-offset-4 hover:text-white"
          >
            Open raw build metadata
          </a>
          <NativeBuildInfo />
        </section>
        <p className="mt-6 text-xs leading-5 text-amber-200/70">
          Test software: features may be incomplete. Install only on your test device. This unlisted
          page is not an access-control system; anyone who obtains its URL may be able to open it
          if the website is publicly reachable.
        </p>
      </div>
    </main>
  );
}
