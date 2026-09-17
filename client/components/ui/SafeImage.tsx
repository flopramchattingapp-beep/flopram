"use client";

import { useState, type ReactNode } from "react";
import { Image as ImageIcon } from "lucide-react";

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  imgClassName?: string;
  eager?: boolean;
  /** Shown while loading and if the image fails. Defaults to a quiet icon tile. */
  fallback?: ReactNode;
}

/**
 * Image with production-grade states (P1): shimmer while loading, and a
 * design-system fallback (never a broken-image glyph) when the URL is
 * missing or fails. Thin wrapper over <img> — no new image pipeline.
 */
export default function SafeImage({
  src,
  alt,
  className = "",
  imgClassName = "w-full h-full object-cover",
  eager = false,
  fallback,
}: SafeImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);

  if (!src || broken) {
    return (
      <span className={`flex items-center justify-center overflow-hidden bg-white/[0.04] ${className}`} aria-hidden={!src && !broken ? undefined : true}>
        {fallback ?? <ImageIcon className="w-1/3 h-1/3 max-w-5 max-h-5 text-white/25" />}
      </span>
    );
  }

  return (
    <span className={`relative block overflow-hidden ${className}`}>
      {!loaded && (
        <span aria-hidden className="absolute inset-0 animate-pulse bg-white/[0.06]" />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        onLoad={() => setLoaded(true)}
        onError={() => setBroken(true)}
        className={`${imgClassName} ${loaded ? "" : "invisible"}`}
      />
    </span>
  );
}
