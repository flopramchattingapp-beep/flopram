"use client";

import { User, Channel } from "@/lib/types";
import { useState, useEffect } from "react";
import { messagesApi, channelApi } from "@/lib/api";

interface UserProfileModalProps {
  user: User;
  onClose: () => void;
  onMessage?: (user: User) => void;
  onAudioCall?: () => void;
  onVideoCall?: () => void;
  onViewChannel?: (channel: any) => void;
}

export default function UserProfileModal({ user, onClose, onMessage, onAudioCall, onVideoCall, onViewChannel }: UserProfileModalProps) {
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="bg-gray-900 rounded-2xl w-80 max-h-[85vh] overflow-hidden border border-gray-800 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative h-24 bg-gradient-to-br from-green-600 to-emerald-700 flex-shrink-0">
          <button
            onClick={onClose}
            className="absolute top-3 right-3 p-1.5 bg-black/30 rounded-full text-white hover:bg-black/50 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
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
              <div className={`w-2 h-2 rounded-full ${user.online ? "bg-green-500" : "bg-gray-500"}`} />
              <span className="text-gray-500 text-xs">{user.online ? "Online" : "Offline"}</span>
            </div>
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

          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="px-3 py-2 bg-gray-800/50 rounded-lg text-center">
              <p className="text-gray-500 text-[10px] uppercase">Shared Media</p>
              <p className="text-white text-sm font-medium">{sharedMediaCount}</p>
            </div>
            <div className="px-3 py-2 bg-gray-800/50 rounded-lg text-center">
              <p className="text-gray-500 text-[10px] uppercase">Encrypted</p>
              <p className="text-green-400 text-sm font-medium">Yes</p>
            </div>
          </div>

          <div className="mt-3 px-4 py-2.5 bg-gray-800/50 rounded-lg flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
              </svg>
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

          <div className="mt-4 grid grid-cols-2 gap-2">
            {onMessage && (
              <button
                onClick={() => { onMessage(user); onClose(); }}
                className="py-2.5 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-500 transition-colors flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                Message
              </button>
            )}
            {onAudioCall && (
              <button
                onClick={() => { onAudioCall(); onClose(); }}
                className="py-2.5 bg-gray-700 text-white rounded-lg text-sm font-medium hover:bg-gray-600 transition-colors flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
                Audio
              </button>
            )}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {onVideoCall && (
              <button
                onClick={() => { onVideoCall(); onClose(); }}
                className="py-2.5 bg-gray-700 text-white rounded-lg text-sm font-medium hover:bg-gray-600 transition-colors flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                Video
              </button>
            )}
            <button
              onClick={() => setBlocked(!blocked)}
              className={`py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 ${blocked ? "bg-red-600/20 text-red-400" : "bg-gray-700 text-red-400 hover:bg-gray-600"}`}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" /></svg>
              {blocked ? "Unblock" : "Block"}
            </button>
          </div>
          <button className="mt-2 w-full py-2.5 bg-gray-700 text-red-400 rounded-lg text-sm font-medium hover:bg-gray-600 transition-colors">
            Report {user.username}
          </button>
        </div>
      </div>
    </div>
  );
}
