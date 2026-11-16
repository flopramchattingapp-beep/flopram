"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { Mic, MicOff, Video, VideoOff, PhoneOff, Users } from "lucide-react";
import { useSocket } from "@/hooks/useSocket";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ToastProvider";
import { resolveMediaUrl } from "@/lib/media";
import { MIC_CONSTRAINTS, FRONT_CAMERA_CONSTRAINTS, playRemoteLoud, stopRemoteLoud, stopRemoteLoudKey, resumeRemoteLoud, unlockCallAudio, isCallAudioRunning } from "@/lib/callAudio";
import { enterCallKeepAlive, exitCallKeepAlive, enterImmersive, exitImmersive } from "@/lib/keepAlive";

interface GroupCallScreenProps {
  chatId: string;
  chatName: string;
  type: "voice" | "video";
  members?: { id: string; username: string; avatar?: string | null }[];
  onClose: () => void;
}

interface RemotePeer {
  userId: string;
  username?: string;
  avatar?: string | null;
  stream: MediaStream | null;
  hasVideo: boolean;
}

function PeerTile({
  label,
  avatarUrl,
  stream,
  muted,
  videoOff,
  isLocal,
}: {
  label: string;
  avatarUrl?: string | null;
  stream: MediaStream | null;
  muted: boolean;
  videoOff: boolean;
  isLocal?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const showVideo = !!stream && !videoOff && stream.getVideoTracks().some((track) => track.enabled);
  useEffect(() => {
    if (!stream) return;
    // Local tile: show own camera, muted to avoid feedback, no gain boost.
    if (isLocal) {
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => {});
      }
      return;
    }
    // Remote audio: boosted gain path when available, element fallback
    // otherwise. Without this, voice-call peers were completely silent.
    const loud = playRemoteLoud(stream, stream.id);
    const attachAndPlay = (el: HTMLMediaElement | null, s: MediaStream, mute: boolean) => {
      if (!el) return;
      el.srcObject = s;
      el.muted = mute;
      void el.play().catch(() => {});
    };
    attachAndPlay(videoRef.current, stream, loud || !showVideo);
    if (loud) {
      try { audioRef.current?.pause(); } catch {}
      if (audioRef.current) audioRef.current.srcObject = null;
    } else {
      attachAndPlay(audioRef.current, stream, false);
    }
  }, [stream, isLocal, showVideo]);
  useEffect(() => {
    if (isLocal) return;
    const resumePlayback = () => {
      // If Android suspended the WebAudio boost, fall back to the element
      // instead of leaving every remote tile muted.
      const boostRunning = isCallAudioRunning();
      if (!boostRunning) {
        if (stream) stopRemoteLoudKey(stream.id);
        if (videoRef.current) videoRef.current.muted = false;
        if (audioRef.current) audioRef.current.muted = false;
      }
      if (audioRef.current?.srcObject) void audioRef.current.play().catch(() => {});
      if (videoRef.current?.srcObject) void videoRef.current.play().catch(() => {});
    };
    window.addEventListener("flopram:resume-remote-audio", resumePlayback);
    return () => window.removeEventListener("flopram:resume-remote-audio", resumePlayback);
  }, [isLocal]);
  const avatar = resolveMediaUrl(avatarUrl);
  return (
    <div className="relative rounded-2xl overflow-hidden bg-white/[0.04] border border-white/10 aspect-video flex items-center justify-center">
      {showVideo ? (
        <video ref={videoRef} autoPlay playsInline muted={isLocal} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <>
          <video ref={videoRef} autoPlay playsInline muted className="hidden" />
          <div className="w-14 h-14 rounded-full bg-gradient-to-br from-brand-500 to-accent-violet flex items-center justify-center text-xl font-bold text-white overflow-hidden">
            {avatar ? (
              <img src={avatar} alt="" className="w-full h-full object-cover" />
            ) : (
              label.charAt(0).toUpperCase()
            )}
          </div>
        </>
      )}
      {/* Fallback audio sink for non-local peers when the gain path is unavailable. */}
      {!isLocal && !showVideo && <audio ref={audioRef} autoPlay playsInline className="hidden" />}
      <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-black/60 text-white text-[11px] truncate max-w-[70%]">
        {label}{isLocal ? " (you)" : ""}
      </span>
      {muted && (
        <span className="absolute bottom-2 right-2 w-6 h-6 rounded-full bg-red-500/80 flex items-center justify-center">
          <MicOff className="w-3.5 h-3.5 text-white" />
        </span>
      )}
    </div>
  );
}

