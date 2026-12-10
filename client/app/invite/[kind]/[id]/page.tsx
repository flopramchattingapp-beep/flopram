"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { channelApi, communityApi } from "@/lib/api";
import Logo from "@/components/Logo";

type InviteKind = "channel" | "community";

export default function EntityInvitePage() {
  const params = useParams<{ kind: string; id: string }>();
  const router = useRouter();
  const kind = params.kind as InviteKind;
  const id = String(params.id || "");
  const [entity, setEntity] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id || !["channel", "community"].includes(kind)) {
      setError("This Flopram invite link is invalid.");
      setLoading(false);
      return;
    }
    if (!localStorage.getItem("token")) {
      router.replace(`/login?next=${encodeURIComponent(`/invite/${kind}/${id}`)}`);
      return;
    }
    const load = kind === "channel" ? channelApi.get(id) : communityApi.get(id);
    load.then(setEntity).catch((err: any) => setError(err?.message || "This invite is unavailable."))
      .finally(() => setLoading(false));
  }, [id, kind, router]);

  const join = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (kind === "channel") await channelApi.follow(id);
      else await communityApi.join(id);
      router.replace("/chat");
    } catch (err: any) {
      setError(err?.message || (kind === "channel" ? "Could not follow this channel." : "Could not join this community."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#04060d] px-5 py-10">
      <section className="w-full max-w-sm rounded-3xl border border-white/10 bg-white/[0.04] p-7 text-center shadow-2xl">
        <div className="flex justify-center mb-5"><Logo size="lg" /></div>
        <p className="text-xs tracking-[0.28em] text-cyan-200/70 font-semibold">FLOPRAM INVITE</p>
        <h1 className="text-2xl font-bold text-white mt-2">
          {loading ? "Opening invite…" : kind === "channel" ? "Join this channel" : "Join this community"}
        </h1>
        {entity && (
          <>
            <div className="mx-auto mt-5 h-16 w-16 rounded-2xl overflow-hidden bg-white/10 border border-white/10 flex items-center justify-center">
              {entity.avatar ? <img src={entity.avatar} alt="" className="h-full w-full object-cover" /> : <span className="text-2xl text-white font-bold">{String(entity.name || "F").charAt(0).toUpperCase()}</span>}
            </div>
            <p className="text-white font-semibold mt-3">{entity.name}</p>
            {entity.description && <p className="text-sm text-white/50 mt-1">{entity.description}</p>}
          </>
        )}
        {loading && <p className="text-sm text-white/50 mt-4">Verifying the invitation…</p>}
        {error && <p className="text-sm text-rose-300 mt-4" role="alert">{error}</p>}
        {entity && !loading && (
          <button onClick={join} disabled={busy} className="mt-7 w-full rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] py-3 text-white font-semibold disabled:opacity-50">
            {busy ? "Joining…" : kind === "channel" ? "Follow channel" : "Join community"}
          </button>
        )}
        {!loading && !entity && (
          <button onClick={() => router.replace("/chat")} className="mt-7 w-full rounded-full border border-white/15 py-3 text-white/80">
            Open Flopram
          </button>
        )}
      </section>
    </main>
  );
}
