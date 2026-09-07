"use client";

import React, { createContext, useContext, useMemo } from "react";
import { useDevice, DeviceOS, DeviceType, AppPlatform } from "@/hooks/useDevice";

interface DeviceContextType {
  os: DeviceOS;
  type: DeviceType;
  platform: AppPlatform;
  isMobile: boolean;
  isApple: boolean;
  isNative: boolean;
  isTauri: boolean;
  isCapacitor: boolean;
}

const DeviceContext = createContext<DeviceContextType | undefined>(undefined);

export function DeviceProvider({ children }: { children: React.ReactNode }) {
  const device = useDevice();

  const value = useMemo(() => device, [device]);

  return <DeviceContext.Provider value={value}>{children}</DeviceContext.Provider>;
}

export function useDeviceContext() {
  const context = useContext(DeviceContext);
  if (context === undefined) {
    throw new Error("useDeviceContext must be used within a DeviceProvider");
  }
  return context;
}
