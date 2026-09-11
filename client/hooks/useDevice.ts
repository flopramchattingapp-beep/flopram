import { useState, useEffect } from "react";

export type DeviceOS = "ios" | "android" | "macos" | "windows" | "linux" | "unknown";
export type DeviceType = "mobile" | "tablet" | "desktop" | "unknown";
export type AppPlatform = "web" | "android" | "ios" | "tauri";

interface DeviceInfo {
  os: DeviceOS;
  type: DeviceType;
  platform: AppPlatform;
  isMobile: boolean;
  isApple: boolean;
  isNative: boolean;
  isTauri: boolean;
  isCapacitor: boolean;
}

export function useDevice(): DeviceInfo {
  const [device, setDevice] = useState<DeviceInfo>({
    os: "unknown",
    type: "unknown",
    platform: "web",
    isMobile: false,
    isApple: false,
    isNative: false,
    isTauri: false,
    isCapacitor: false,
  });

  useEffect(() => {
    const detectDevice = () => {
      const ua = navigator.userAgent;
      const platform = navigator.platform;
      const w = window as any;
      const isTauri = !!w.__TAURI__;
      const isCapacitor = !!w.Capacitor?.isNativePlatform?.();

      let os: DeviceOS = "unknown";
      let type: DeviceType = "unknown";

      // OS Detection
      if (/iPhone|iPad|iPod/.test(ua)) {
        os = "ios";
      } else if (/Android/.test(ua)) {
        os = "android";
      } else if (/Macintosh/.test(platform) || /Mac OS X/.test(ua)) {
        os = "macos";
      } else if (/Win/.test(platform) || /Windows/.test(ua)) {
        os = "windows";
      } else if (/Linux/.test(platform) || /Linux/.test(ua)) {
        os = "linux";
      }

      // Device Type Detection
      if (/Mobi|Android/i.test(ua)) {
        type = "mobile";
      } else if (/Tablet|iPad/.test(ua)) {
        type = "tablet";
      } else {
        type = "desktop";
      }

      const appPlatform: AppPlatform = isTauri ? "tauri" : isCapacitor ? (os === "ios" ? "ios" : "android") : "web";

      // Capacitor apps must always be treated as mobile: their UA can be
      // overridden/appended (Flopram/x.y.z), so UA-based detection alone
      // would misclassify the phone as desktop and hide the MobileShell.
      const effectiveIsMobile = isCapacitor || type === "mobile" || type === "tablet";
      setDevice({
        os,
        type: isCapacitor && type === "desktop" ? "mobile" : type,
        platform: appPlatform,
        isMobile: effectiveIsMobile,
        isApple: os === "ios" || os === "macos",
        isNative: isTauri || isCapacitor,
        isTauri,
        isCapacitor,
      });
    };

    detectDevice();
  }, []);

  return device;
}
