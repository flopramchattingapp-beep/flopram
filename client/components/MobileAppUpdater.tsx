"use client";

import { useCallback, useEffect, useState } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { FileOpener } from "@capawesome-team/capacitor-file-opener";
import { Download, RefreshCw } from "lucide-react";
import {
  AndroidUpdateManifest,
  checkForAndroidUpdate,
  verifyApkSha256,
} from "@/lib/mobileUpdater";
import { setUpdateAvailable } from "@/lib/badges";
import { useAuth } from "@/hooks/useAuth";

type UpdateState = "checking" | "current" | "available" | "error";

export default function MobileAppUpdater() {
  const [state, setState] = useState<UpdateState>("checking");
  const [update, setUpdate] = useState<AndroidUpdateManifest | null>(null);
  const [installedVersion, setInstalledVersion] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();

  const check = useCallback(async () => {
    if (Capacitor.getPlatform() !== "android" || !Capacitor.isNativePlatform()) {
      setState("error");
      setMessage("Staging APK updates are available in the Android app.");
      return;
    }

    setState("checking");
    setMessage("");
    try {
      const info = await App.getInfo();
      setInstalledVersion(info.version);
      const latest = await checkForAndroidUpdate(info.build);
      setUpdate(latest);
      setState(latest ? "available" : "current");
      // Feeds the You-tab dock dot (real data only: the updater's verdict).
      setUpdateAvailable(user?.id || "", latest?.version || null);
    } catch (error) {
      setState("error");
      setMessage(
        error instanceof Error ? error.message : "Could not check for staging updates.",
      );
    }
  }, [user?.id]);

  useEffect(() => {
    void check();
  }, [check]);

  const install = async () => {
    if (!update || busy) return;
    setBusy(true);
    setMessage("Downloading update…");
    const path = `Flopram-${update.version}-android.apk`;
    try {
      const downloaded = await Filesystem.downloadFile({
        url: update.apkUrl,
        path,
        directory: Directory.Cache,
        connectTimeout: 30000,
        readTimeout: 120000,
      });
      if (!downloaded.path) throw new Error("The APK download did not produce a file.");

      const file = await Filesystem.readFile({
        path,
        directory: Directory.Cache,
      });
      if (typeof file.data !== "string" || !(await verifyApkSha256(file.data, update.sha256))) {
        await Filesystem.deleteFile({ path, directory: Directory.Cache }).catch((error) =>
          console.error("Could not remove invalid update download", error),
        );
        throw new Error("The downloaded APK failed its integrity check. Please try again.");
      }

      setMessage("Opening Android installer. Review the update and tap Install to continue.");
      await FileOpener.openFile({
        path: downloaded.path,
        mimeType: "application/vnd.android.package-archive",
      });
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not open the Android installer. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="px-4 py-4 border-b border-gray-800/50" aria-label="Staging app updates">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-white text-sm font-medium">Staging app updates</p>
          <p className="text-gray-500 text-xs mt-1">
            Installed version{installedVersion ? ` ${installedVersion}` : ""}. Download and
            install staged Android releases here; Android will ask you to confirm installation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void check()}
          disabled={state === "checking" || busy}
          aria-label="Check for staging updates"
          className="p-2 rounded-full bg-white/[0.06] border border-white/10 text-white/70 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${state === "checking" ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <p
          role="status"
          className={`text-xs ${
            state === "error" ? "text-rose-300" : "text-white/55"
          }`}
        >
          {state === "checking" && "Checking staging feed…"}
          {state === "current" && "This app is up to date on the staging channel."}
          {state === "available" && `Version ${update?.version} is ready to install.`}
          {state === "error" && message}
          {state === "available" && message}
        </p>
        {state === "available" && (
          <button
            type="button"
            onClick={() => void install()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white text-black text-xs font-semibold disabled:opacity-50 flex-shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {busy ? "Preparing…" : "Update"}
          </button>
        )}
      </div>
      {state === "available" && update?.notes && (
        <p className="text-white/40 text-xs mt-2">{update.notes}</p>
      )}
    </section>
  );
}
