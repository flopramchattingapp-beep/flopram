"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AdminPanel from "@/components/AdminPanel";

export default function AdminPage() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    if (!token) {
      router.replace("/login");
      return;
    }
    fetch("/api/admin/stats", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => {
        if (!r.ok) throw new Error("Admin access required - enable 2FA and verify");
        return r.json();
      })
      .then(() => {
        setIsAdmin(true);
        setChecked(true);
      })
      .catch((e) => {
        setErr(e.message);
        setChecked(true);
      });
  }, [router]);

  if (!checked) return <div className="h-full flex items-center justify-center bg-gray-950 text-white/40 text-sm">Checking admin access…</div>;
  if (!isAdmin) {
    return (
      <div className="h-full flex items-center justify-center bg-gray-950 p-6">
        <div className="max-w-sm w-full bg-white/[0.06] border border-white/10 rounded-2xl p-6 text-center">
          <h1 className="text-white font-bold">Admin Access Required</h1>
          <p className="text-white/50 text-xs mt-2">{err || "You need admin privileges and 2FA enabled."}</p>
          <p className="text-white/30 text-[11px] mt-3 font-mono">Steps: 1) Login as admin@flopram.local 2) Enable 2FA (PIN 123456) 3) POST /api/admin/verify with X-Admin-Secret</p>
          <button onClick={() => router.replace("/login")} className="mt-4 w-full py-2.5 bg-violet-600 text-white rounded-xl text-sm">Go to Login</button>
        </div>
      </div>
    );
  }
  return (
    <div className="h-full flex flex-col bg-gray-950">
      <div className="px-4 py-2 bg-yellow-600/20 border-b border-yellow-500/20 text-yellow-300 text-xs text-center">
        Admin Panel — <button onClick={() => router.replace("/chat")} className="underline">Back to Chat</button>
      </div>
      <div className="flex-1 min-h-0">
        <AdminPanel />
      </div>
    </div>
  );
}
