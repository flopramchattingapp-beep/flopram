"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { launchApi } from "@/lib/api";
import Logo from "@/components/Logo";

export default function ReferralInvitePage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = String(params.code || "").trim();
  const [status, setStatus] = useState("Checking your Flopram invite…");
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    if (!code) {
      setStatus("This invite link is incomplete.");
      return;
    }
    const token = localStorage.getItem("token");
    if (!token) {
      setStatus("You’ve been invited to join Flopram.");
      return;
    }
    setSignedIn(true);
    launchApi.redeemInvite(code)
      .then(() => {
        setStatus("Invite accepted. Opening Flopram…");
        router.replace("/chat");
      })
      .catch((error: any) => {
        setStatus(error?.message || "This invite could not be applied to your account.");
      });
  }, [code, router]);

  const inviteQuery = `invite=${encodeURIComponent(code)}`;

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#04060d] px-5 py-10">
      <section className="w-full max-w-sm rounded-3xl border border-white/10 bg-white/[0.04] p-7 text-center shadow-2xl">
        <div className="flex justify-center mb-5"><Logo size="lg" /></div>
        <p className="text-xs tracking-[0.28em] text-cyan-200/70 font-semibold">FLOPRAM INVITE</p>
        <h1 className="text-2xl font-bold text-white mt-2">Your people. Your conversations.</h1>
        <p className="text-sm text-white/55 mt-3">{status}</p>
        {!signedIn && code && (
          <div className="grid gap-3 mt-7">
            <Link href={`/register?${inviteQuery}`} className="rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] py-3 text-white font-semibold">
              Create your Flopram account
            </Link>
            <Link href={`/login?${inviteQuery}`} className="rounded-full border border-white/15 bg-white/[0.05] py-3 text-white/80 font-medium">
              I already have an account
            </Link>
          </div>
        )}
        {signedIn && (
          <button onClick={() => router.replace("/chat")} className="mt-7 w-full rounded-full bg-white/10 py-3 text-white">
            Open Flopram
          </button>
        )}
      </section>
    </main>
  );
}
