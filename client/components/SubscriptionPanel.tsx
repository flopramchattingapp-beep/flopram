"use client";

import { useState, useEffect } from "react";
import { launchApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

export default function SubscriptionPanel() {
  const [sub, setSub] = useState<any>({ tier: "free" });
  const [loading, setLoading] = useState(false);
  const { addToast } = useToast();

  useEffect(() => { launchApi.getSubscription().then(setSub).catch(() => {}); }, []);

  const tiers = [
    { id: "free", name: "Free", price: 0, color: "text-gray-400", features: ["Basic messaging", "1 GB storage", "Basic stickers"] },
    { id: "premium", name: "Premium", price: 4.99, color: "text-yellow-400", features: ["Unlimited storage", "All stickers", "Advanced filters", "Translation", "Priority support", "No ads"] },
    { id: "business", name: "Business", price: 14.99, color: "text-blue-400", features: ["All Premium features", "Verified badge", "Business profile", "Analytics", "API access", "Custom branding"] },
  ];

  const handleSubscribe = async (tier: string) => {
    if (tier === sub.tier) return;
    setLoading(true);
    try {
      const result = await launchApi.setSubscription(tier);
      setSub(result);
      addToast("Success", tier === "free" ? "Downgraded to Free" : `Upgraded to ${tier.charAt(0).toUpperCase() + tier.slice(1)}`);
    } catch { addToast("Error", "Subscription failed"); }
    finally { setLoading(false); }
  };

  return (
    <div className="space-y-4">
      <p className="text-gray-400 text-xs">Choose your plan. Cancel anytime.</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{tiers.map(t => {
        const isCurrent = sub.tier === t.id;
        return <div key={t.id} className={`rounded-xl p-4 border transition-all ${isCurrent ? "border-green-500 bg-gray-800" : "border-gray-700 bg-gray-900 hover:border-gray-600"}`}>
          <div className="flex items-center justify-between mb-2"><h3 className={`text-sm font-bold ${t.color}`}>{t.name}</h3>{t.price > 0 && <span className="text-white font-bold text-lg">${t.price}<span className="text-[10px] text-gray-400">/mo</span></span>}</div>
          <ul className="space-y-1.5 mb-4">{t.features.map(f => <li key={f} className="text-xs text-gray-400 flex items-center gap-1.5"><svg className="w-3.5 h-3.5 text-green-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>{f}</li>)}</ul>
          <button onClick={() => handleSubscribe(t.id)} disabled={isCurrent || loading} className={`w-full py-2 rounded-lg text-sm font-medium transition-colors ${isCurrent ? "bg-green-600/20 text-green-400 cursor-default" : "bg-green-600 text-white hover:bg-green-500 disabled:opacity-50"}`}>{isCurrent ? "Current" : t.price === 0 ? "Downgrade" : "Subscribe"}</button>
        </div>;
      })}</div>
    </div>
  );
}
