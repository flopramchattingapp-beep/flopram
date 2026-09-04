import { useState, useEffect } from "react";

export type DeviceOS = "ios" | "android" | "macos" | "windows" | "linux" | "unknown";
export type DeviceType = "mobile" | "tablet" | "desktop" | "unknown";

interface DeviceInfo {
  os: DeviceOS;
  type: DeviceType;
  isMobile: boolean;
  isApple: boolean;
}

export function useDevice(): DeviceInfo {
  const [device, setDevice] = useState<DeviceInfo>({
    os: "unknown",
    type: "unknown",
    isMobile: false,
    isApple: false,
  });

  useEffect(() => {
    const detectDevice = () => {
      const ua = navigator.userAgent;
      const platform = navigator.platform;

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

      setDevice({
        os,
        type,
        isMobile: type === "mobile" || type === "tablet",
        isApple: os === "ios" || os === "macos",
      });
    };

    detectDevice();
  }, []);

  return device;
}
