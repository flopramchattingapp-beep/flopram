"use client";

import { useState, useEffect } from "react";
import { Chat, User, Poll } from "@/lib/types";
import { useAuth } from "@/hooks/useAuth";
import { chatsApi, groupStatusApi, messagesApi } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";
import UserProfileModal from "./UserProfileModal";
import PollMessage from "./PollMessage";
import WallpaperPicker from "./WallpaperPicker";

interface GroupInfoPanelProps {
  chat: Chat;
  users: User[];
  onUpdateGroup: (data: { name?: string; description?: string; onlyAdminsSend?: boolean; onlyAdminsEdit?: boolean }) => Promise<void>;
  onAddMembers: (userIds: string[]) => Promise<void>;
  onRemoveMember: (userId: string) => Promise<void>;
  onUpdateMemberRole?: (userId: string, role: string) => Promise<void>;
  onLeaveGroup: () => Promise<void>;
  onDeleteGroup: () => Promise<void>;
  onClose: () => void;
  onRefreshChat: (chat: Chat) => void;
}

export default function GroupInfoPanel({
  chat, users, onUpdateGroup, onAddMembers, onRemoveMember, onUpdateMemberRole,
  onLeaveGroup, onDeleteGroup, onClose, onRefreshChat,
}: GroupInfoPanelProps) {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [groupName, setGroupName] = useState(chat.name || "");
  const [editingDesc, setEditingDesc] = useState(false);
  const [groupDesc, setGroupDesc] = useState(chat.description || "");
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [addSearch, setAddSearch] = useState("");
  const [selectedAddIds, setSelectedAddIds] = useState<Set<string>>(new Set());
  const [permissions, setPermissions] = useState<any[]>([]);
  const [showPermissions, setShowPermissions] = useState(false);
  const [permSearch, setPermSearch] = useState("");
  const [profileUser, setProfileUser] = useState<User | null>(null);
  const [showStatusPost, setShowStatusPost] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [inviteCode, setInviteCode] = useState(chat.inviteCode || "");
  const [showInvite, setShowInvite] = useState(false);
  const [showPolls, setShowPolls] = useState(false);
  const [showMedia, setShowMedia] = useState(false);
  const [mediaMessages, setMediaMessages] = useState<any[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [disappearing, setDisappearing] = useState(chat.disappearingMessagesDuration || 0);
  const [msg, setMsg] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [onlyAdminsSend, setOnlyAdminsSend] = useState(chat.onlyAdminsSend || false);
  const [onlyAdminsEdit, setOnlyAdminsEdit] = useState(chat.onlyAdminsEdit || false);
  const [showWallpaper, setShowWallpaper] = useState(false);
  const [savingWallpaper, setSavingWallpaper] = useState(false);

  const showMsg = (t: string) => { setMsg(t); setTimeout(() => setMsg(""), 3000); };

  const currentUserMember = chat.members.find((m) => m.id === user?.id);
  const isAdmin = currentUserMember?.role === "admin";
  const isCreator = chat.createdBy === user?.id;
  const canPostStatus = isAdmin || permissions.some((p) => p.userId === user?.id);

  const nonMembers = users.filter(
    (u) => !chat.members.find((m) => m.id === u.id) && u.username.toLowerCase().includes(addSearch.toLowerCase())
  );

  const permutableMembers = chat.members.filter(
    (m) => m.id !== user?.id && m.role !== "admin" &&
    !permissions.find((p) => p.userId === m.id) &&
    m.username.toLowerCase().includes(permSearch.toLowerCase())
  );

  useEffect(() => {
    if (isAdmin) loadPermissions();
  }, [chat.id]);

  const loadPermissions = async () => {
    try {
      const data = await groupStatusApi.getPermissions(chat.id);
      setPermissions(data);
    } catch {}
  };

  const handleSaveName = async () => {
    if (!groupName.trim()) return;
    await onUpdateGroup({ name: groupName.trim() });
    setEditing(false);
  };

  const handleSaveDesc = async () => {
    await onUpdateGroup({ description: groupDesc.trim() });
    setEditingDesc(false);
  };

  const handleGroupPic = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("avatar", file);
    const updated = await chatsApi.updateGroup(chat.id, fd);
    onRefreshChat(updated);
  };

  const handleAddMembers = async () => {
    if (selectedAddIds.size === 0) return;
    await onAddMembers(Array.from(selectedAddIds));
    setSelectedAddIds(new Set());
    setShowAddMembers(false);
    setAddSearch("");
  };

  const toggleAddUser = (userId: string) => {
    setSelectedAddIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId); else next.add(userId);
      return next;
    });
  };

  const handleGrantPermission = async (userId: string) => {
    await groupStatusApi.grantPermission(chat.id, userId);
    loadPermissions();
  };

  const handleRevokePermission = async (userId: string) => {
    await groupStatusApi.revokePermission(chat.id, userId);
    loadPermissions();
  };

  const handlePostStatus = async () => {
    if (!statusText.trim()) return;
    try {
      await groupStatusApi.create(chat.id, { text: statusText.trim() });
      setStatusText("");
      setShowStatusPost(false);
    } catch {}
  };

  const handleGenerateInvite = async () => {
    try {
      const data = await chatsApi.generateInviteCode(chat.id);
      setInviteCode(data.inviteCode);
      showMsg("Invite link generated");
    } catch (err: any) { showMsg(err.message); }
  };

  const handleCopyInvite = () => {
    navigator.clipboard.writeText(`${window.location.origin}/join/${inviteCode}`);
    showMsg("Invite link copied");
  };

  const handleShareInvite = async () => {
    if (!inviteCode) return;
    const url = `${window.location.origin}/join/${encodeURIComponent(inviteCode)}`;
    try {
      if (navigator.share) await navigator.share({ title: `Join ${chat.name || "our group"} on Flopram`, text: `Join ${chat.name || "our group"} on Flopram`, url });
      else {
        await navigator.clipboard.writeText(url);
        showMsg("Invite link copied");
      }
    } catch (error: any) {
      if (error?.name !== "AbortError") showMsg("Could not share the invite link");
    }
  };

  const handleCreatePoll = async () => {
    const validOptions = pollOptions.filter((o) => o.trim());
    if (!pollQuestion.trim() || validOptions.length < 2) return;
    try {
      const poll = await messagesApi.createPoll(chat.id, pollQuestion.trim(), validOptions.map((o) => o.trim()));
      setPolls((prev) => [poll, ...prev]);
      setPollQuestion("");
      setPollOptions(["", ""]);
      showMsg("Poll created");
    } catch (err: any) { showMsg(err.message); }
  };

  const handleLoadMedia = async () => {
    try {
      const data = await messagesApi.getMedia(chat.id);
      setMediaMessages(data);
    } catch {}
  };

  const handleDisappearing = async (duration: number) => {
    setDisappearing(duration);
    await chatsApi.updateGroup(chat.id, { disappearingMessagesDuration: duration ? String(duration) : "" });
    showMsg(duration ? `Disappearing messages set to ${duration}s` : "Disappearing messages disabled");
  };

  const handleToggleOnlyAdminsSend = async () => {
    const next = !onlyAdminsSend;
    setOnlyAdminsSend(next);
    await onUpdateGroup({ onlyAdminsSend: next });
    showMsg(next ? "Only admins can send messages" : "All members can send messages");
  };

  const handleToggleOnlyAdminsEdit = async () => {
    const next = !onlyAdminsEdit;
    setOnlyAdminsEdit(next);
    await onUpdateGroup({ onlyAdminsEdit: next });
    showMsg(next ? "Only admins can edit group info" : "All members can edit group info");
  };

  const handleMakeAdmin = async (userId: string) => {
    if (onUpdateMemberRole) {
      await onUpdateMemberRole(userId, "admin");
      showMsg("Member promoted to admin");
    }
  };

  const handleDismissAdmin = async (userId: string) => {
    if (onUpdateMemberRole) {
      await onUpdateMemberRole(userId, "member");
      showMsg("Admin dismissed to member");
    }
  };

  const handleConfirmRemove = (userId: string) => {
    setConfirmRemove(userId);
  };

  const handleDoRemove = async (userId: string) => {
    setConfirmRemove(null);
    await onRemoveMember(userId);
    showMsg("Member removed");
  };

  return (
    <>
      <div className="w-full h-full bg-gray-950 border-l border-gray-800 flex flex-col">
        <div className="p-4 border-b border-gray-800 flex items-center gap-3">
          <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
          <h2 className="text-white font-medium text-sm">Group Info</h2>
        </div>

        {msg && <div className="px-4 py-2 bg-green-600/20 text-green-400 text-xs text-center">{msg}</div>}

        <div className="p-4 border-b border-gray-800 text-center relative group">
          <div className="w-20 h-20 mx-auto mb-3 rounded-full bg-green-600 flex items-center justify-center text-2xl font-bold text-white overflow-hidden cursor-pointer"
            onClick={() => document.querySelector<HTMLInputElement>("#group-pic-input")?.click()}>
            {chat.avatar ? <img src={resolveMediaUrl(chat.avatar)} alt="" className="w-full h-full object-cover" /> : chat.name?.charAt(0).toUpperCase() || "G"}
            {isAdmin && (
              <div className="absolute inset-0 w-20 h-20 mx-auto rounded-full bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
              </div>
            )}
          </div>
          <input id="group-pic-input" type="file" accept="image/*" className="hidden" onChange={handleGroupPic} />

          {editing ? (
            <div className="flex items-center gap-2">
              <input type="text" value={groupName} onChange={(e) => setGroupName(e.target.value)}
                className="flex-1 px-3 py-1.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 text-sm" autoFocus />
              <button onClick={handleSaveName} className="px-3 py-1.5 bg-green-600 text-white rounded-lg text-xs hover:bg-green-500">Save</button>
              <button onClick={() => { setEditing(false); setGroupName(chat.name || ""); }} className="px-3 py-1.5 bg-gray-700 text-white rounded-lg text-xs hover:bg-gray-600">Cancel</button>
            </div>
          ) : (
            <div>
              <h3 className="text-white font-medium">{chat.name || "Unnamed Group"}</h3>
              {isAdmin && <button onClick={() => setEditing(true)} className="text-green-400 text-xs mt-1 hover:underline">Edit name</button>}
            </div>
          )}

          {editingDesc ? (
            <div className="mt-2">
              <textarea value={groupDesc} onChange={(e) => setGroupDesc(e.target.value)} rows={2}
                className="w-full px-3 py-1.5 bg-gray-800 text-white rounded-lg border border-gray-700 text-xs focus:outline-none focus:border-green-500 resize-none" autoFocus />
              <div className="flex gap-1 mt-1">
                <button onClick={handleSaveDesc} className="px-2 py-1 bg-green-600 text-white rounded text-[10px]">Save</button>
                <button onClick={() => { setEditingDesc(false); setGroupDesc(chat.description || ""); }} className="px-2 py-1 bg-gray-700 text-white rounded text-[10px]">Cancel</button>
              </div>
            </div>
          ) : (
            <div>
              {chat.description && <p className="text-gray-400 text-xs mt-1">{chat.description}</p>}
              {isAdmin && <button onClick={() => setEditingDesc(true)} className="text-gray-500 text-xs mt-1 hover:underline">{chat.description ? "Edit" : "Add description"}</button>}
            </div>
          )}

          <p className="text-gray-500 text-xs mt-1">{chat.members.length} members</p>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="p-3 border-b border-gray-800 grid grid-cols-4 gap-2">
            <button onClick={() => { setShowMedia(!showMedia); if (!showMedia) handleLoadMedia(); }}
              className="flex flex-col items-center gap-1 p-2 hover:bg-gray-800 rounded-lg">
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
              <span className="text-[10px] text-gray-400">Media</span>
            </button>
            <button onClick={() => { setShowPolls(!showPolls); }}
              className="flex flex-col items-center gap-1 p-2 hover:bg-gray-800 rounded-lg">
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
              <span className="text-[10px] text-gray-400">Polls</span>
            </button>
            <button onClick={() => setShowInvite(!inviteCode || showInvite ? !showInvite : true)}
              className="flex flex-col items-center gap-1 p-2 hover:bg-gray-800 rounded-lg">
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg>
              <span className="text-[10px] text-gray-400">Invite</span>
            </button>
            <button onClick={() => setShowPermissions(!showPermissions)}
              className="flex flex-col items-center gap-1 p-2 hover:bg-gray-800 rounded-lg">
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
              <span className="text-[10px] text-gray-400">Rights</span>
            </button>
            {isAdmin && (
              <button onClick={() => setShowWallpaper(true)}
                className="flex flex-col items-center gap-1 p-2 hover:bg-gray-800 rounded-lg">
                <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                <span className="text-[10px] text-gray-400">Wallpaper{chat.wallpaper ? " •" : ""}</span>
              </button>
            )}
          </div>

          {showWallpaper && (
            <WallpaperPicker
              value={chat.wallpaper || null}
              saving={savingWallpaper}
              onClose={() => setShowWallpaper(false)}
              onSelect={async (value) => {
                setSavingWallpaper(true);
                try {
                  await chatsApi.setWallpaper(chat.id, value);
                  const updated = await chatsApi.get(chat.id);
                  onRefreshChat({ ...updated, members: updated.members });
                  setShowWallpaper(false);
                } catch (err: any) {
                  showMsg(err?.message || "Could not save wallpaper");
                } finally {
                  setSavingWallpaper(false);
                }
              }}
            />
          )}

          {showMedia && (
            <div className="p-3 border-b border-gray-800">
              <p className="text-gray-500 text-xs font-medium uppercase tracking-wide mb-2">Shared Media</p>
              {mediaMessages.length === 0 ? <p className="text-gray-600 text-xs">No media shared</p> : (
                <div className="grid grid-cols-3 gap-1">
                  {mediaMessages.map((m: any) => (
                    <div key={m.id} className="aspect-square bg-gray-800 rounded overflow-hidden">
                      {m.type === "image" ? <img src={resolveMediaUrl(m.fileUrl)} alt="" className="w-full h-full object-cover" /> :
                       m.type === "video" ? <video src={resolveMediaUrl(m.fileUrl)} className="w-full h-full object-cover" /> :
                       <div className="w-full h-full flex items-center justify-center text-gray-500"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z" /></svg></div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {showInvite && (
            <div className="p-3 border-b border-gray-800">
              <p className="text-gray-500 text-xs font-medium uppercase tracking-wide mb-2">Group Invite</p>
              {inviteCode ? (
                <div className="flex items-center gap-2">
                  <input type="text" readOnly value={`${typeof window !== "undefined" ? window.location.origin : ""}/join/${inviteCode}`}
                    className="flex-1 px-2 py-1.5 bg-gray-800 text-gray-300 rounded text-xs border border-gray-700" />
                  <button onClick={handleCopyInvite} className="px-2 py-1.5 bg-green-600 text-white rounded text-xs hover:bg-green-500">Copy</button>
                  <button onClick={() => void handleShareInvite()} className="px-2 py-1.5 bg-gray-700 text-white rounded text-xs hover:bg-gray-600">Share</button>
                </div>
              ) : (
                <button onClick={handleGenerateInvite} className="text-green-400 text-xs hover:underline">Generate invite link</button>
              )}
            </div>
          )}

          {showPolls && (
            <div className="p-3 border-b border-gray-800">
              <p className="text-gray-500 text-xs font-medium uppercase tracking-wide mb-2">Polls</p>
              <div className="space-y-2 mb-3">
                <input type="text" placeholder="Question" value={pollQuestion} onChange={(e) => setPollQuestion(e.target.value)}
                  className="w-full px-2 py-1.5 bg-gray-800 text-white rounded text-xs border border-gray-700 focus:outline-none focus:border-green-500" />
                {pollOptions.map((opt, i) => (
                  <input key={i} type="text" placeholder={`Option ${i + 1}`} value={opt} onChange={(e) => {
                    const next = [...pollOptions]; next[i] = e.target.value; setPollOptions(next);
                  }}
                    className="w-full px-2 py-1.5 bg-gray-800 text-white rounded text-xs border border-gray-700 focus:outline-none focus:border-green-500" />
                ))}
                <div className="flex gap-2">
                  <button onClick={() => setPollOptions((prev) => [...prev, ""])} className="text-green-400 text-xs">+ Add option</button>
                  <button onClick={handleCreatePoll} disabled={!pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2}
                    className="px-3 py-1 bg-green-600 text-white rounded text-xs hover:bg-green-500 disabled:opacity-40">Create</button>
                </div>
              </div>
              <div className="mt-3">
                <PollMessage chatId={chat.id} currentUserId={user?.id} compact />
              </div>
            </div>
          )}

          {showPermissions && isAdmin && (
            <div className="p-3 border-b border-gray-800">
              <p className="text-gray-500 text-xs font-medium uppercase tracking-wide mb-2">Status Posting Rights ({permissions.length})</p>
              <div className="space-y-1 mb-2">
                {permissions.map((p) => (
                  <div key={p.userId} className="flex items-center justify-between py-1 px-2 bg-green-600/10 rounded-lg">
                    <span className="text-green-400 text-xs">@{p.user.username}</span>
                    <button onClick={() => handleRevokePermission(p.userId)} className="text-red-400 text-xs hover:underline">Revoke</button>
                  </div>
                ))}
              </div>
              <input type="text" placeholder="Search members..." value={permSearch} onChange={(e) => setPermSearch(e.target.value)}
                className="w-full px-2 py-1.5 bg-gray-800 text-white rounded-lg border border-gray-700 text-xs focus:outline-none focus:border-green-500" />
              <div className="max-h-24 overflow-y-auto space-y-1">
                {permutableMembers.map((m) => (
                  <button key={m.id} onClick={() => handleGrantPermission(m.id)}
                    className="w-full p-1.5 text-left text-xs text-gray-300 hover:bg-gray-800 rounded-lg">@{m.username}</button>
                ))}
              </div>
            </div>
          )}

          {isAdmin && (
            <div className="p-3 border-b border-gray-800">
              <p className="text-gray-500 text-xs font-medium uppercase tracking-wide mb-2">Disappearing Messages</p>
              <div className="flex flex-wrap gap-1">
                {[0, 60, 300, 900, 3600, 86400].map((d) => (
                  <button key={d} onClick={() => handleDisappearing(d)}
                    className={`px-2 py-1 rounded text-[10px] ${disappearing === d ? "bg-green-600 text-white" : "bg-gray-800 text-gray-400 hover:bg-gray-700"}`}>
                    {d === 0 ? "Off" : d < 3600 ? `${d / 60}m` : d < 86400 ? `${d / 3600}h` : "24h"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isAdmin && (
            <div className="p-3 border-b border-gray-800">
              <p className="text-gray-500 text-xs font-medium uppercase tracking-wide mb-2">Group Permissions</p>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-white text-xs">Only admins can send messages</p>
                  <button onClick={handleToggleOnlyAdminsSend}
                    className={`w-10 h-5 rounded-full relative transition-colors flex-shrink-0 ${onlyAdminsSend ? "bg-green-600" : "bg-gray-700"}`}>
                    <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${onlyAdminsSend ? "left-5" : "left-0.5"}`} />
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <p className="text-white text-xs">Only admins can edit group info</p>
                  <button onClick={handleToggleOnlyAdminsEdit}
                    className={`w-10 h-5 rounded-full relative transition-colors flex-shrink-0 ${onlyAdminsEdit ? "bg-green-600" : "bg-gray-700"}`}>
                    <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${onlyAdminsEdit ? "left-5" : "left-0.5"}`} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {canPostStatus && (
            <div className="p-3 border-b border-gray-800">
              {showStatusPost ? (
                <div className="space-y-2">
                  <textarea value={statusText} onChange={(e) => setStatusText(e.target.value)} placeholder="Write a group status..."
                    className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm resize-none h-20 focus:outline-none focus:border-green-500" autoFocus />
                  <div className="flex gap-2">
                    <button onClick={handlePostStatus} disabled={!statusText.trim()} className="flex-1 py-2 bg-green-600 text-white rounded-lg text-xs font-medium hover:bg-green-500 disabled:opacity-40">Post Status</button>
                    <button onClick={() => { setShowStatusPost(false); setStatusText(""); }} className="px-3 py-2 bg-gray-700 text-white rounded-lg text-xs">Cancel</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setShowStatusPost(true)} className="w-full py-2.5 bg-green-600/10 text-green-400 rounded-lg text-sm font-medium hover:bg-green-600/20">Post Group Status</button>
              )}
            </div>
          )}

          <div className="p-3 border-b border-gray-800">
            <div className="flex items-center justify-between mb-2">
              <span className="text-gray-400 text-xs font-medium">Members</span>
              {isAdmin && <button onClick={() => setShowAddMembers(!showAddMembers)} className="text-green-400 text-xs hover:underline">+ Add</button>}
            </div>
            {showAddMembers && (
              <div className="mb-3">
                <input type="text" placeholder="Search users..." value={addSearch} onChange={(e) => setAddSearch(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm mb-2 focus:outline-none focus:border-green-500" />
                <div className="max-h-32 overflow-y-auto space-y-1">
                  {nonMembers.map((u) => (
                    <button key={u.id} onClick={() => toggleAddUser(u.id)}
                      className={`w-full p-2 text-left rounded-lg text-sm flex items-center gap-2 ${selectedAddIds.has(u.id) ? "bg-green-600/20 text-green-400" : "hover:bg-gray-800 text-gray-300"}`}>
                      <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${selectedAddIds.has(u.id) ? "bg-green-600 border-green-600" : "border-gray-600"}`}>
                        {selectedAddIds.has(u.id) && <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                      </div>
                      @{u.username}
                    </button>
                  ))}
                </div>
                {selectedAddIds.size > 0 && (
                  <button onClick={handleAddMembers} className="w-full mt-2 py-2 bg-green-600 text-white rounded-lg text-xs font-medium hover:bg-green-500">
                    Add {selectedAddIds.size} member{selectedAddIds.size > 1 ? "s" : ""}
                  </button>
                )}
              </div>
            )}
            {chat.members.map((member) => {
              const isSelf = member.id === user?.id;
              const memberIsAdmin = member.role === "admin";
              const hasPerm = permissions.find((p) => p.userId === member.id);
              return (
                <div key={member.id} className="flex items-center justify-between py-2 px-1">
                  <button onClick={() => setProfileUser(member as User)} className="flex items-center gap-2 flex-1 text-left hover:opacity-80">
                    <div className="relative">
                      <div className="w-9 h-9 rounded-full bg-green-600 flex items-center justify-center text-sm font-bold text-white overflow-hidden">
                        {member.avatar ? <img src={resolveMediaUrl(member.avatar)} alt="" className="w-full h-full object-cover" /> : member.username.charAt(0).toUpperCase()}
                      </div>
                      <div className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-gray-950 ${member.online ? "bg-green-500" : "bg-gray-600"}`} />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-white text-sm">@{member.username}{isSelf && <span className="text-gray-500"> (you)</span>}</span>
                        {memberIsAdmin && <span className="px-1.5 py-0.5 bg-green-600/20 text-green-400 rounded text-[10px]">Admin</span>}
                        {hasPerm && !memberIsAdmin && <span className="px-1.5 py-0.5 bg-blue-600/20 text-blue-400 rounded text-[10px]">Can post</span>}
                      </div>
                    </div>
                  </button>
                  {!isSelf && isAdmin && !confirmRemove && (
                    <div className="flex items-center gap-1">
                      {onUpdateMemberRole && (
                        memberIsAdmin ? (
                          <button onClick={() => handleDismissAdmin(member.id)} className="px-2 py-1 text-[10px] text-yellow-400 hover:bg-yellow-600/10 rounded transition-colors">
                            Demote
                          </button>
                        ) : (
                          <button onClick={() => handleMakeAdmin(member.id)} className="px-2 py-1 text-[10px] text-green-400 hover:bg-green-600/10 rounded transition-colors">
                            Make Admin
                          </button>
                        )
                      )}
                      <button onClick={() => handleConfirmRemove(member.id)} className="p-1 text-gray-500 hover:text-red-400">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7a4 4 0 11-8 0 4 4 0 018 0zM9 14a6 6 0 00-6 6v1h12v-1a6 6 0 00-6-6zM21 12h-6" /></svg>
                      </button>
                    </div>
                  )}
                  {!isSelf && confirmRemove === member.id && (
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-red-400">Remove?</span>
                      <button onClick={() => handleDoRemove(member.id)} className="px-2 py-1 text-[10px] text-red-400 bg-red-600/20 rounded hover:bg-red-600/30">Yes</button>
                      <button onClick={() => setConfirmRemove(null)} className="px-2 py-1 text-[10px] text-gray-400 bg-gray-700 rounded hover:bg-gray-600">No</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-3 border-t border-gray-800 space-y-2">
          {!isCreator && (
            <button onClick={onLeaveGroup} className="w-full py-2.5 bg-red-600/10 text-red-400 rounded-lg text-sm font-medium hover:bg-red-600/20">Leave Group</button>
          )}
          {isAdmin && (
            <button onClick={onDeleteGroup} className="w-full py-2.5 bg-red-600/10 text-red-400 rounded-lg text-sm font-medium hover:bg-red-600/20">Delete Group</button>
          )}
        </div>
      </div>

      {profileUser && <UserProfileModal user={profileUser} onClose={() => setProfileUser(null)} />}
    </>
  );
}
