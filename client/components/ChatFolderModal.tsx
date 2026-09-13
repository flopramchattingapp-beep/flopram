"use client";

import { useState, useEffect } from "react";
import { launchApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import { Folder, MessageSquare, Users, Briefcase, BookOpen, Gamepad2, Heart, Star, Music, Camera, Plane, Home, GraduationCap, ShoppingCart, Dumbbell, Film, X } from "lucide-react";
import { useDeviceContext } from "@/context/DeviceContext";
import { resolveMediaUrl } from "@/lib/media";

interface Folder {
  id: string; name: string; emoji?: string; chats: { chatId: string }[];
}

interface ChatFolderModalProps {
  chats: { id: string; name?: string | null; isGroup: boolean; members: { id: string; username: string; avatar?: string | null }[] }[];
  currentUserId: string;
  onFolderChange: () => void;
  onClose: () => void;
  editFolder?: Folder | null;
}

export default function ChatFolderModal({ chats, currentUserId, onFolderChange, onClose, editFolder }: ChatFolderModalProps) {
  const { isMobile } = useDeviceContext();
  const [name, setName] = useState(editFolder?.name || "");
  const [emoji, setEmoji] = useState(editFolder?.emoji || "folder");
  const [selected, setSelected] = useState<string[]>(editFolder?.chats.map(c => c.chatId) || []);
  const [saving, setSaving] = useState(false);
  const { addToast } = useToast();

  const toggleChat = (chatId: string) => {
    setSelected(p => p.includes(chatId) ? p.filter(c => c !== chatId) : [...p, chatId]);
  };

  const getChatName = (c: typeof chats[0]) => {
    if (c.name) return c.name;
    const other = c.members.find(m => m.id !== currentUserId);
    return other?.username || "Unknown";
  };

  const getChatIcon = (c: typeof chats[0]) => {
    if (c.isGroup) return <Users className="w-3 h-3" />;
    const other = c.members.find(m => m.id !== currentUserId);
    return other?.avatar ? undefined : (other?.username?.charAt(0).toUpperCase() || "?");
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (editFolder) {
        await launchApi.updateFolder(editFolder.id, name, emoji, selected);
      } else {
        await launchApi.createFolder(name, emoji, selected);
      }
      addToast("Done", editFolder ? "Folder updated" : "Folder created");
      onFolderChange();
      onClose();
    } catch { addToast("Error", "Failed to save folder"); }
    finally { setSaving(false); }
  };

  const ICON_MAP: Record<string, React.ElementType> = {
    folder: Folder,
    chat: MessageSquare,
    users: Users,
    work: Briefcase,
    book: BookOpen,
    game: Gamepad2,
    heart: Heart,
    star: Star,
    music: Music,
    camera: Camera,
    travel: Plane,
    home: Home,
    edu: GraduationCap,
    shop: ShoppingCart,
    gym: Dumbbell,
    movie: Film,
  };

  const ICON_LIST = Object.keys(ICON_MAP);

  return (
    <div className={`fixed inset-0 z-50 flex ${isMobile ? "items-end" : "items-center"} justify-center bg-black/60 backdrop-blur-sm`} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className={`bg-gray-900 ${isMobile ? "w-full rounded-t-3xl" : "rounded-2xl w-full max-w-md"} border ${isMobile ? "border-t border-gray-800" : "border border-gray-800"} shadow-2xl max-h-[90vh] flex flex-col transition-all duration-300 ease-out`}>
        {isMobile && (
          <div className="w-full flex justify-center py-3 cursor-grab active:cursor-grabbing">
            <div className="w-12 h-1.5 bg-gray-700 rounded-full" />
          </div>
        )}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-800">
          <h2 className="text-lg font-bold text-white">{editFolder ? "Edit Folder" : "New Folder"}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4 flex-1 overflow-y-auto">
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Folder name" className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500" />
          <div>
            <label className="text-xs text-gray-400 mb-2 block">Icon</label>
            <div className="flex gap-2 flex-wrap">{ICON_LIST.map(id => {
              const Icon = ICON_MAP[id];
              return (
                <button key={id} onClick={() => setEmoji(id)} className={`w-9 h-9 rounded-lg flex items-center justify-center ${emoji === id ? "bg-green-600 border-green-500" : "bg-gray-800 border-gray-700"} border hover:border-green-500`}>
                  <Icon className="w-5 h-5 text-white" />
                </button>
              );
            })}</div>
          </div>
          <div>
            <label className="text-xs text-gray-400 mb-2 block">Chats ({selected.length} selected)</label>
            <div className="space-y-1 max-h-48 overflow-y-auto">{chats.filter(c => c.id !== "saved").map(c => <button key={c.id} onClick={() => toggleChat(c.id)} className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${selected.includes(c.id) ? "bg-green-600/20 text-green-400" : "text-gray-300 hover:bg-gray-800"}`}><span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold bg-gray-800 overflow-hidden">{getChatIcon(c) || (() => { const src = resolveMediaUrl(c.members.find(m => m.id !== currentUserId)?.avatar); return src ? <img src={src} className="w-full h-full rounded-full object-cover" alt="" /> : getChatName(c).charAt(0).toUpperCase(); })()}</span><span>{getChatName(c)}</span></button>)}</div>
          </div>
        </div>
        <div className="px-5 py-4 border-t border-gray-800 flex gap-3">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 bg-gray-800 text-gray-300 rounded-lg border border-gray-700 hover:bg-gray-700 text-sm">Cancel</button>
          <button onClick={handleSave} disabled={!name.trim() || saving} className="flex-1 px-4 py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-500 disabled:opacity-50 text-sm">{saving ? "Saving..." : editFolder ? "Update" : "Create"}</button>
        </div>
      </div>
    </div>
  );
}
