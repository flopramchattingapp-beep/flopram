"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { chatsApi } from "@/lib/api";

export default function JoinClient({ code: initialCode }: { code?: string }) {
  const router = useRouter();
  const [status, setStatus] = useState("Joining...");
  const [error, setError] = useState("");

  useEffect(() => {
    const code = initialCode;
    if (!code) return;
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    if (!token) {
      router.replace(`/login?next=/join/${code}`);
      return;
    }
    chatsApi.joinByInvite(code)
      .then((chat: any) => {
        setStatus("Joined! Redirecting...");
        setTimeout(() => router.replace("/chat"), 800);
      })
      .catch((e: any) => {
        setError(e.message || "Invalid or expired invite");
        setStatus("");
      });
  }, [initialCode, router]);

  return (
    <div className="h-full min-h-full overflow-y-auto flex items-center justify-center bg-transparent p-6">
      <div className="w-full max-w-sm bg-white/[0.06] border border-white/10 rounded-2xl p-6 text-center">
        <h1 className="text-white font-medium">Group Invite</h1>
        <p className="text-white/50 text-sm mt-1 font-mono break-all">/join/{initialCode}</p>
        {status && <p className="text-emerald-300 text-sm mt-4">{status}</p>}
        {error && <p className="text-red-400 text-sm mt-4">{error}</p>}
        {error && (
          <button onClick={() => router.replace("/chat")} className="mt-4 w-full py-2.5 bg-violet-600 text-white rounded-xl text-sm">
            Go to chats
          </button>
        )}
      </div>
    </div>
  );
}
