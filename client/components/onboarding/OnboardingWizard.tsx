"use client";

import { useState, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { Camera, Bell, Building2, Check, ArrowRight, SkipForward } from "lucide-react";
import { authApi, launchApi } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { requestNativeNotificationPermission } from "@/hooks/useNativeNotify";
import { useNotifications } from "@/hooks/useNotifications";
import { markOnboardingComplete } from "@/lib/onboarding";

export default function OnboardingWizard({ onDone }: { onDone: () => void }) {
  const { user, updateUser } = useAuth();
  const { permission, requestPermission } = useNotifications(user?.id);
  const [step, setStep] = useState(() => (user?.avatar ? 1 : 0));
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const [permissionError, setPermissionError] = useState("");
  const [business, setBusiness] = useState({ businessName: "", category: "", description: "" });
  const [savingBiz, setSavingBiz] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [doneSteps, setDoneSteps] = useState({ avatar: !!user?.avatar, notifications: false, business: false });

  const handleAvatar = async (f: File) => {
    setUploading(true);
    setAvatarError("");
    const url = URL.createObjectURL(f);
    setAvatarPreview(url);
    try {
      const fd = new FormData();
      fd.append("avatar", f);
      const updated: any = await authApi.uploadAvatar(fd);
      if (updated) updateUser(updated);
      setDoneSteps((s) => ({ ...s, avatar: true }));
    } catch (error) {
      console.error("Profile photo upload failed:", error);
      setAvatarError("Photo upload failed. Check your connection and try again.");
    } finally {
      setUploading(false);
    }
  };

  const handleNotify = async () => {
    setPermissionError("");
    try {
      const granted = Capacitor.isNativePlatform()
        ? await requestNativeNotificationPermission()
        : (await requestPermission()) === "granted";
      setDoneSteps((s) => ({ ...s, notifications: granted }));
      setStep(2);
    } catch (error) {
      console.error("Notification permission request failed:", error);
      setPermissionError("Could not enable notifications. You can try again in Settings.");
    }
  };

  const handleBusiness = async (skip = false) => {
    if (skip) {
      setDoneSteps((s) => ({ ...s, business: false }));
      markOnboardingComplete({ avatar: doneSteps.avatar, notifications: doneSteps.notifications, business: false });
      onDone();
      return;
    }
    setSavingBiz(true);
    try {
      if (business.businessName.trim()) {
        await launchApi.setBusinessProfile(business as any);
      }
      setDoneSteps((s) => ({ ...s, business: true }));
      markOnboardingComplete({ avatar: doneSteps.avatar, notifications: doneSteps.notifications, business: !!business.businessName.trim() });
    } catch {}
    setSavingBiz(false);
    onDone();
  };

  const steps = [
    {
      title: "Add a profile photo",
      desc: "Help friends recognize you. You can change it anytime in Settings.",
      icon: Camera,
      content: (
        <div className="flex flex-col items-center">
          <div className="w-24 h-24 rounded-full bg-white/[0.06] border border-white/10 overflow-hidden flex items-center justify-center">
            {avatarPreview ? <img src={avatarPreview} alt="" className="w-full h-full object-cover" /> : user?.avatar ? <img src={user.avatar} alt="" className="w-full h-full object-cover" /> : <span className="text-2xl font-bold text-white">{user?.username?.charAt(0).toUpperCase()}</span>}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleAvatar(f); }} />
          <button onClick={() => fileRef.current?.click()} disabled={uploading} className="mt-4 px-4 py-2 rounded-full bg-white text-black text-sm font-medium disabled:opacity-50">
            {uploading ? "Uploading…" : doneSteps.avatar ? "Change photo" : "Choose photo"}
          </button>
          {avatarError && <p className="mt-3 text-center text-xs text-rose-300" role="alert">{avatarError}</p>}
          {doneSteps.avatar && <span className="mt-2 inline-flex items-center gap-1 text-emerald-400 text-xs"><Check className="w-3 h-3" /> Saved</span>}
        </div>
      ),
    },
    {
      title: "Stay in the loop",
      desc: "Allow notifications so you never miss a message, call, or status reply.",
      icon: Bell,
      content: (
        <div className="space-y-3">
          <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
            <p className="text-white text-sm">Push notifications</p>
            <p className="text-white/40 text-xs mt-1">Status: {permission}</p>
          </div>
          <button onClick={handleNotify} className="w-full py-2.5 rounded-xl bg-white text-black text-sm font-medium">Enable notifications</button>
          {permissionError && <p className="text-center text-xs text-rose-300" role="alert">{permissionError}</p>}
          <p className="text-white/30 text-xs text-center">You can change this in Settings → Notifications</p>
        </div>
      ),
    },
    {
      title: "Business profile (optional)",
      desc: "If you use Flopram for work, set up your business in 30 seconds. Skip if personal.",
      icon: Building2,
      content: (
        <div className="space-y-3">
          <input value={business.businessName} onChange={(e) => setBusiness({ ...business, businessName: e.target.value })} placeholder="Business name" className="w-full px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-white placeholder:text-white/30 text-sm" />
          <input value={business.category} onChange={(e) => setBusiness({ ...business, category: e.target.value })} placeholder="Category (e.g. Cafe, Studio)" className="w-full px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-white placeholder:text-white/30 text-sm" />
          <textarea value={business.description} onChange={(e) => setBusiness({ ...business, description: e.target.value })} placeholder="Short description" rows={2} className="w-full px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-white placeholder:text-white/30 text-sm resize-none" />
        </div>
      ),
    },
  ];

  const s = steps[step];
  const Icon = s.icon;

  return (
    <div className="fixed inset-0 z-[60] bg-[#050508] flex flex-col">
      <div className="flex-1 overflow-y-auto p-6 flex flex-col">
        <div className="w-full max-w-sm mx-auto flex-1 flex flex-col">
          <div className="flex items-center gap-2 mb-6">
            {steps.map((_, i) => (
              <div key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= step ? "bg-white" : "bg-white/10"}`} />
            ))}
          </div>
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center mb-4">
            <Icon className="w-6 h-6 text-white" />
          </div>
          <h2 className="text-white text-xl font-semibold">{s.title}</h2>
          <p className="text-white/50 text-sm mt-1">{s.desc}</p>
          <div className="mt-6 flex-1">{s.content}</div>
        </div>
      </div>
      <div className="p-4 max-w-sm mx-auto w-full flex gap-3">
        {step < 2 ? (
          <>
            <button onClick={() => { if (step === 0 && user?.avatar) setDoneSteps((d) => ({ ...d, avatar: true })); setStep(step + 1); }} className="flex-1 py-3 rounded-xl bg-white/[0.06] border border-white/10 text-white text-sm flex items-center justify-center gap-1">
              <SkipForward className="w-4 h-4" /> Skip
            </button>
            <button onClick={() => setStep(step + 1)} className="flex-1 py-3 rounded-xl bg-white text-black text-sm font-medium flex items-center justify-center gap-1">
              Continue <ArrowRight className="w-4 h-4" />
            </button>
          </>
        ) : (
          <>
            <button onClick={() => handleBusiness(true)} className="flex-1 py-3 rounded-xl bg-white/[0.06] border border-white/10 text-white text-sm">Skip</button>
            <button onClick={() => handleBusiness(false)} disabled={savingBiz} className="flex-1 py-3 rounded-xl bg-white text-black text-sm font-medium disabled:opacity-50">
              {savingBiz ? "Saving…" : business.businessName.trim() ? "Save & continue" : "Continue"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
