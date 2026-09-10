"use client";

import { BadgeCheck } from "lucide-react";

/** Blue verified check shown next to usernames (Business tier / admin-granted). */
export default function VerifiedBadge({ size = 14, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center flex-shrink-0 ${className}`} title="Verified">
      <BadgeCheck style={{ width: size, height: size }} className="text-blue-400" />
    </span>
  );
}
