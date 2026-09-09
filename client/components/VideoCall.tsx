"use client";

import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { useSocket } from "@/hooks/useSocket";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ToastProvider";
import { resolveMediaUrl } from "@/lib/media";
import { MIC_CONSTRAINTS, FRONT_CAMERA_CONSTRAINTS, playRemoteLoud, stopRemoteLoud } from "@/lib/callAudio";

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
  const localStream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);

  const [callStatus, setCallStatus] = useState<CallStatus>(incoming ? "ringing" : "ringing");
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(type === "video");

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
      ],
    }),
    []
  );

  const cleanup = useCallback(() => {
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
  }, []);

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

      pc.ontrack = (event) => {
        const s = event.streams[0];
        if (!s) return;
        const hasVideo = s.getVideoTracks().length > 0 && s.getVideoTracks().some((t) => t.enabled);
        setHasRemoteVideo(hasVideo);
        // Boosted gain path owns playback when available (much louder on
        // phone earpieces); the elements stay as fallback and for video.
        const loud = playRemoteLoud(s, s.id);
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = s;
          remoteVideoRef.current.muted = loud;
        }
        if (remoteAudioRef.current) {
          if (loud) {
            try { remoteAudioRef.current.pause(); } catch {}
            remoteAudioRef.current.srcObject = null;
          } else {
            remoteAudioRef.current.srcObject = s;
          }
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
          // Attempt ICE restart on failure
          if (pc.connectionState === "failed") {
            try { pc.restartIce(); } catch {}
          } else {
            setCallStatus("ended");
            cleanup();
          }
        }
        if (pc.connectionState === "connected") setCallStatus("connected");
      };

      // Handle network changes for ICE restart
      const handleOnline = () => {
        if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
          try { pc.restartIce(); } catch {}
        }
      };
      window.addEventListener("online", handleOnline);

      return pc;
    },
    [calleeId, callerId, incoming, sendIceCandidate, cleanup, servers]
  );

  const startCall = useCallback(async () => {
    try {
      setCallStatus("connecting");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: MIC_CONSTRAINTS,
        video: type === "video" ? FRONT_CAMERA_CONSTRAINTS : false,
      });
      localStream.current = stream;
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
      setCallStatus("connected");
    }
  }, []);

  const answerCall = useCallback(async () => {
    try {
      setCallStatus("connecting");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: MIC_CONSTRAINTS,
        video: type === "video" ? FRONT_CAMERA_CONSTRAINTS : false,
      });
      localStream.current = stream;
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
      setCallStatus("connected");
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
    return () => cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    const next = !isMuted;
    localStream.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    setIsMuted(next);
  };

  const toggleVideo = () => {
    const next = !isVideoOff;
    localStream.current?.getVideoTracks().forEach((t) => (t.enabled = !next));
    setIsVideoOff(next);
  };

  const toggleSpeaker = async () => {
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
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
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

  // ——— Ended ———
  if (callStatus === "ended") {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
        <div className="w-full max-w-sm bg-[#1a1a1e] rounded-[28px] border border-white/10 shadow-2xl p-8 text-center">
          <div className="w-16 h-16 mx-auto rounded-full bg-white/5 border border-white/10 flex items-center justify-center mb-4">
            <svg className="w-7 h-7 text-white/60" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 8l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M5 3a2 2 0 00-2 2v1c0 8.284 6.716 15 15 15h1a2 2 0 002-2v-3.28a1 1 0 00-.684-.948l-4.493-1.498a1 1 0 00-1.21.502l-1.13 2.257a11.042 11.042 0 01-5.516-5.517l2.257-1.128a1 1 0 00.502-1.21L9.228 3.683A1 1 0 008.279 3H5z" />
            </svg>
          </div>
          <p className="text-white font-semibold">Call ended</p>
          <p className="text-white/50 text-sm mt-1">{duration > 0 ? formatDuration(duration) : "No answer"}</p>
          <button
            onClick={onClose}
            className="mt-6 w-full py-3 bg-white text-black rounded-full font-medium hover:bg-white/90 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  // ——— Minimized ———
  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-[100] w-[min(300px,calc(100vw-2rem))] bg-[#1a1a1e] rounded-[20px] shadow-2xl border border-white/10 overflow-hidden">
        <div className="relative bg-black">
          {type === "video" && hasRemoteVideo ? (
            <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-44 object-cover" />
          ) : (
            <div className="h-32 flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#1e1e24] to-black">
              <div className="w-14 h-14 rounded-full bg-white/10 border border-white/10 flex items-center justify-center text-white font-bold overflow-hidden">
                {peerAvatar ? (
                  <img src={peerAvatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  displayName.charAt(0).toUpperCase()
                )}
              </div>
              <p className="text-white text-sm font-medium">{displayName}</p>
              <p className="text-white/50 text-xs">{statusText}</p>
            </div>
          )}
          <button
            onClick={() => setIsMinimized(false)}
            className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 backdrop-blur text-white flex items-center justify-center hover:bg-black/80"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 20v-4m0 4h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
            </svg>
          </button>
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-2">
            <button onClick={toggleMute} className={`w-9 h-9 rounded-full flex items-center justify-center ${isMuted ? "bg-red-500 text-white" : "bg-white/15 text-white backdrop-blur"}`}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={isMuted ? "M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" : "M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"} />
              </svg>
            </button>
            <button onClick={handleEndCall} className="w-9 h-9 rounded-full bg-red-500 text-white flex items-center justify-center">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 8l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M5 3a2 2 0 00-2 2v1c0 8.284 6.716 15 15 15h1a2 2 0 002-2v-3.28a1 1 0 00-.684-.948l-4.493-1.498a1 1 0 00-1.21.502l-1.13 2.257a11.042 11.042 0 01-5.516-5.517l2.257-1.128a1 1 0 00.502-1.21L9.228 3.683A1 1 0 008.279 3H5z" />
              </svg>
            </button>
          </div>
        </div>
        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      </div>
    );
  }

  // ——— Incoming ringing (needs Accept/Decline) ———
  if (callStatus === "ringing" && incoming) {
    return (
      <div className="fixed inset-0 z-[100] bg-[#050508] flex flex-col overflow-hidden">
        <div className="absolute inset-0">
          <div className="absolute inset-0 bg-gradient-to-b from-[#1a1a2e]/60 via-[#0a0a0f] to-black" />
          <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")` }} />
        </div>

        <div className="relative flex-1 flex flex-col items-center justify-center px-6 py-10 text-center">
          <p className="text-white/40 text-[11px] tracking-[0.2em] uppercase font-medium mb-8">Incoming {type} call</p>

          <div className="relative mb-6">
            <div className="absolute inset-0 rounded-full bg-white/5 animate-ping [animation-duration:2s]" style={{ transform: "scale(1.25)" }} />
            <div className="absolute inset-0 rounded-full border border-white/10 animate-pulse" style={{ transform: "scale(1.18)" }} />
            <div className="relative w-28 h-28 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-3xl font-bold text-white shadow-2xl ring-1 ring-white/20 overflow-hidden">
              {peerAvatar ? (
                <img src={peerAvatar} alt="" className="w-full h-full object-cover" />
              ) : (
                displayName.charAt(0).toUpperCase()
              )}
            </div>
            <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-green-500 border-[3px] border-[#0a0a0f] flex items-center justify-center">
              {type === "video" ? (
                <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
              )}
            </div>
          </div>

          <h2 className="text-white text-[28px] font-semibold tracking-tight">{displayName}</h2>
          <p className="text-white/50 text-sm mt-1">Flopram • End-to-end encrypted</p>

          <div className="mt-10 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
            <span className="text-white/60 text-xs tracking-wide">{type === "video" ? "Video" : "Voice"} call</span>
          </div>
        </div>

        <div className="relative px-6 pb-10 pt-6">
          <div className="mx-auto max-w-sm flex items-center justify-between gap-6">
            <div className="flex flex-col items-center gap-2">
              <button
                onClick={declineCall}
                className="w-[64px] h-[64px] rounded-full bg-[#ff3b30] text-white flex items-center justify-center shadow-lg shadow-red-500/20 hover:bg-[#ff2d20] active:scale-95 transition-all"
                aria-label="Decline"
              >
                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 8l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M5 3a2 2 0 00-2 2v1c0 8.284 6.716 15 15 15h1a2 2 0 002-2v-3.28a1 1 0 00-.684-.948l-4.493-1.498a1 1 0 00-1.21.502l-1.13 2.257a11.042 11.042 0 01-5.516-5.517l2.257-1.128a1 1 0 00.502-1.21L9.228 3.683A1 1 0 008.279 3H5z" />
                </svg>
              </button>
              <span className="text-white/60 text-xs">Decline</span>
            </div>

            <div className="flex flex-col items-center gap-2">
              <button
                onClick={answerCall}
                className="w-[64px] h-[64px] rounded-full bg-[#34c759] text-white flex items-center justify-center shadow-lg shadow-green-500/25 hover:bg-[#30b753] active:scale-95 transition-all"
                aria-label="Accept"
              >
                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
              </button>
              <span className="text-white/60 text-xs">Accept</span>
            </div>
          </div>

          <div className="mt-8 flex items-center justify-center gap-2">
            <button className="w-10 h-10 rounded-full bg-white/10 backdrop-blur border border-white/10 text-white/80 flex items-center justify-center hover:bg-white/15 transition-colors" title="Message">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </button>
            <span className="text-white/30 text-xs ml-1">Swipe to reply</span>
          </div>
        </div>

        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      </div>
    );
  }

  // ——— Fullscreen active / outgoing ringing ———
  const isVideo = type === "video";

  return (
    <div className="fixed inset-0 z-[100] bg-black flex flex-col overflow-hidden">
      {/* Remote */}
      <div className="absolute inset-0 bg-[#050508]">
        {isVideo ? (
          <>
            <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
            {!hasRemoteVideo && callStatus !== "connected" && (
              <div className="absolute inset-0 bg-gradient-to-b from-[#0f0f1a] via-[#0a0a0f] to-black flex flex-col items-center justify-center p-6">
                <div className="relative mb-6">
                  <div className="absolute inset-0 rounded-full bg-white/5 animate-ping [animation-duration:2.2s]" style={{ transform: "scale(1.2)" }} />
                  <div className="w-28 h-28 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-3xl font-bold text-white shadow-xl ring-1 ring-white/15">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                </div>
                <p className="text-white text-xl font-semibold">{displayName}</p>
                <p className="text-white/50 text-sm mt-1">{statusText}</p>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/30 pointer-events-none" />
          </>
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-[#16162a] via-[#0e0e18] to-black flex flex-col items-center justify-center p-6">
            <div className="absolute inset-0 opacity-[0.04]" style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")` }} />
            <div className="relative flex flex-col items-center">
              <div className="relative">
                {!isMuted && callStatus === "connected" && (
                  <>
                    <div className="absolute inset-0 rounded-full border border-white/10 animate-ping [animation-duration:1.8s]" style={{ transform: "scale(1.35)" }} />
                    <div className="absolute inset-0 rounded-full border border-white/5 animate-ping [animation-duration:1.8s] [animation-delay:0.4s]" style={{ transform: "scale(1.55)" }} />
                  </>
                )}
                <div className="relative w-32 h-32 rounded-full bg-gradient-to-br from-violet-500 via-indigo-500 to-indigo-700 flex items-center justify-center text-4xl font-bold text-white shadow-2xl ring-1 ring-white/15 overflow-hidden">
                  {peerAvatar ? (
                    <img src={peerAvatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    displayName.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-white/10 backdrop-blur border border-white/15 flex items-center justify-center">
                  <svg className="w-4 h-4 text-white/80" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                </div>
              </div>

              <h2 className="text-white text-2xl font-semibold tracking-tight mt-8">{displayName}</h2>
              <p className="text-white/50 text-sm mt-1">Flopram • End-to-end encrypted</p>

              <div className="mt-6 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 backdrop-blur">
                <span className={`w-2 h-2 rounded-full ${callStatus === "connected" ? "bg-green-500 animate-pulse" : "bg-amber-400 animate-pulse"}`} />
                <span className="text-white/80 text-xs font-medium tracking-wide">{statusText}</span>
              </div>

              {callStatus === "connected" && !isMuted && (
                <div className="mt-8 flex items-center gap-1">
                  <span className="w-1 h-6 bg-white/80 rounded-full animate-[wave_1s_ease-in-out_infinite]" style={{ animationDelay: "0ms" }} />
                  <span className="w-1 h-8 bg-white/60 rounded-full animate-[wave_1s_ease-in-out_infinite]" style={{ animationDelay: "150ms" }} />
                  <span className="w-1 h-5 bg-white/80 rounded-full animate-[wave_1s_ease-in-out_infinite]" style={{ animationDelay: "300ms" }} />
                  <span className="w-1 h-7 bg-white/60 rounded-full animate-[wave_1s_ease-in-out_infinite]" style={{ animationDelay: "450ms" }} />
                  <span className="w-1 h-4 bg-white/50 rounded-full animate-[wave_1s_ease-in-out_infinite]" style={{ animationDelay: "600ms" }} />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Top bar */}
      <div className="relative z-10 flex items-center justify-between px-4 py-3">
        <button
          onClick={() => setIsMinimized(true)}
          className="w-9 h-9 rounded-full bg-black/40 backdrop-blur border border-white/10 text-white/80 flex items-center justify-center hover:bg-black/60 transition-colors"
          aria-label="Minimize"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/40 backdrop-blur border border-white/10">
          <svg className="w-3.5 h-3.5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
          <span className="text-white/80 text-xs font-medium">Encrypted</span>
          {callStatus === "connected" && <span className="text-white/40 text-xs">• {formatDuration(duration)}</span>}
        </div>

        <div className="w-9" />
      </div>

      {/* Local PiP */}
      <div
        className={`absolute z-10 overflow-hidden bg-[#0a0a0f] border border-white/15 shadow-2xl transition-all ${
          isVideo ? "bottom-[120px] right-4 w-[112px] h-[148px] rounded-[18px]" : "bottom-[120px] right-4 w-[96px] h-[96px] rounded-full"
        } ${isVideoOff ? "hidden" : "flex items-center justify-center"}`}
      >
        <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
        {isVideoOff && (
          <div className="absolute inset-0 bg-[#1a1a1e] flex items-center justify-center">
            <svg className="w-6 h-6 text-white/30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </div>
        )}
        {isScreenSharing && (
          <span className="absolute top-2 left-2 text-[10px] font-medium tracking-wide px-2 py-1 rounded-full bg-green-500 text-white">Sharing</span>
        )}
      </div>

      {/* Bottom controls — glass pill */}
      <div className="relative z-10 mt-auto px-4 pb-8 pt-4">
        <div className="mx-auto max-w-[420px]">
          <div className="flex items-center justify-center gap-2 p-2 rounded-full bg-[#1a1a1e]/90 backdrop-blur-xl border border-white/10 shadow-2xl">
            <button
              onClick={toggleMute}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${isMuted ? "bg-red-500 text-white shadow-lg shadow-red-500/20" : "bg-white/10 text-white hover:bg-white/15 border border-white/10"}`}
              aria-label={isMuted ? "Unmute" : "Mute"}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={isMuted ? "M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" : "M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"} />
              </svg>
            </button>

            {!isVideo && (
              <button
                onClick={toggleSpeaker}
                className={`w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${isSpeakerOn ? "bg-white text-black" : "bg-white/10 text-white hover:bg-white/15 border border-white/10"}`}
                aria-label="Speaker"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                </svg>
              </button>
            )}

            <button
              onClick={handleEndCall}
              className="w-14 h-14 rounded-full bg-[#ff3b30] text-white flex items-center justify-center shadow-lg shadow-red-500/25 hover:bg-[#ff2d20] active:scale-95 transition-all mx-1"
              aria-label="End call"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 8l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M5 3a2 2 0 00-2 2v1c0 8.284 6.716 15 15 15h1a2 2 0 002-2v-3.28a1 1 0 00-.684-.948l-4.493-1.498a1 1 0 00-1.21.502l-1.13 2.257a11.042 11.042 0 01-5.516-5.517l2.257-1.128a1 1 0 00.502-1.21L9.228 3.683A1 1 0 008.279 3H5z" />
              </svg>
            </button>

            {isVideo ? (
              <>
                <button
                  onClick={toggleVideo}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${isVideoOff ? "bg-red-500 text-white" : "bg-white/10 text-white hover:bg-white/15 border border-white/10"}`}
                  aria-label={isVideoOff ? "Turn on camera" : "Turn off camera"}
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={isVideoOff ? "M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z M21 3l-6 6m0 0V3m0 6h6" : "M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"} />
                  </svg>
                </button>
                <button
                  onClick={toggleScreenShare}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${isScreenSharing ? "bg-white text-black" : "bg-white/10 text-white hover:bg-white/15 border border-white/10"}`}
                  aria-label="Share screen"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                </button>
              </>
            ) : (
              <button
                onClick={() => setIsVideoOff(false)}
                className="w-12 h-12 rounded-full bg-white/10 text-white hover:bg-white/15 border border-white/10 flex items-center justify-center active:scale-95 transition-all"
                aria-label="More"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                </svg>
              </button>
            )}
          </div>

          {callStatus === "ringing" && !incoming && (
            <p className="text-center text-white/40 text-xs mt-3 tracking-wide">Ringing…</p>
          )}
        </div>
      </div>

      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <style>{`@keyframes wave { 0%, 100% { transform: scaleY(0.6); } 50% { transform: scaleY(1); } }`}</style>
    </div>
  );
}
