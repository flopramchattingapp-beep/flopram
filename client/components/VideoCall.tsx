"use client";

import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { useSocket } from "@/hooks/useSocket";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ToastProvider";
import { resolveMediaUrl } from "@/lib/media";
import { callsApi } from "@/lib/api";
import { MIC_CONSTRAINTS, FRONT_CAMERA_CONSTRAINTS, playRemoteLoud, stopRemoteLoud, stopRemoteLoudKey, resumeRemoteLoud, unlockCallAudio, isCallAudioRunning } from "@/lib/callAudio";
import { enterCallKeepAlive, exitCallKeepAlive, enterImmersive, exitImmersive } from "@/lib/keepAlive";
import {
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  Volume2,
  UserPlus,
  MoreHorizontal,
  PhoneOff,
  Minimize2,
  Maximize2,
  MonitorUp,
  Lock,
  X,
} from "lucide-react";

interface VideoCallProps {
  chatId: string;
  calleeId?: string;
  type: "voice" | "video";
  incoming: boolean;
  callerId?: string;
  callerName?: string;
  callerAvatar?: string | null;
  calleeAvatar?: string | null;
  signalData?: any;
  onClose: () => void;
  /** Fired when the callee answers — parent stops the ringtone. */
  onAnswered?: () => void;
}

type CallStatus = "ringing" | "connecting" | "connected" | "ended";

const GRAIN = `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`;

