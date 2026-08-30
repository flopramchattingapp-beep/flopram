"use client";

import { useState, useEffect } from "react";
import { launchApi } from "@/lib/api";
import { Message } from "@/lib/types";

interface SavedItem {
  id: string; message: Message & { sender: { id: string; username: string; avatar?: string | null } }; createdAt: string;
}

interface SavedMessagesPanelProps {
  onBack: () => void;
  onOpenChat: (chatId: string) => void;
}

export default function SavedMessagesPanel({ onBack, onOpenChat }: SavedMessagesPanelProps) {
  const [items, setItems] = useState<SavedItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    launchApi.getSaved().then(setItems).catch(() => {}).finally(() => setLoading(false));
  }, []);

  return (
    <div className="h-full flex flex-col bg-gray-950">
      <div className="flex items-center gap-3 px-4 py-3 bg-gray-900 border-b border-gray-800">
        <button onClick={onBack} className="text-gray-400 hover:text-white"><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg></button>
        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-green-400 to-emerald-600 flex items-center justify-center text-white font-bold text-sm">S</div>
        <div><h2 className="text-white font-medium text-sm">Saved Messages</h2><p className="text-gray-500 text-[10px]">Cloud storage</p></div>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {loading ? <p className="text-gray-500 text-center py-8 text-sm">Loading...</p> :
         items.length === 0 ? <p className="text-gray-500 text-center py-8 text-sm">No saved messages yet. Long-press a message and tap Save.</p> :
         <div className="space-y-3">{items.map(item => (
           <div key={item.id} className="bg-gray-900 rounded-xl p-4 border border-gray-800 hover:border-gray-700 transition-colors">
             <div className="flex items-center gap-2 mb-2">
               <div className="w-6 h-6 rounded-full bg-green-600 flex items-center justify-center text-white text-[10px] font-bold">{item.message.sender.username?.charAt(0).toUpperCase()}</div>
               <span className="text-xs text-gray-400">{item.message.sender.username}</span>
               <span className="text-[10px] text-gray-600 ml-auto">{new Date(item.createdAt).toLocaleDateString()}</span>
             </div>
             <p className="text-sm text-gray-200">{item.message.text}</p>
             {item.message.fileUrl && <div className="mt-2 flex items-center gap-2 text-xs text-green-400"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" /></svg> Attached file</div>}
           </div>
         ))}</div>}
      </div>
    </div>
  );
}
