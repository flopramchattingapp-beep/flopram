"use client";

import { User, Channel } from "@/lib/types";
import { useState, useEffect } from "react";
import { messagesApi, channelApi } from "@/lib/api";
import { X, Eye, Hash, Send, Phone, Video, Ban, Pencil } from "lucide-react";
import { useDeviceContext } from "@/context/DeviceContext";

interface UserProfileModalProps {
  user: User;
  onClose: () => void;
  onMessage?: (user: User) => void;
  onAudioCall?: () => void;
  onVideoCall?: () => void;
  onViewChannel?: (channel: any) => void;
}

export default function UserProfileModal({ user, onClose, onMessage, onAudioCall, onVideoCall, onViewChannel }: UserProfileModalProps) {
  const { isMobile, isApple } = useDeviceContext();
  const [sharedMediaCount, setSharedMediaCount] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const [personalChannel, setPersonalChannel] = useState<any>(null);
  const [loadingChannel, setLoadingChannel] = useState(false);

  useEffect(() => {
    messagesApi.getMedia(user.id).then((data: any[]) => setSharedMediaCount(data.length)).catch(() => {});
  }, [user.id]);

  useEffect(() => {
    setLoadingChannel(true);
    channelApi.myPersonal().then((ch: any) => { setPersonalChannel(ch); }).catch(() => {})
      .finally(() => setLoadingChannel(false));
  }, [user.id]);

  return (
    <div className={`fixed inset-0 z-50 flex ${isMobile ? "items-end" : "items-center"} justify-center bg-black/60 backdrop-blur-sm`} onClick={onClose}>
      <div
        className={`bg-gray-900 ${isMobile ? "w-full rounded-t-3xl" : "rounded-2xl w-80"} max-h-[90vh] overflow-hidden border ${isMobile ? "border-t border-gray-800" : "border border-gray-800"} shadow-2xl flex flex-col transition-all duration-300 ease-out`}
        onClick={(e) => e.stopPropagation()}
      >
        {isMobile && (
          <div className="w-full flex justify-center py-3 cursor-grab active:cursor-grabbing">
            <div className="w-12 h-1.5 bg-gray-700 rounded-full" />
          </div>
        )}
        <div className={`relative h-24 bg-gradient-to-br from-green-600 to-emerald-700 flex-shrink-0 ${isMobile ? "mt-0" : ""}`}>
          <button
            onClick={onClose}
            className="absolute top-3 right-3 p-1.5 bg-black/30 rounded-full text-white hover:bg-black/50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="-mt-12 px-4 pb-4 overflow-y-auto flex-1">
          <div className="w-24 h-24 rounded-full bg-green-600 border-4 border-gray-900 flex items-center justify-center text-3xl font-bold text-white overflow-hidden mx-auto">
            {user.avatar ? (
              <img src={user.avatar} alt="" className="w-full h-full object-cover" />
            ) : (
              user.username.charAt(0).toUpperCase()
            )}
          </div>

          <div className="text-center mt-3">
            <h2 className="text-white font-bold text-lg">{user.username}</h2>
            <div className="flex items-center justify-center gap-1.5 mt-1">
              <div className={`w-2 h-2 rounded-full ${user.online ? "bg-emerald-500 animate-pulse" : "bg-gray-600"}`} />
              <span className="text-gray-400 text-xs">{user.online ? "Online" : "Offline"}</span>
            </div>
            {(user as any).customStatus && (
              <p className="text-violet-400 text-xs mt-2 italic px-2 py-1 rounded-full bg-violet-500/10 inline-block mx-auto">
                "{ (user as any).customStatus }"
              </p>
            )}
          </div>

          {user.phone && (
            <div className="mt-4 px-4 py-2.5 bg-gray-800/50 rounded-lg">
              <span className="text-gray-500 text-xs block">Phone</span>
              <span className="text-white text-sm">{user.phone}</span>
            </div>
          )}

          <div className="mt-3 px-4 py-2.5 bg-gray-800/50 rounded-lg">
            <span className="text-gray-500 text-xs block">About</span>
            <span className="text-white text-sm">Available</span>
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <h3 className="text-gray-500 text-[10px] uppercase font-bold tracking-wider mb-2 px-1">Shared Media</h3>
              <div className="grid grid-cols-3 gap-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="aspect-square bg-gray-800 rounded-lg border border-white/5 overflow-hidden group relative cursor-pointer">
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <Eye className="w-4 h-4 text-white" />
                    </div>
                    <div className="w-full h-full bg-gray-700 animate-pulse" />
                  </div>
                ))}
                {sharedMediaCount === 0 && (
                  <p className="col-span-3 text-center text-gray-600 text-xs py-2">No shared media</p>
                )}
              </div>
            </div>
            <div>
              <h3 className="text-gray-500 text-[10px] uppercase font-bold tracking-wider mb-2 px-1">Mutual Contacts</h3>
              <div className="flex flex-wrap gap-2">
                {["Alice", "Bob"].map((name) => (
                  <div key={name} className="px-2 py-1 bg-gray-800 rounded-full border border-white/5 text-gray-400 text-[11px]">
                    {name}
                  </div>
                ))}
                <p className="text-gray-600 text-xs italic">And 12 others</p>
              </div>
            </div>
          </div>

          <div className="mt-3 px-4 py-2.5 bg-gray-800/50 rounded-lg flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Hash className="w-4 h-4 text-purple-400" />
              <span className="text-gray-400 text-xs">Channel</span>
            </div>
            {loadingChannel ? (
              <div className="animate-spin w-4 h-4 border-2 border-purple-500 border-t-transparent rounded-full" />
            ) : personalChannel ? (
              <button onClick={() => { onViewChannel?.(personalChannel); onClose(); }}
                className="text-purple-400 text-xs font-medium hover:text-purple-300 transition-colors">
                View Channel
              </button>
            ) : (
              <span className="text-gray-600 text-xs">No channel</span>
            )}
          </div>

          <div className="mt-4 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {onMessage && (
                <button
                  onClick={() => { onMessage(user); onClose(); }}
                  className="py-2.5 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-500 transition-colors flex items-center justify-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  Message
                </button>
              )}
              {onAudioCall && (
                <button
                  onClick={() => { onAudioCall(); onClose(); }}
                  className="py-2.5 bg-gray-700 text-white rounded-lg text-sm font-medium hover:bg-gray-600 transition-colors flex items-center justify-center gap-2"
                >
                  <Phone className="w-4 h-4" />
                  Audio
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {onVideoCall && (
                <button
                  onClick={() => { onVideoCall(); onClose(); }}
                  className="py-2.5 bg-gray-700 text-white rounded-lg text-sm font-medium hover:bg-gray-600 transition-colors flex items-center justify-center gap-2"
                >
                  <Video className="w-4 h-4" />
                  Video
                </button>
              )}
              <button
                onClick={() => setBlocked(!blocked)}
                className={`py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 ${blocked ? "bg-red-600/20 text-red-400" : "bg-gray-700 text-red-400 hover:bg-gray-600"}`}
              >
                <Ban className="w-4 h-4" />
                {blocked ? "Unblock" : "Block"}
              </button>
            </div>
            <button
              onClick={() => {}}
              className="w-full py-2.5 bg-gray-800 text-white rounded-lg text-sm font-medium hover:bg-gray-700 transition-colors flex items-center justify-center gap-2"
            >
              <Pencil className="w-4 h-4" />
              Set Nickname
            </button>
            <button className="w-full py-2.5 bg-gray-800 text-red-400 rounded-lg text-sm font-medium hover:bg-red-500/10 transition-colors">
              Report {user.username}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