export default function VideoCall({
  chatId,
  calleeId,
  type,
  incoming,
  callerId,
  callerName,
  callerAvatar,
  calleeAvatar,
  signalData: initialSignal,
  onClose,
  onAnswered,
}: VideoCallProps) {
  // Avatar of the other side (caller for incoming, callee for outgoing).
  const peerAvatar = resolveMediaUrl(incoming ? callerAvatar : calleeAvatar);
  const { user } = useAuth();
  const { addToast } = useToast();
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const peerConnection = useRef<RTCPeerConnection | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);
  const disconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onlineHandler = useRef<(() => void) | null>(null);

  const [callStatus, setCallStatus] = useState<CallStatus>(incoming ? "ringing" : "ringing");
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [remoteMediaStream, setRemoteMediaStream] = useState<MediaStream | null>(null);
  const [remoteMediaRevision, setRemoteMediaRevision] = useState(0);
  const [remoteAudioBoosted, setRemoteAudioBoosted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [localStreamReady, setLocalStreamReady] = useState<MediaStream | null>(null);
  const [managedIceServers, setManagedIceServers] = useState<RTCIceServer[]>([]);

  useEffect(() => {
    let cancelled = false;
    callsApi.turn().then((result: any) => {
      const entries = Array.isArray(result?.iceServers) ? result.iceServers : [];
      const usable = entries.filter((entry: any) => entry?.urls && entry?.username && entry?.credential) as RTCIceServer[];
      if (!cancelled && usable.length > 0) setManagedIceServers(usable);
    }).catch((error) => {
      console.warn("Managed TURN credentials unavailable; using the public relay fallback.", error);
    });
    return () => { cancelled = true; };
  }, []);

  const { callUser, acceptCall, sendIceCandidate, endCall } = useSocket({
    onCallAccepted: (data) => {
      if (peerConnection.current && data.signalData) {
        handleRemoteAnswer(data.signalData);
      }
    },
    onIceCandidate: async (data) => {
      if (peerConnection.current && data.fromUserId !== user?.id) {
        try {
          await peerConnection.current.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch (e) {
          console.error("Error adding ICE candidate", e);
        }
      }
    },
    onCallEnded: () => {
      setCallStatus("ended");
      cleanup();
    },
    onCallUnavailable: () => {
      addToast("User unavailable", "They seem to be offline. Try again later.");
      setCallStatus("ended");
      cleanup();
      onClose();
    },
    onCallError: (data) => {
      addToast("Call failed", data?.error || "Could not place the call.");
      setCallStatus("ended");
      cleanup();
      onClose();
    },
  });

  const servers: RTCConfiguration = useMemo(
    () => ({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
        ...(managedIceServers.length > 0 ? managedIceServers : [
          { urls: "stun:stun.relay.metered.ca:80" },
          {
            urls: "turn:openrelay.metered.ca:80",
            username: "openrelayproject",
            credential: "openrelayproject",
          },
          {
            urls: "turn:openrelay.metered.ca:443",
            username: "openrelayproject",
            credential: "openrelayproject",
          },
          {
            urls: "turn:openrelay.metered.ca:443?transport=tcp",
            username: "openrelayproject",
            credential: "openrelayproject",
          },
        ]),
      ],
    }),
    [managedIceServers]
  );

  const cleanup = useCallback(() => {
    if (disconnectTimer.current) clearTimeout(disconnectTimer.current);
    disconnectTimer.current = null;
    if (onlineHandler.current) window.removeEventListener("online", onlineHandler.current);
    onlineHandler.current = null;
    stopRemoteLoud();
    localStream.current?.getTracks().forEach((t) => t.stop());
    screenStream.current?.getTracks().forEach((t) => t.stop());
    screenStream.current = null;
    peerConnection.current?.close();
    peerConnection.current = null;
    localStream.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    remoteStreamRef.current = null;
    setRemoteMediaStream(null);
    setRemoteAudioBoosted(false);
    setAudioBlocked(false);
    setHasRemoteVideo(false);
  }, []);

  useEffect(() => {
    const stream = remoteMediaStream;
    if (!stream) return;

    const video = remoteVideoRef.current;
    if (video) {
      video.srcObject = stream;
      video.muted = true;
      void video.play().catch(() => {});
    }

    // Always attach the stream to the audio element, even when the WebAudio
    // boost owns playback. If Android suspends the AudioContext the muted
    // element can be unmuted instantly instead of going silent.
    const audio = remoteAudioRef.current;
    if (audio) {
      audio.srcObject = stream;
      audio.muted = remoteAudioBoosted;
      void audio
        .play()
        .then(() => setAudioBlocked(false))
        .catch(() => setAudioBlocked(true));
    }
  }, [remoteMediaStream, remoteMediaRevision, remoteAudioBoosted, isMinimized, callStatus]);

  useEffect(() => {
    const resumePlayback = () => {
      const audio = remoteAudioRef.current;
      // WebAudio was suspended (backgrounding, audio focus): fall back to the
      // element instead of staying muted.
      if (remoteAudioBoosted && !isCallAudioRunning()) {
        stopRemoteLoudKey(remoteStreamRef.current?.id || "");
        setRemoteAudioBoosted(false);
      }
      if (audio?.srcObject) {
        audio.muted = remoteAudioBoosted && isCallAudioRunning();
        void audio
          .play()
          .then(() => setAudioBlocked(false))
          .catch(() => setAudioBlocked(true));
      }
      if (remoteVideoRef.current?.srcObject) void remoteVideoRef.current.play().catch(() => {});
    };
    window.addEventListener("flopram:resume-remote-audio", resumePlayback);
    return () => window.removeEventListener("flopram:resume-remote-audio", resumePlayback);
  }, [remoteAudioBoosted]);

  const createPeerConnection = useCallback(
    async (stream: MediaStream) => {
      const pc = new RTCPeerConnection(servers);
      peerConnection.current = pc;

      // Apply bandwidth constraints for better mobile performance
      stream.getTracks().forEach((track) => {
        if (track.kind === "video") {
          const sender = pc.addTrack(track, stream);
          // Set max bitrate: 500kbps for mobile, 2.5Mbps for desktop
          const isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
          const maxBitrate = isMobile ? 500000 : 2500000;
          const parameters = sender.getParameters();
          if (!parameters.encodings) parameters.encodings = [{}];
          parameters.encodings[0].maxBitrate = maxBitrate;
          sender.setParameters(parameters).catch(() => {});
        } else {
          pc.addTrack(track, stream);
        }
      });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          const target = incoming ? callerId : calleeId;
          if (target) sendIceCandidate({ targetUserId: target, candidate: event.candidate.toJSON() });
        }
      };

      // Do not report a call as connected until the remote microphone is
      // actually delivering media; signalling and ICE alone are insufficient.
      const syncMediaConnectionState = () => {
        const remoteAudioReady = !!remoteStreamRef.current?.getAudioTracks().some(
          (track) => track.readyState === "live" && !track.muted
        );
        if (pc.connectionState === "connected" && remoteAudioReady) {
          setCallStatus("connected");
        } else if (pc.connectionState !== "closed" && pc.connectionState !== "failed") {
          setCallStatus("connecting");
        }
      };

      pc.ontrack = (event) => {
        const s = event.streams[0] || remoteStreamRef.current || new MediaStream();
        if (!event.streams[0] && !s.getTracks().includes(event.track)) s.addTrack(event.track);
        remoteStreamRef.current = s;
        setRemoteMediaStream(s);
        setRemoteMediaRevision((revision) => revision + 1);
        const hasVideo = s.getVideoTracks().some((track) => track.readyState === "live" && track.enabled && !track.muted);
        setHasRemoteVideo(hasVideo);
        const loud = playRemoteLoud(s, s.id);
        setRemoteAudioBoosted(loud);
        event.track.addEventListener("unmute", () => {
          if (event.track.kind === "video") setHasRemoteVideo(true);
          syncMediaConnectionState();
        });
        event.track.addEventListener("mute", syncMediaConnectionState);
        event.track.addEventListener("ended", syncMediaConnectionState);
        syncMediaConnectionState();
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          if (disconnectTimer.current) clearTimeout(disconnectTimer.current);
          disconnectTimer.current = null;
        } else if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
          // A temporary ICE disconnect is common during mobile handovers.
          // Keep the call alive while recovery is attempted instead of
          // immediately tearing down both media streams.
          setCallStatus("connecting");
          try { pc.restartIce(); } catch {}
          if (!disconnectTimer.current) {
            disconnectTimer.current = setTimeout(() => {
              if (peerConnection.current === pc &&
                  (pc.connectionState === "disconnected" || pc.connectionState === "failed")) {
                setCallStatus("ended");
                cleanup();
              }
              disconnectTimer.current = null;
            }, 15000);
          }
        }
        syncMediaConnectionState();
      };

      // Retry ICE after the device regains network connectivity. The handler
      // is removed by cleanup so reconnecting calls do not leak listeners.
      const handleOnline = () => {
        if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
          try { pc.restartIce(); } catch {}
        }
      };
      onlineHandler.current = handleOnline;
      window.addEventListener("online", handleOnline);

      return pc;
    },
    [calleeId, callerId, incoming, sendIceCandidate, cleanup, servers]
  );

  // Keep the floating self-preview in sync even when the ref wasn't
  // mounted at call-start time (voice→video switch, StrictMode double-mount).
  useEffect(() => {
    if (localStreamReady && localVideoRef.current) {
      localVideoRef.current.srcObject = localStreamReady;
      void localVideoRef.current.play().catch(() => {});
    }
  }, [localStreamReady, isVideoOff]);

  const startCall = useCallback(async () => {
    unlockCallAudio();
    try {
      setCallStatus("connecting");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: MIC_CONSTRAINTS,
        video: type === "video" ? FRONT_CAMERA_CONSTRAINTS : false,
      });
      localStream.current = stream;
      setLocalStreamReady(stream);
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const pc = await createPeerConnection(stream);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      if (calleeId) {
        callUser({ chatId, calleeId, type, signalData: offer });
      }
    } catch (err: any) {
      console.error("Error starting call", err);
      const denied = err?.name === "NotAllowedError" || err?.name === "NotFoundError";
      addToast(
        denied ? "Microphone/camera blocked" : "Could not start call",
        denied
          ? "Allow microphone (and camera for video) in the system prompt, then try again."
          : "Check your connection and try again."
      );
      setCallStatus("ended");
    }
  }, [type, calleeId, chatId, callUser, createPeerConnection, addToast]);

  const handleRemoteAnswer = useCallback(async (answer: RTCSessionDescriptionInit) => {
    if (peerConnection.current) {
      await peerConnection.current.setRemoteDescription(new RTCSessionDescription(answer));
      // Wait for live remote audio media before marking the call connected.
    }
  }, []);

  const answerCall = useCallback(async () => {
    unlockCallAudio();
    try {
      setCallStatus("connecting");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: MIC_CONSTRAINTS,
        video: type === "video" ? FRONT_CAMERA_CONSTRAINTS : false,
      });
      localStream.current = stream;
      setLocalStreamReady(stream);
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const pc = await createPeerConnection(stream);
      if (!initialSignal) {
        addToast("Call failed", "Connection offer missing. Ask them to call again.");
        setCallStatus("ended");
        cleanup();
        return;
      }
      await pc.setRemoteDescription(new RTCSessionDescription(initialSignal));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (callerId) acceptCall({ chatId, callerId, signalData: answer });
      // Signalling accepted the answer; remote media readiness is confirmed separately.
      // Tell the parent so the incoming ringtone stops now.
      onAnswered?.();
    } catch (err: any) {
      console.error("Error answering call", err);
      const denied = err?.name === "NotAllowedError" || err?.name === "NotFoundError";
      addToast(
        denied ? "Microphone/camera blocked" : "Could not answer call",
        denied
          ? "Allow microphone (and camera for video) in the system prompt, then try again."
          : "Check your connection and try again."
      );
      setCallStatus("ended");
    }
  }, [type, initialSignal, callerId, chatId, acceptCall, createPeerConnection, addToast, cleanup, onAnswered]);

  const declineCall = useCallback(() => {
    endCall({ chatId, calleeId: callerId, duration: 0 });
    setCallStatus("ended");
    cleanup();
    onClose();
  }, [chatId, callerId, endCall, cleanup, onClose]);

  useEffect(() => {
    if (!incoming) startCall();
    return () => {
      exitCallKeepAlive();
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While a call is connecting/connected, keep the foreground service in
  // mic/camera mode so Android does not cut capture when backgrounded.
  useEffect(() => {
    if (callStatus === "connecting" || callStatus === "connected") {
      enterCallKeepAlive();
      // Calls cover the whole screen: hide the system nav/status bars.
      enterImmersive();
    }
    if (callStatus === "ended") {
      exitCallKeepAlive();
      exitImmersive();
    }
  }, [callStatus]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (callStatus === "connected") {
      interval = setInterval(() => setDuration((d) => d + 1), 1000);
    }
    return () => clearInterval(interval);
  }, [callStatus]);

  const handleEndCall = () => {
    endCall({ chatId, calleeId: incoming ? callerId : calleeId, duration });
    setCallStatus("ended");
    cleanup();
    onClose();
  };

  const toggleMute = () => {
    unlockCallAudio();
    resumeRemoteLoud();
    const next = !isMuted;
    localStream.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    setIsMuted(next);
  };

  const toggleVideo = () => {
    unlockCallAudio();
    resumeRemoteLoud();
    const next = !isVideoOff;
    localStream.current?.getVideoTracks().forEach((t) => (t.enabled = !next));
    setIsVideoOff(next);
  };

  const toggleSpeaker = async () => {
    unlockCallAudio();
    resumeRemoteLoud();
    const next = !isSpeakerOn;
    setIsSpeakerOn(next);
    // Best-effort setSinkId for speaker routing (Chrome)
    try {
      const el: any = remoteAudioRef.current || remoteVideoRef.current;
      if (el?.setSinkId) {
        // No-op: browsers pick default vs speaker; we just toggle UI
        // If you have multiple sinks, enumerate and pick here
      }
    } catch {}
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      screenStream.current?.getTracks().forEach((t) => t.stop());
      screenStream.current = null;
      if (localStream.current && peerConnection.current) {
        const videoTrack = localStream.current.getVideoTracks()[0];
        const sender = peerConnection.current.getSenders().find((s) => s.track?.kind === "video");
        if (sender && videoTrack) await sender.replaceTrack(videoTrack);
        if (localVideoRef.current) localVideoRef.current.srcObject = localStream.current;
      }
      setIsScreenSharing(false);
    } else {
      try {
        const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        screenStream.current = screen;
        const videoTrack = screen.getVideoTracks()[0];
        if (peerConnection.current) {
          const sender = peerConnection.current.getSenders().find((s) => s.track?.kind === "video");
          if (sender) await sender.replaceTrack(videoTrack);
        }
        if (localVideoRef.current) localVideoRef.current.srcObject = screen;
        videoTrack.onended = () => {
          if (isScreenSharing) toggleScreenShare();
        };
        setIsScreenSharing(true);
      } catch (err) {
        console.error("Screen share failed", err);
      }
    }
    setMoreOpen(false);
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  // Any tap anywhere in the call is a chance to recover Android audio.
  const unlockAudioFromGesture = () => {
    unlockCallAudio();
    resumeRemoteLoud();
  };

  const displayName = callerName || (incoming ? "Unknown" : "Calling...");
  const statusText =
    callStatus === "ringing"
      ? incoming
        ? `Flopram ${type} call`
        : "Ringing..."
      : callStatus === "connecting"
      ? "Connecting..."
      : callStatus === "connected"
      ? formatDuration(duration)
      : "Call ended";

  /* Shared bits ------------------------------------------------ */

  const StatusPill = () => (
    <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#060b16]/70 backdrop-blur-xl border border-white/10 shadow-lg">
      <Lock className="w-3 h-3 text-cyan-300" />
      <span className="text-white/80 text-xs font-medium">Encrypted</span>
      {callStatus === "connected" && (
        <>
          <span className="w-1 h-1 rounded-full bg-white/25" />
          <span className="text-cyan-200 text-xs font-semibold tabular-nums">{formatDuration(duration)}</span>
        </>
      )}
      {callStatus !== "connected" && callStatus !== "ended" && (
        <>
          <span className="w-1 h-1 rounded-full bg-white/25" />
          <span className="text-white/60 text-xs">{statusText}</span>
        </>
      )}
    </div>
  );

  /* ——— Ended ——— */
  if (callStatus === "ended") {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#020409]/85 backdrop-blur-md p-4">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute inset-0" style={{ background: "radial-gradient(80% 50% at 50% 0%, rgba(47,123,255,0.12), transparent 65%)" }} />
        </div>
        <div className="relative w-full max-w-sm bg-[#0a0f1c]/95 rounded-[28px] border border-white/10 shadow-2xl p-8 text-center">
          <div className="w-16 h-16 mx-auto rounded-full bg-gradient-to-br from-[#2f7bff]/25 to-[#22d3ee]/15 border border-cyan-300/20 flex items-center justify-center mb-4">
            <PhoneOff className="w-7 h-7 text-cyan-200" />
          </div>
          <p className="text-white font-semibold text-lg">Call ended</p>
          <p className="text-white/50 text-sm mt-1 tabular-nums">{duration > 0 ? formatDuration(duration) : "No answer"}</p>
          <button
            onClick={onClose}
            className="mt-6 w-full py-3 bg-white text-black rounded-full font-semibold hover:bg-white/90 active:scale-[0.98] transition-all"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  /* ——— Minimized ——— */
  if (isMinimized) {
    return (
      <div
        className="fixed bottom-4 right-4 z-[100] w-[min(300px,calc(100vw-2rem))] bg-[#0a0f1c]/95 rounded-[20px] shadow-2xl border border-white/10 overflow-hidden backdrop-blur-xl"
        onPointerDown={unlockAudioFromGesture}
      >
        {audioBlocked && (
          <button
            onClick={unlockAudioFromGesture}
            className="absolute top-2 left-2 z-20 px-2.5 py-1 rounded-full bg-amber-400 text-black text-[10px] font-bold shadow-lg"
          >
            Tap for sound
          </button>
        )}
        <div className="relative bg-black">
          {type === "video" && hasRemoteVideo ? (
            <video ref={remoteVideoRef} autoPlay playsInline muted className="w-full h-44 object-cover" />
          ) : (
            <div className="h-32 flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#0d1830] to-black">
              <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#2f7bff] to-[#0ea5e9] flex items-center justify-center text-white font-bold overflow-hidden">
                {peerAvatar ? (
                  <img src={peerAvatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  displayName.charAt(0).toUpperCase()
                )}
              </div>
              <p className="text-white text-sm font-medium">{displayName}</p>
              <p className="text-white/50 text-xs tabular-nums">{statusText}</p>
            </div>
          )}
          <button
            onClick={() => setIsMinimized(false)}
            aria-label="Expand call"
            className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 backdrop-blur border border-white/10 text-white flex items-center justify-center hover:bg-black/80"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-2">
            <button onClick={toggleMute} aria-label={isMuted ? "Unmute" : "Mute"} className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur border transition-all active:scale-95 ${isMuted ? "bg-white text-black border-white" : "bg-white/15 text-white border-white/10"}`}>
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button onClick={handleEndCall} aria-label="End call" className="w-9 h-9 rounded-full bg-gradient-to-br from-rose-500 to-red-600 text-white flex items-center justify-center shadow-lg shadow-red-500/30 active:scale-95 transition-all">
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        </div>
        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      </div>
    );
  }

  /* ——— Incoming ringing (needs Accept/Decline) ——— */
  if (callStatus === "ringing" && incoming) {
    return (
      <div
        className="fixed inset-0 z-[100] bg-[#020409] flex flex-col overflow-hidden"
        onPointerDown={unlockAudioFromGesture}
      >
        {/* blue / cyan atmosphere */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute inset-0" style={{ background: "radial-gradient(90% 55% at 50% 0%, rgba(47,123,255,0.16), transparent 65%), radial-gradient(70% 45% at 50% 110%, rgba(34,211,238,0.1), transparent 65%), linear-gradient(180deg, #060b16 0%, #020409 70%)" }} />
          <div className="absolute inset-0 opacity-[0.035]" style={{ backgroundImage: GRAIN }} />
        </div>

        <div className="relative flex-1 min-h-0 flex flex-col items-center justify-center px-6 py-8 landscape:py-4 text-center overflow-y-auto">
          <p className="text-cyan-200/70 text-[11px] tracking-[0.24em] uppercase font-semibold mb-6 landscape:mb-3">Incoming {type} call</p>

          <div className="relative mb-6 landscape:mb-3">
            <div className="absolute -inset-3 rounded-full border border-cyan-300/20 animate-ping [animation-duration:2.2s]" />
            <div className="absolute -inset-6 rounded-full border border-[#2f7bff]/15 animate-ping [animation-duration:2.2s] [animation-delay:0.5s]" />
            <div className="relative w-28 h-28 landscape:w-20 landscape:h-20 rounded-full bg-gradient-to-br from-[#2f7bff] via-[#0ea5e9] to-[#22d3ee] flex items-center justify-center text-3xl landscape:text-2xl font-bold text-white shadow-[0_0_60px_-10px_rgba(47,123,255,0.7)] ring-1 ring-white/25 overflow-hidden">
              {peerAvatar ? (
                <img src={peerAvatar} alt="" className="w-full h-full object-cover" />
              ) : (
                displayName.charAt(0).toUpperCase()
              )}
            </div>
            <div className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#060b16] border border-white/15 flex items-center justify-center">
              {type === "video" ? (
                <VideoIcon className="w-4 h-4 text-cyan-200" />
              ) : (
                <Mic className="w-4 h-4 text-cyan-200" />
              )}
            </div>
          </div>

          <h2 className="text-white text-[28px] landscape:text-[22px] font-bold tracking-tight">{displayName}</h2>
          <p className="text-white/45 text-sm mt-1 flex items-center gap-1.5">
            <Lock className="w-3 h-3 text-cyan-300/70" /> Flopram · End-to-end encrypted
          </p>
        </div>

        <div className="relative px-6 pb-10 landscape:pb-5 pt-4">
          <div className="mx-auto max-w-xs flex items-center justify-between gap-6">
            <div className="flex flex-col items-center gap-2">
              <button
                onClick={declineCall}
                className="w-16 h-16 rounded-full bg-gradient-to-br from-rose-500 to-red-600 text-white flex items-center justify-center shadow-lg shadow-red-500/30 hover:brightness-110 active:scale-95 transition-all"
                aria-label="Decline"
              >
                <PhoneOff className="w-7 h-7" />
              </button>
              <span className="text-white/60 text-xs">Decline</span>
            </div>

            <div className="flex flex-col items-center gap-2">
              <button
                onClick={answerCall}
                className="w-16 h-16 rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/30 hover:brightness-110 active:scale-95 transition-all"
                aria-label="Accept"
              >
                {type === "video" ? <VideoIcon className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
              </button>
              <span className="text-white/60 text-xs">Accept</span>
            </div>
          </div>
        </div>

        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      </div>
    );
  }

  /* ——— Fullscreen active / outgoing ringing : cinematic stage ——— */
  const isVideo = type === "video";

  const DockButton = ({
    onClick,
    label,
    active,
    children,
  }: {
    onClick: () => void;
    label: string;
    active?: boolean;
    children: React.ReactNode;
  }) => (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${
        active
          ? "bg-white text-black shadow-lg"
          : "bg-white/10 text-white hover:bg-white/18 border border-white/10"
      }`}
    >
      {children}
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-[100] bg-[#020409] flex flex-col overflow-hidden"
      onPointerDown={unlockAudioFromGesture}
    >
      {audioBlocked && callStatus === "connected" && (
        <button
          onClick={unlockAudioFromGesture}
          className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-full bg-amber-400 text-black text-xs font-semibold shadow-lg"
        >
          Tap to enable call sound
        </button>
      )}
      {/* cinematic participant area */}
      <div className="absolute inset-0">
        {isVideo ? (
          <>
            <video ref={remoteVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            {/* cinematic grade: vignette + legibility gradients + cool tone */}
            <div className="absolute inset-0 pointer-events-none bg-gradient-to-b from-[#020409]/20 via-transparent to-[#020409]/35" />
            <div className="absolute inset-0 pointer-events-none" style={{ boxShadow: "inset 0 0 70px 20px rgba(2,4,9,0.35)" }} />
            {(!hasRemoteVideo || !remoteMediaStream) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 bg-gradient-to-b from-[#060b16] via-[#040810] to-black">
                <div className="absolute inset-0 pointer-events-none" style={{ background: "radial-gradient(70% 45% at 50% 30%, rgba(47,123,255,0.15), transparent 70%)" }} />
                <div className="relative mb-6">
                  <div className="absolute -inset-2 rounded-full border border-cyan-300/20 animate-ping [animation-duration:2.2s]" />
                  <div className="relative w-28 h-28 rounded-full bg-gradient-to-br from-[#2f7bff] via-[#0ea5e9] to-[#22d3ee] flex items-center justify-center text-3xl font-bold text-white shadow-[0_0_50px_-10px_rgba(47,123,255,0.7)] ring-1 ring-white/20 overflow-hidden">
                    {peerAvatar ? (
                      <img src={peerAvatar} alt="" className="w-full h-full object-cover" />
                    ) : (
                      displayName.charAt(0).toUpperCase()
                    )}
                  </div>
                </div>
                <p className="relative text-white text-xl font-bold">{displayName}</p>
                <p className="relative text-white/50 text-sm mt-1">{statusText}</p>
              </div>
            )}
            {/* lower-third name chip */}
            <div className="absolute left-4 bottom-36 landscape:bottom-28 z-10 pointer-events-none">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/50 backdrop-blur-md border border-white/10">
                <span className={`w-1.5 h-1.5 rounded-full ${callStatus === "connected" ? "bg-emerald-400 animate-pulse" : "bg-amber-300 animate-pulse"}`} />
                <span className="text-white text-xs font-medium max-w-[180px] truncate">{displayName}</span>
                {callStatus === "connected" && <span className="text-cyan-200 text-xs tabular-nums">{formatDuration(duration)}</span>}
              </div>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 overflow-y-auto">
            {/* blue / cyan atmospheric lighting */}
            <div className="absolute inset-0 pointer-events-none" style={{ background: "radial-gradient(75% 50% at 50% 28%, rgba(47,123,255,0.18), transparent 70%), radial-gradient(60% 40% at 50% 100%, rgba(34,211,238,0.1), transparent 70%), linear-gradient(180deg, #060b16 0%, #020409 75%)" }} />
            <div className="absolute inset-0 opacity-[0.035] pointer-events-none" style={{ backgroundImage: GRAIN }} />
            <div className="relative flex flex-col items-center">
              <div className="relative">
                {!isMuted && callStatus === "connected" && (
                  <>
                    <div className="absolute -inset-3 rounded-full border border-cyan-300/20 animate-ping [animation-duration:1.8s]" />
                    <div className="absolute -inset-7 rounded-full border border-[#2f7bff]/15 animate-ping [animation-duration:1.8s] [animation-delay:0.4s]" />
                  </>
                )}
                <div className="relative w-32 h-32 landscape:w-24 landscape:h-24 rounded-full bg-gradient-to-br from-[#2f7bff] via-[#0ea5e9] to-[#22d3ee] flex items-center justify-center text-4xl landscape:text-3xl font-bold text-white shadow-[0_0_60px_-12px_rgba(47,123,255,0.8)] ring-1 ring-white/20 overflow-hidden">
                  {peerAvatar ? (
                    <img src={peerAvatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    displayName.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#060b16]/90 backdrop-blur border border-white/15 flex items-center justify-center">
                  <Lock className="w-3.5 h-3.5 text-cyan-200" />
                </div>
              </div>

              <h2 className="text-white text-2xl landscape:text-xl font-bold tracking-tight mt-8 landscape:mt-4">{displayName}</h2>
              <p className="text-white/45 text-sm mt-1">Flopram · End-to-end encrypted</p>

              <div className="mt-6 landscape:mt-3 flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/[0.06] border border-white/10 backdrop-blur-xl">
                <span className={`w-2 h-2 rounded-full ${callStatus === "connected" ? "bg-emerald-400 animate-pulse" : "bg-amber-300 animate-pulse"}`} />
                <span className="text-white/85 text-xs font-medium tracking-wide tabular-nums">{statusText}</span>
              </div>

              {callStatus === "connected" && !isMuted && (
                <div className="mt-8 landscape:mt-4 flex items-end gap-1 h-8" aria-hidden>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span
                      key={i}
                      className="w-1 rounded-full bg-cyan-200/80 animate-[wave_1s_ease-in-out_infinite]"
                      style={{ height: `${16 + ((i * 7) % 16)}px`, animationDelay: `${i * 150}ms` }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* top bar */}
      <div className="relative z-10 flex items-center justify-between px-4 py-3 landscape:py-2">
        <button
          onClick={() => setIsMinimized(true)}
          className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-xl border border-white/10 text-white/80 flex items-center justify-center hover:bg-black/65 active:scale-95 transition-all"
          aria-label="Minimize call"
        >
          <Minimize2 className="w-4 h-4" />
        </button>

        <StatusPill />

        <button
          onClick={() => { setMoreOpen((v) => !v); setAddOpen(false); }}
          className="w-9 h-9 rounded-full bg-black/45 backdrop-blur-xl border border-white/10 text-white/80 flex items-center justify-center hover:bg-black/65 active:scale-95 transition-all"
          aria-label="Call options"
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* floating participant preview (local) */}
      <div
        className={`absolute z-20 overflow-hidden bg-[#060b16] border border-cyan-200/25 shadow-[0_18px_44px_-12px_rgba(47,123,255,0.55)] ${
          isVideo
            ? "bottom-36 landscape:bottom-auto landscape:top-1/2 landscape:-translate-y-1/2 right-4 landscape:right-6 w-28 h-36 rounded-[20px]"
            : "bottom-36 landscape:bottom-auto landscape:top-1/2 landscape:-translate-y-1/2 right-4 landscape:right-6 w-24 h-24 rounded-full"
        }`}
      >
        {isVideo ? (
          <>
            <video ref={localVideoRef} autoPlay playsInline muted className={`w-full h-full object-cover ${isVideoOff ? "invisible" : ""}`} />
            {isVideoOff && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-[#0d1830] to-[#04060d]">
                <span className="w-10 h-10 rounded-full bg-white/10 border border-white/10 flex items-center justify-center text-sm font-bold text-white overflow-hidden">
                  {user?.avatar ? (
                    <img src={resolveMediaUrl(user.avatar)} alt="" className="w-full h-full object-cover" />
                  ) : (
                    (user?.username || "?").charAt(0).toUpperCase()
                  )}
                </span>
                <VideoOff className="w-3.5 h-3.5 text-white/40" />
              </div>
            )}
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0d1830] to-[#04060d]">
            <span className="w-12 h-12 rounded-full bg-gradient-to-br from-[#2f7bff] to-[#0ea5e9] flex items-center justify-center text-lg font-bold text-white overflow-hidden ring-1 ring-white/20">
              {user?.avatar ? (
                <img src={resolveMediaUrl(user.avatar)} alt="" className="w-full h-full object-cover" />
              ) : (
                (user?.username || "?").charAt(0).toUpperCase()
              )}
            </span>
          </div>
        )}
        {isScreenSharing && (
          <span className="absolute top-2 left-2 text-[10px] font-semibold tracking-wide px-2 py-1 rounded-full bg-cyan-400 text-[#020409]">Sharing</span>
        )}
        <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[9px] font-medium tracking-wide px-2 py-0.5 rounded-full bg-black/55 text-white/80 backdrop-blur">
          You{isMuted ? " · muted" : ""}
        </span>
      </div>

      {/* floating glass control dock */}
      <div className="relative z-10 mt-auto px-4 pb-6 landscape:pb-3 pt-4">
        {/* popovers */}
        {moreOpen && (
          <div className="mx-auto max-w-[420px] mb-2 p-1.5 rounded-3xl bg-[#0a0f1c]/95 backdrop-blur-2xl border border-white/10 shadow-2xl animate-pop-in">
            <button onClick={() => { setIsMinimized(true); setMoreOpen(false); }} className="w-full px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] flex items-center gap-3 text-left">
              <Minimize2 className="w-4 h-4 text-white/70" />
              <span className="text-sm text-white">Minimize call</span>
            </button>
            {isVideo && (
              <button onClick={toggleScreenShare} className="w-full px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] flex items-center gap-3 text-left">
                <MonitorUp className="w-4 h-4 text-white/70" />
                <span className="text-sm text-white">{isScreenSharing ? "Stop sharing" : "Share screen"}</span>
                {isScreenSharing && <span className="ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full bg-cyan-400/15 border border-cyan-300/25 text-cyan-200">ON</span>}
              </button>
            )}
          </div>
        )}
        {addOpen && (
          <div className="mx-auto max-w-[420px] mb-2 p-4 rounded-3xl bg-[#0a0f1c]/95 backdrop-blur-2xl border border-white/10 shadow-2xl animate-pop-in">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-full bg-gradient-to-br from-[#2f7bff]/30 to-[#22d3ee]/20 border border-cyan-300/25 flex items-center justify-center flex-shrink-0">
                <UserPlus className="w-4 h-4 text-cyan-100" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">Add people</p>
                <p className="text-xs text-white/50 leading-relaxed mt-0.5">
                  Group calls start from a group chat — open one and tap call to bring everyone in.
                </p>
              </div>
              <button onClick={() => setAddOpen(false)} aria-label="Dismiss" className="ml-auto w-7 h-7 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60 hover:text-white flex-shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="mx-auto max-w-[440px]">
          <div className="flex items-center justify-center gap-2 landscape:gap-1.5 p-2 rounded-full bg-[#0a0f1c]/80 backdrop-blur-2xl border border-white/12 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.08)]">
            <DockButton onClick={toggleMute} label={isMuted ? "Unmute microphone" : "Mute microphone"} active={isMuted}>
              {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </DockButton>

            {isVideo && (
              <DockButton onClick={toggleVideo} label={isVideoOff ? "Turn camera on" : "Turn camera off"} active={isVideoOff}>
                {isVideoOff ? <VideoOff className="w-5 h-5" /> : <VideoIcon className="w-5 h-5" />}
              </DockButton>
            )}

            <DockButton onClick={toggleSpeaker} label={isSpeakerOn ? "Speaker off" : "Speaker on"} active={isSpeakerOn}>
              <Volume2 className="w-5 h-5" />
            </DockButton>

            <DockButton onClick={() => { setAddOpen((v) => !v); setMoreOpen(false); }} label="Add people" active={addOpen}>
              <UserPlus className="w-5 h-5" />
            </DockButton>

            <DockButton onClick={() => { setMoreOpen((v) => !v); setAddOpen(false); }} label="More options" active={moreOpen}>
              <MoreHorizontal className="w-5 h-5" />
            </DockButton>

            {/* End Call — the only strongly red element */}
            <button
              onClick={handleEndCall}
              className="w-14 h-14 rounded-full bg-gradient-to-br from-rose-500 to-red-600 text-white flex items-center justify-center shadow-lg shadow-red-500/35 hover:brightness-110 active:scale-95 transition-all mx-1"
              aria-label="End call"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </div>

          {callStatus === "ringing" && !incoming && (
            <p className="text-center text-white/40 text-xs mt-3 tracking-wide animate-pulse">Ringing…</p>
          )}
        </div>
      </div>

      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <style>{`@keyframes wave { 0%, 100% { transform: scaleY(0.6); } 50% { transform: scaleY(1); } }`}</style>
    </div>
  );
}
