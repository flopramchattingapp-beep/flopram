"use client";

export function Skeleton({
  className = "",
  style,
  shimmer = false,
}: {
  className?: string;
  style?: React.CSSProperties;
  /** Brighter sweeping highlight instead of plain pulse. */
  shimmer?: boolean;
}) {
  return (
    <div
      className={`${shimmer ? "skeleton-shimmer rounded-xl" : "animate-pulse bg-white/[0.06]"} ${className}`}
      style={style}
      aria-hidden
    />
  );
}

export function SkeletonText({ className = "" }: { className?: string }) {
  return <Skeleton className={`h-3 rounded-full ${className}`} />;
}

export function SkeletonAvatar({ size = 44 }: { size?: number }) {
  return <Skeleton className="rounded-full shrink-0" style={{ width: size, height: size } as any} />;
}

export function ConversationSkeleton() {
  return (
    <div className="px-3 py-1">
      <div className="flex items-center gap-3 p-2.5 rounded-2xl border border-transparent">
        <Skeleton className="w-11 h-11 rounded-full shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-32 rounded-full" />
          <Skeleton className="h-2 w-48 rounded-full opacity-60" />
        </div>
        <Skeleton className="w-10 h-3 rounded-full opacity-40" />
      </div>
    </div>
  );
}

export function ConversationListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="animate-pulse">
      {Array.from({ length: count }).map((_, i) => (
        <ConversationSkeleton key={i} />
      ))}
    </div>
  );
}

export function MessageSkeleton({ align = "left" }: { align?: "left" | "right" }) {
  const isRight = align === "right";
  return (
    <div className={`flex ${isRight ? "justify-end" : "justify-start"} px-4 py-1`}>
      <Skeleton className={`h-14 rounded-2xl ${isRight ? "bg-white/[0.08] w-48" : "bg-white/[0.06] w-64"}`} />
    </div>
  );
}

export function ChatWindowSkeleton() {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 py-3 border-b border-white/[0.06] flex items-center gap-3">
        <Skeleton className="w-9 h-9 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-3 w-24 rounded-full" />
          <Skeleton className="h-2 w-16 rounded-full opacity-60" />
        </div>
      </div>
      <div className="flex-1 p-4 space-y-3 overflow-hidden">
        <MessageSkeleton align="left" />
        <MessageSkeleton align="right" />
        <MessageSkeleton align="left" />
        <MessageSkeleton align="right" />
        <MessageSkeleton align="left" />
        <Skeleton className="h-4 w-20 rounded-full mx-auto mt-6 opacity-30" />
      </div>
      <div className="p-3 border-t border-white/[0.06] flex gap-2">
        <Skeleton className="flex-1 h-10 rounded-full" />
        <Skeleton className="w-10 h-10 rounded-full" />
      </div>
    </div>
  );
}

export function PanelSkeleton() {
  return (
    <div className="p-4 space-y-3 animate-pulse">
      <Skeleton className="h-6 w-32 rounded-full" />
      <Skeleton className="h-16 rounded-2xl" />
      <Skeleton className="h-16 rounded-2xl" />
      <Skeleton className="h-16 rounded-2xl opacity-60" />
    </div>
  );
}

export function StatSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 p-4">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="bg-white/[0.04] rounded-2xl p-4 space-y-3">
          <Skeleton className="h-2 w-12 rounded-full opacity-40" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}
