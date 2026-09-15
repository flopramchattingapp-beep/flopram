"use client";

import { useState, useEffect } from "react";
import { launchApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

export default function BusinessSetup() {
  const [profile, setProfile] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const [tier, setTier] = useState("free");
  const [stats, setStats] = useState<any>(null);
  const [tokens, setTokens] = useState<any[]>([]);
  const [tokenName, setTokenName] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);
  const { addToast } = useToast();

  useEffect(() => { launchApi.getBusinessProfile().then(d => { if (d) setProfile(d); }).catch(() => {}); }, []);
  useEffect(() => {
    launchApi.getSubscription().then((s: any) => {
      const t = s?.effectiveTier || s?.tier || "free";
      setTier(t);
      if (t === "business") {
        launchApi.getAnalytics().then(setStats).catch(() => {});
        launchApi.getApiTokens().then(setTokens).catch(() => {});
      }
    }).catch(() => {});
  }, []);

  const handleCreateToken = async () => {
    try {
      const rec: any = await launchApi.createApiToken(tokenName.trim() || "API token");
      setNewToken(rec.token);
      setTokenName("");
      const list: any = await launchApi.getApiTokens().catch(() => []);
      setTokens(list);
    } catch (err: any) {
      addToast("Error", err?.message || "Could not create token");
    }
  };

  const handleDeleteToken = async (id: string) => {
    if (!window.confirm("Revoke this API token? Integrations using it will stop working.")) return;
    try {
      await launchApi.deleteApiToken(id);
      setTokens((prev) => prev.filter((t) => t.id !== id));
    } catch {
      addToast("Error", "Could not revoke token");
    }
  };

  const fields = [
    { key: "businessName", label: "Business Name", type: "text", max: 80 },
    { key: "category", label: "Category", type: "text", max: 40 },
    { key: "description", label: "Description", type: "textarea", max: 500 },
    { key: "hours", label: "Business Hours", type: "text", max: 120 },
    { key: "address", label: "Address", type: "text", max: 200 },
    { key: "website", label: "Website", type: "text", max: 200 },
  ];

  const handleSave = async () => {
    setSaving(true);
    try {
      await launchApi.setBusinessProfile(profile);
      addToast("Saved", "Business profile updated");
    } catch { addToast("Error", "Failed to save"); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <p className="text-gray-400 text-xs">Set up your business profile to get verified and attract customers.</p>
      {fields.map(f => (
        <div key={f.key}>{f.key === "description" ? <textarea value={profile[f.key] || ""} onChange={e => setProfile({ ...profile, [f.key]: e.target.value })} placeholder={f.label} rows={3} maxLength={f.max} className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm resize-none" /> : <input type={f.type} value={profile[f.key] || ""} onChange={e => setProfile({ ...profile, [f.key]: e.target.value })} placeholder={f.label} maxLength={f.max} className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm" />}</div>
      ))}
      <button onClick={handleSave} disabled={saving} className="w-full py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-500 disabled:opacity-50 text-sm">{saving ? "Saving..." : "Save Business Profile"}</button>

      <div className="pt-2 border-t border-gray-800">
        <h4 className="text-white text-sm font-semibold mb-1">Analytics</h4>
        {tier !== "business" ? (
          <p className="text-gray-500 text-xs">Message insights need the Business plan. See Subscription above.</p>
        ) : !stats ? (
          <p className="text-gray-500 text-xs">Loading insights…</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-gray-900 border border-gray-800 p-3 text-center">
              <p className="text-white text-xl font-bold">{stats.sent ?? 0}</p>
              <p className="text-gray-500 text-[11px]">Sent · 30 days</p>
            </div>
            <div className="rounded-xl bg-gray-900 border border-gray-800 p-3 text-center">
              <p className="text-white text-xl font-bold">{stats.received ?? 0}</p>
              <p className="text-white/40 text-[11px]">Received · 30 days</p>
            </div>
            <div className="rounded-xl bg-gray-900 border border-gray-800 p-3 col-span-2">
              <p className="text-gray-400 text-[11px] font-medium mb-2">Most active chats</p>
              {(stats.topChats || []).length === 0 ? (
                <p className="text-gray-600 text-xs">No chat activity yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {(stats.topChats || []).map((c: any) => (
                    <div key={c.id} className="flex items-center justify-between text-xs">
                      <span className="text-white/80 truncate">{c.name || "Direct chat"}</span>
                      <span className="text-gray-500 font-mono">{c._count?.messages ?? 0} msgs</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-gray-800">
        <h4 className="text-white text-sm font-semibold mb-1">API access</h4>
        {tier !== "business" ? (
          <p className="text-gray-500 text-xs">API tokens need the Business plan. See Subscription above.</p>
        ) : (
          <div className="space-y-2">
            <p className="text-gray-500 text-[11px]">Call the Flopram API as yourself with an <code className="bg-white/10 px-1 rounded">X-API-Key</code> header.</p>
            {newToken && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3">
                <p className="text-emerald-300 text-[11px] font-medium mb-1">Copy it now — it won&apos;t be shown again:</p>
                <p className="text-white text-xs font-mono break-all">{newToken}</p>
                <button onClick={() => { navigator.clipboard?.writeText(newToken); }} className="mt-2 text-[11px] text-emerald-300 hover:text-emerald-200">Copy</button>
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={tokenName}
                onChange={(e) => setTokenName(e.target.value)}
                placeholder="Token name (e.g. Support bot)"
                maxLength={60}
                className="flex-1 min-w-0 px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm"
              />
              <button onClick={handleCreateToken} className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-500 text-sm font-medium">
                Create
              </button>
            </div>
            {tokens.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-xl bg-gray-900 border border-gray-800 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-white text-xs font-medium truncate">{t.name}</p>
                  <p className="text-gray-500 text-[11px] font-mono">
                    {t.prefix}…{t.lastUsedAt ? ` · used ${new Date(t.lastUsedAt).toLocaleDateString()}` : " · never used"}
                  </p>
                </div>
                <button onClick={() => handleDeleteToken(t.id)} className="text-red-400 text-xs hover:underline flex-shrink-0 ml-2">
                  Revoke
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
