"use client";

import { useState, useEffect, useRef } from "react";
import { Camera, Pencil, X, Check, Loader2 } from "lucide-react";
import type { User } from "@/lib/types";
import { authApi, statusApi, channelApi } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { resolveMediaUrl } from "@/lib/media";
import VerifiedBadge from "./VerifiedBadge";

/**
 * Premium digital identity card: atmospheric artwork, large avatar,
 * username, bio, live stats (posts / followers / following) and
 * Edit Profile. All numbers come from real endpoints.
 */
export default function ProfileCard({ user }: { user: User | null }) {
  const { updateUser } = useAuth();
  const [stats, setStats] = useState<{ posts: number | null; followers: number | null; following: number | null }>({
    posts: null,
    followers: null,
    following: null,
  });
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.username || "");
  const [bio, setBio] = useState(user?.customStatus || "");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(user?.username || "");
    setBio(user?.customStatus || "");
  }, [user?.id, user?.username, user?.customStatus]);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const [groups, mine, following]: any[] = await Promise.all([
          statusApi.list().catch(() => []),
          channelApi.myPersonal().catch(() => []),
          channelApi.my().catch(() => []),
        ]);
        if (cancelled) return;
        const myGroup = (Array.isArray(groups) ? groups : []).find((g: any) => g.userId === user.id);
        const posts = myGroup ? (myGroup.statuses || []).length : 0;
        const followers = (Array.isArray(mine) ? mine : []).reduce(
          (n: number, c: any) => n + (c._count?.followers ?? 0),
          0
        );
        setStats({ posts, followers, following: Array.isArray(following) ? following.length : 0 });
      } catch {
        if (!cancelled) setStats({ posts: 0, followers: 0, following: 0 });
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  const applyUser = (updated: any) => {
    const full = { ...(user || {}), ...updated } as User;
    try {
      localStorage.setItem("user", JSON.stringify(full));
    } catch {}
    updateUser(full);
  };

  /** Shrink to a square JPEG on-device: small upload, universal format. */
  const processAvatarFile = (file: File): Promise<File> => {
    return new Promise((resolve, reject) => {
      const objUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const side = Math.min(img.width, img.height);
          const target = Math.min(512, side);
          const canvas = document.createElement("canvas");
          canvas.width = target;
          canvas.height = target;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("canvas unavailable");
          ctx.drawImage(
            img,
            (img.width - side) / 2, (img.height - side) / 2, side, side,
            0, 0, target, target
          );
          canvas.toBlob(
            (blob) => {
              URL.revokeObjectURL(objUrl);
              if (!blob) {
                reject(new Error("unreadable"));
                return;
              }
              resolve(new File([blob], "avatar.jpg", { type: "image/jpeg" }));
            },
            "image/jpeg",
            0.85
          );
        } catch {
          URL.revokeObjectURL(objUrl);
          reject(new Error("unreadable"));
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error("unreadable"));
      };
      img.src = objUrl;
    });
  };

  const handleAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErr("");
    try {
      // Prefer a small square JPEG; fall back to the raw file when the
      // browser can't decode it but the server accepts the type.
      let photo: File | null = null;
      try {
        photo = await processAvatarFile(file);
      } catch {
        photo = null;
      }
      if (!photo) {
        const allowed = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif"];
        if (allowed.includes(file.type)) {
          photo = file;
        } else {
          setErr("Couldn't read that photo. Try a JPG or PNG image.");
          return;
        }
      }
      const fd = new FormData();
      fd.append("avatar", photo);
      const updated = await authApi.uploadAvatar(fd);
      applyUser(updated);
    } catch (e: any) {
      setErr(e?.message || "Could not update photo.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setErr("Username can't be empty.");
      return;
    }
    setSaving(true);
    setErr("");
    try {
      const updated = await authApi.updateProfile({
        username: name.trim(),
        customStatus: bio.trim() ? bio.trim().slice(0, 100) : null,
      } as any);
      applyUser(updated);
      setEditing(false);
    } catch (e: any) {
      setErr(e?.message || "Could not save profile.");
    } finally {
      setSaving(false);
    }
  };

  const avatarSrc = user?.avatar ? resolveMediaUrl(user.avatar) : "";
  const initial = (user?.username || "?").charAt(0).toUpperCase();

  return (
    <div className="rounded-[28px] overflow-hidden border border-white/10 bg-white/[0.03] backdrop-blur-2xl shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]">
      {/* atmospheric artwork */}
      <div className="relative h-28 overflow-hidden bg-gradient-to-br from-[#1d4ed8] via-[#4c1d95] to-[#0e7490]">
        {avatarSrc && (
          <img src={avatarSrc} alt="" className="absolute inset-0 w-full h-full object-cover opacity-30 blur-[2px] scale-110" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
        <div
          className="absolute inset-0 opacity-25"
          style={{ backgroundImage: "radial-gradient(rgba(255,255,255,0.5) 1px, transparent 1px)", backgroundSize: "14px 14px" }}
        />
        <div className="absolute -right-10 -top-12 w-44 h-44 rounded-full bg-cyan-300/20 blur-2xl" />
        <div className="absolute -left-8 -bottom-14 w-40 h-40 rounded-full bg-violet-500/25 blur-2xl" />
      </div>

      <div className="px-5 pb-5">
        {/* large avatar */}
        <div className="flex items-end gap-4 -mt-10">
          <button
            onClick={() => fileRef.current?.click()}
            aria-label="Change profile photo"
            className="relative group flex-shrink-0"
          >
            <span className="block w-20 h-20 rounded-full bg-gradient-to-br from-[#2f7bff] to-[#7c3aed] p-[2.5px] shadow-xl">
              <span className="block w-full h-full rounded-full overflow-hidden bg-[#0a0f1c] flex items-center justify-center text-2xl font-bold text-white">
                {avatarSrc ? <img src={avatarSrc} alt="" className="w-full h-full object-cover" /> : initial}
              </span>
            </span>
            <span className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              {uploading ? <Loader2 className="w-5 h-5 text-white animate-spin" /> : <Camera className="w-5 h-5 text-white" />}
            </span>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleAvatar} />
          </button>
          <div className="flex-1 min-w-0 pb-1" />
          <button
            onClick={() => { setEditing(!editing); setErr(""); setName(user?.username || ""); setBio(user?.customStatus || ""); }}
            className="mb-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-black text-[13px] font-semibold hover:bg-white/90 active:scale-95 transition-all flex-shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit Profile
          </button>
        </div>

        {/* identity */}
        <div className="mt-2.5">
          <h2 className="text-white text-xl font-bold tracking-tight flex items-center gap-1.5">
            <span className="truncate">{user?.username || "You"}</span>
            {(user as any)?.isVerified && <VerifiedBadge size={16} />}
          </h2>
          {(user?.customStatus || (!user?.customStatus && !editing)) && (
            <p className="text-white/50 text-[13px] mt-1 leading-relaxed">
              {user?.customStatus || "Add a bio — say who you are."}
            </p>
          )}
          <p className="text-white/30 text-xs mt-1 truncate">{user?.email || ""}</p>
        </div>

        {/* stats */}
        <div className="grid grid-cols-3 gap-2 mt-4">
          {[
            { label: "Posts", value: stats.posts },
            { label: "Followers", value: stats.followers },
            { label: "Following", value: stats.following },
          ].map(({ label, value }) => (
            <div key={label} className="rounded-2xl bg-white/[0.04] border border-white/[0.07] py-2.5 text-center">
              <p className="text-white text-lg font-bold tabular-nums leading-none">
                {value === null ? "—" : value}
              </p>
              <p className="text-white/35 text-[11px] mt-1">{label}</p>
            </div>
          ))}
        </div>

        {/* edit sheet */}
        {editing && (
          <div className="mt-4 rounded-2xl border border-white/10 bg-black/25 p-3.5 space-y-2.5 animate-pop-in">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.14em] text-white/35 mb-1.5">USERNAME</p>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={30}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-white/[0.05] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40"
                placeholder="Username"
              />
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-[0.14em] text-white/35 mb-1.5">BIO</p>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={100}
                rows={2}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-white/[0.05] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40 resize-none"
                placeholder="A line about you…"
              />
            </div>
            {err && <p className="text-rose-300/90 text-xs">{err}</p>}
            <div className="flex gap-2">
              <button
                onClick={() => setEditing(false)}
                className="flex items-center gap-1 px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/10 text-white/70 text-sm hover:text-white"
              >
                <X className="w-4 h-4" /> Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex-1 py-2.5 rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                Save
              </button>
            </div>
          </div>
        )}
        {!editing && err && <p className="text-rose-300/90 text-xs mt-2">{err}</p>}
      </div>
    </div>
  );
}
