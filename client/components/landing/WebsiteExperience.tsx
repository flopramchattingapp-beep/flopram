"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import WebsiteMotionBackground from "./WebsiteMotionBackground";

const publicRoutes = new Set(["/", "/features", "/download", "/login", "/register"]);

function isPublicWebsiteRoute(pathname: string) {
  return publicRoutes.has(pathname) || pathname.startsWith("/join/");
}

export default function WebsiteExperience({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  if (!isPublicWebsiteRoute(pathname)) return children;

  return (
    <>
      <WebsiteMotionBackground />
      <div className="website-route">{children}</div>
    </>
  );
}