export default function GroupCallScreen({ chatId, chatName, type, members = [], onClose }: GroupCallScreenProps) {
  const nameOf = (id: string) => members.find((m) => m.id === id)?.username || `${id.slice(0, 8)}…`;
  const { user } = useAuth();
  const { addToast } = useToast();
  const [joined, setJoined] = useState(false);
  const [remotes, setRemotes] = useState<Record<string, RemotePeer>>({});
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(type === "voice");
  const [duration, setDuration] = useState(0);
  const [localStreamState, setLocalStreamState] = useState<MediaStream | null>(null);

  const localStream = useRef<MediaStream | null>(null);
  const pcs = useRef<Record<string, RTCPeerConnection>>({});
  const pendingIce = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const joinedRef = useRef(false);

  const servers: RTCConfiguration = useMemo(
    () => ({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
        { urls: "stun:stun.relay.metered.ca:80" },
        { urls: "turn:openrelay.metered.ca:80", username: "openrelayproject", credential: "openrelayproject" },
        { urls: "turn:openrelay.metered.ca:443", username: "openrelayproject", credential: "openrelayproject" },
        { urls: "turn:openrelay.metered.ca:443?transport=tcp", username: "openrelayproject", credential: "openrelayproject" },
      ],
    }),
    []
  );

  const {
    joinGroupCall, leaveGroupCall, emitGroupOffer, emitGroupAnswer, emitGroupIce,
  } = useSocket({
    onGroupCallPeers: async (data) => {
      if (data.chatId !== chatId) return;
      for (const p of data.peers || []) {
        setRemotes((prev) => ({
          ...prev,
          [p.userId]: {
            userId: p.userId,
            username: p.username || prev[p.userId]?.username,
            avatar: p.avatar ?? prev[p.userId]?.avatar,
            stream: prev[p.userId]?.stream || null,
            hasVideo: prev[p.userId]?.hasVideo || false,
          },
        }));
        await callPeer(p.userId);
      }
      setJoined(true);
    },
    onGroupCallPeerJoined: async (data) => {
      if (data.chatId !== chatId || !data.userId || data.userId === user?.id) return;
      setRemotes((prev) => ({
        ...prev,
        [data.userId]: {
          userId: data.userId,
          username: (data as any).username || prev[data.userId]?.username,
          avatar: (data as any).avatar ?? prev[data.userId]?.avatar,
          stream: prev[data.userId]?.stream || null,
          hasVideo: prev[data.userId]?.hasVideo || false,
        },
      }));
      await callPeer(data.userId);
    },
    onGroupCallPeerLeft: (data) => {
      if (data.chatId !== chatId) return;
      dropPeer(data.userId);
    },
    onGroupOffer: async (data) => {
      if (data.chatId !== chatId) return;
      try {
        const pc = ensurePeer(data.fromUserId);
        await pc.setRemoteDescription(new RTCSessionDescription(data.signalData));
        flushIce(data.fromUserId);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        emitGroupAnswer(chatId, data.fromUserId, answer);
      } catch (e) {
        console.error("Group answer failed", e);
      }
    },
    onGroupAnswer: async (data) => {
      if (data.chatId !== chatId) return;
      try {
        await pcs.current[data.fromUserId]?.setRemoteDescription(new RTCSessionDescription(data.signalData));
        flushIce(data.fromUserId);
      } catch (e) {
        console.error("Group answer apply failed", e);
      }
    },
    onGroupIce: async (data) => {
      if (data.chatId !== chatId) return;
      const pc = pcs.current[data.fromUserId];
      const cand = data.candidate;
      if (!pc || !cand) return;
      try {
        if (pc.remoteDescription) await pc.addIceCandidate(new RTCIceCandidate(cand));
        else {
          if (!pendingIce.current[data.fromUserId]) pendingIce.current[data.fromUserId] = [];
          pendingIce.current[data.fromUserId].push(cand);
        }
      } catch (e) {
        console.error("Group ICE failed", e);
      }
    },
    onCallError: (data) => {
      addToast("Group call failed", data?.error || "Could not join the group call.");
    },
  });

  const flushIce = (peerId: string) => {
    const pc = pcs.current[peerId];
    const queued = pendingIce.current[peerId] || [];
    delete pendingIce.current[peerId];
    queued.forEach((c) => {
      pc?.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
    });
  };

  const ensurePeer = (peerId: string) => {
    let pc = pcs.current[peerId];
    if (pc) return pc;
    pc = new RTCPeerConnection(servers);
    pcs.current[peerId] = pc;
    if (localStream.current) {
      localStream.current.getTracks().forEach((t) => pc!.addTrack(t, localStream.current!));
    }
    pc.onicecandidate = (e) => {
      if (e.candidate) emitGroupIce(chatId, peerId, e.candidate.toJSON());
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0];
      if (!stream) return;
      setRemotes((prev) => ({
        ...prev,
        [peerId]: {
          userId: peerId,
          username: prev[peerId]?.username,
          avatar: prev[peerId]?.avatar,
          stream,
          hasVideo: stream.getVideoTracks().some((t) => t.enabled),
        },
      }));
    };
    pc.onconnectionstatechange = () => {
      if (pc!.connectionState === "failed" || pc!.connectionState === "disconnected") {
        dropPeer(peerId);
      }
    };
    return pc;
  };

  const dropPeer = (peerId: string) => {
    try { pcs.current[peerId]?.close(); } catch {}
    delete pcs.current[peerId];
    delete pendingIce.current[peerId];
    setRemotes((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  };

  const callPeer = async (peerId: string) => {
    if (!peerId || peerId === user?.id || pcs.current[peerId]) return;
    try {
      const pc = ensurePeer(peerId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      emitGroupOffer(chatId, peerId, offer, type);
    } catch (e) {
      console.error("Group offer failed", e);
    }
  };

  // Group calls cover the whole screen: hide the system nav/status bars
  // while the call screen is mounted, restore on unmount.
  useEffect(() => {
    enterImmersive();
    return () => exitImmersive();
  }, []);

  useEffect(() => {
    if (joinedRef.current) return;
    joinedRef.current = true;
    unlockCallAudio();
    enterCallKeepAlive();
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: MIC_CONSTRAINTS,
          video: type === "video" ? FRONT_CAMERA_CONSTRAINTS : false,
        });
        localStream.current = stream;
        setLocalStreamState(stream);
        if (type === "voice") {
          stream.getVideoTracks().forEach((t) => { t.enabled = false; });
        }
        joinGroupCall(chatId, type);
      } catch (err: any) {
        const denied = err?.name === "NotAllowedError" || err?.name === "NotFoundError";
        addToast(
          denied ? "Microphone/camera blocked" : "Could not join call",
          denied
            ? "Allow microphone (and camera for video) in the system prompt, then try again."
            : "Check your connection and try again."
        );
        onClose();
      }
    })();
    return () => {
      exitCallKeepAlive();
      stopRemoteLoud();
      Object.keys(pcs.current).forEach(dropPeer);
      localStream.current?.getTracks().forEach((t) => t.stop());
      localStream.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);

  useEffect(() => {
    if (Object.keys(remotes).length === 0) return;
    const iv = setInterval(() => setDuration((d) => d + 1), 1000);
    return () => clearInterval(iv);
  }, [remotes]);

  const toggleMute = () => {
    unlockCallAudio();
    resumeRemoteLoud();
    const next = !muted;
    localStream.current?.getAudioTracks().forEach((t) => { t.enabled = !next; });
    setMuted(next);
  };

  const toggleVideo = () => {
    unlockCallAudio();
    resumeRemoteLoud();
    if (type === "voice") return;
    const next = !videoOff;
    localStream.current?.getVideoTracks().forEach((t) => { t.enabled = !next; });
    setVideoOff(next);
  };

  const handleLeave = () => {
    leaveGroupCall(chatId);
    exitCallKeepAlive();
    stopRemoteLoud();
    Object.keys(pcs.current).forEach(dropPeer);
    localStream.current?.getTracks().forEach((t) => t.stop());
    localStream.current = null;
    onClose();
  };

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const remoteList = Object.values(remotes);

  return (
    <div
      className="fixed inset-0 z-50 bg-ink-950 flex flex-col"
      onPointerDown={() => {
        unlockCallAudio();
        resumeRemoteLoud();
      }}
    >
      <div className="flex items-center gap-3 px-4 py-3 border-b border-white/[0.06] bg-ink-900/90 backdrop-blur-xl">
        <span className="w-10 h-10 rounded-full bg-gradient-to-br from-brand-500 to-accent-violet flex items-center justify-center text-white shadow-glow-blue flex-shrink-0">
          <Users className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-white font-medium text-[15px] truncate">{chatName}</h2>
          <p className="text-xs text-white/40 tabular-nums">
            Group {type} call · {remoteList.length + 1} in call{joined ? ` · ${fmt(duration)}` : " · connecting…"}
          </p>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {remoteList.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center gap-2">
            <span className="w-3 h-3 rounded-full bg-brand-400 animate-ping" />
            <p className="text-white/70 text-sm font-medium">Ringing group members…</p>
            <p className="text-white/30 text-xs max-w-[260px]">Others join from the chat. You stay connected until you leave.</p>
          </div>
        )}
        <div className={`grid gap-3 ${remoteList.length + 1 > 4 ? "grid-cols-2 md:grid-cols-3" : remoteList.length > 0 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 max-w-md mx-auto"}`}>
          <PeerTile label={user?.username || "You"} stream={localStreamState} muted={muted} videoOff={type === "voice" || videoOff} isLocal />
          {remoteList.map((p) => (
            <PeerTile
              key={p.userId}
              label={p.username || nameOf(p.userId)}
              avatarUrl={p.avatar}
              stream={p.stream}
              muted={false}
              videoOff={!p.hasVideo}
            />
          ))}
        </div>
      </div>

      <div className="flex items-center justify-center gap-4 px-4 py-4 border-t border-white/[0.06] bg-ink-900/90 backdrop-blur-xl">
        <button
          onClick={toggleMute}
          aria-label={muted ? "Unmute" : "Mute"}
          className={`w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${muted ? "bg-red-500 text-white" : "bg-white/[0.08] text-white hover:bg-white/[0.14]"}`}
        >
          {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>
        {type === "video" && (
          <button
            onClick={toggleVideo}
            aria-label={videoOff ? "Turn camera on" : "Turn camera off"}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${videoOff ? "bg-red-500 text-white" : "bg-white/[0.08] text-white hover:bg-white/[0.14]"}`}
          >
            {videoOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
          </button>
        )}
        <button
          onClick={handleLeave}
          aria-label="Leave group call"
          className="h-12 px-8 rounded-full bg-red-500 text-white flex items-center gap-2 hover:bg-red-600 transition-all active:scale-95 font-medium"
        >
          <PhoneOff className="w-5 h-5" /> Leave
        </button>
      </div>
    </div>
  );
}
