"use client";

import { useState, useEffect } from "react";
import { launchApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

export default function BusinessSetup() {
  const [profile, setProfile] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const { addToast } = useToast();

  useEffect(() => { launchApi.getBusinessProfile().then(d => { if (d) setProfile(d); }).catch(() => {}); }, []);

  const fields = [
    { key: "businessName", label: "Business Name", type: "text" },
    { key: "category", label: "Category", type: "text" },
    { key: "description", label: "Description", type: "textarea" },
    { key: "hours", label: "Business Hours", type: "text" },
    { key: "address", label: "Address", type: "text" },
    { key: "website", label: "Website", type: "text" },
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
        <div key={f.key}>{f.key === "description" ? <textarea value={profile[f.key] || ""} onChange={e => setProfile({ ...profile, [f.key]: e.target.value })} placeholder={f.label} rows={3} className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm resize-none" /> : <input type={f.type} value={profile[f.key] || ""} onChange={e => setProfile({ ...profile, [f.key]: e.target.value })} placeholder={f.label} className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm" />}</div>
      ))}
      <button onClick={handleSave} disabled={saving} className="w-full py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-500 disabled:opacity-50 text-sm">{saving ? "Saving..." : "Save Business Profile"}</button>
    </div>
  );
}
