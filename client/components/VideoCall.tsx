"use client";

import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { useSocket } from "@/hooks/useSocket";
import { callsApi } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ToastProvider";
import { resolveMediaUrl } from "@/lib/media";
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
  Camera,
  FlipHorizontal,
  PictureInPicture2,
  Signal,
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
  // ICE can arrive before the offer/answer has been applied on slower mobile networks.
  const pendingIceCandidates = useRef<RTCIceCandidateInit[]>([]);
  const localStream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);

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
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">("user");
  const [videoQuality, setVideoQuality] = useState<"standard" | "high">("standard");
  const [networkState, setNetworkState] = useState<"checking" | "good" | "reconnecting" | "poor">("checking");
  const [remoteVideoPlaying, setRemoteVideoPlaying] = useState(false);
  const [localVideoPlaying, setLocalVideoPlaying] = useState(false);
  const [cameraMessage, setCameraMessage] = useState("");

  const { callUser, acceptCall, sendIceCandidate, endCall } = useSocket({
    onCallAccepted: (data) => {
      if (peerConnection.current && data.signalData) {
        handleRemoteAnswer(data.signalData);
      }
    },
    onIceCandidate: async (data) => {
      if (data.fromUserId === user?.id || !data.candidate) return;
      const pc = peerConnection.current;
      // The callee may receive ICE candidates while the incoming-call screen
      // is still ringing, before the user accepts and a peer connection exists.
      // Queue them instead of dropping them; they are required for reliable
      // connectivity on mobile/carrier networks.
      if (!pc || !pc.remoteDescription) {
        pendingIceCandidates.current.push(data.candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
      } catch (e) {
        console.error("Error adding ICE candidate", e);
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

  const getIceServers = useCallback(async (): Promise<RTCIceServer[]> => {
    try {
      const result = await callsApi.iceServers();
      if (Array.isArray(result?.iceServers) && result.iceServers.length > 0) {
        return result.iceServers as RTCIceServer[];
      }
      throw new Error("TURN configuration missing");
    } catch (error) {
      // Keep direct peer-to-peer calling available if the managed relay is
      // temporarily unavailable. Calls may fail on restrictive NATs until
      // Cloudflare TURN is configured and reachable.
      console.warn("Managed TURN unavailable; using STUN-only fallback", error);
      return [
        { urls: "stun:stun.cloudflare.com:3478" },
        { urls: "stun:stun.l.google.com:19302" },
      ];
    }
  }, []);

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
    remoteStreamRef.current = null;
    pendingIceCandidates.current = [];
    setRemoteMediaStream(null);
    setRemoteAudioBoosted(false);
    setAudioBlocked(false);
    setHasRemoteVideo(false);
    setRemoteVideoPlaying(false);
    setLocalVideoPlaying(false);
    setNetworkState("checking");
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
      const iceServers = await getIceServers();
      const pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 8 });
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
        // Do not assume the browser supplies event.streams[0]. Some mobile
        // WebViews deliver valid tracks with an empty streams array.
        const s = event.streams?.[0] || remoteStreamRef.current || new MediaStream();
        if (!s.getTracks().some((track) => track.id === event.track.id)) s.addTrack(event.track);
        remoteStreamRef.current = s;
        setRemoteMediaStream(s);
        setRemoteMediaRevision((revision) => revision + 1);

        if (event.track.kind === "video") {
          setHasRemoteVideo(event.track.readyState === "live" && event.track.enabled);
          event.track.addEventListener("unmute", () => setHasRemoteVideo(true));
          event.track.addEventListener("mute", () => setHasRemoteVideo(false));
          event.track.addEventListener("ended", () => setHasRemoteVideo(false));
          // Attach immediately as well as through the React effect. This avoids
          // a blank first frame when a track arrives before the next render.
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = s;
            void remoteVideoRef.current.play().then(() => setRemoteVideoPlaying(true)).catch(() => {});
          }
        }

        const loud = playRemoteLoud(s, s.id);
        setRemoteAudioBoosted(loud);
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          setCallStatus("connected");
          setNetworkState("good");
        } else if (pc.connectionState === "connecting" || pc.connectionState === "disconnected") {
          setNetworkState("reconnecting");
        } else if (pc.connectionState === "failed") {
          setNetworkState("poor");
          // Give ICE one restart attempt before ending the call. Mobile
          // networks frequently change paths between Wi-Fi and cellular.
          try { pc.restartIce(); } catch {}
        }
      };
      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
          setNetworkState("good");
        } else if (pc.iceConnectionState === "checking" || pc.iceConnectionState === "disconnected") {
          setNetworkState("reconnecting");
        } else if (pc.iceConnectionState === "failed") {
          setNetworkState("poor");
          try { pc.restartIce(); } catch {}
        }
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
        video: type === "video" ? { ...FRONT_CAMERA_CONSTRAINTS, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } } : false,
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

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription || pendingIceCandidates.current.length === 0) return;
    const candidates = pendingIceCandidates.current.splice(0);
    for (const candidate of candidates) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (error) {
        console.warn("Skipping an ICE candidate that could not be applied", error);
      }
    }
  }, []);

  const handleRemoteAnswer = useCallback(async (answer: RTCSessionDescriptionInit) => {
    if (peerConnection.current) {
      await peerConnection.current.setRemoteDescription(new RTCSessionDescription(answer));
      await flushPendingIce(peerConnection.current);
      // Receiving an SDP answer confirms signalling only. The call is not
      // connected until ICE/DTLS establishes the peer connection.
    }
  }, [flushPendingIce]);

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
      // Apply candidates that arrived while the incoming-call UI was ringing.
      await flushPendingIce(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (callerId) acceptCall({ chatId, callerId, signalData: answer });
      // Do not report "connected" merely because the answer was sent. The
      // RTCPeerConnection state handler owns the connected transition.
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
  }, [type, initialSignal, callerId, chatId, acceptCall, createPeerConnection, addToast, cleanup, onAnswered, flushPendingIce]);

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

  const flipCamera = async () => {
    const track = localStream.current?.getVideoTracks()[0];
    if (!track || track.readyState !== "live") {
      setCameraMessage("Camera is not available. Turn video on or check camera permission.");
      return;
    }
    const next = cameraFacing === "user" ? "environment" : "user";
    try {
      await track.applyConstraints({ facingMode: { ideal: next } });
      setCameraFacing(next);
      setCameraMessage("");
    } catch {
      setCameraMessage("This device does not support switching cameras during a call.");
    }
  };

  const changeVideoQuality = async () => {
    const next = videoQuality === "standard" ? "high" : "standard";
    const maxBitrate = next === "high" ? 1800000 : 650000;
    const maxFramerate = next === "high" ? 30 : 20;
    try {
      const sender = peerConnection.current?.getSenders().find((item) => item.track?.kind === "video");
      if (sender) {
        const parameters = sender.getParameters();
        if (!parameters.encodings?.length) parameters.encodings = [{}];
        parameters.encodings[0].maxBitrate = maxBitrate;
        parameters.encodings[0].maxFramerate = maxFramerate;
        await sender.setParameters(parameters);
      }
      setVideoQuality(next);
    } catch {
      setCameraMessage("Video quality could not be changed on this device.");
    }
  };

  const togglePictureInPicture = async () => {
    const video = remoteVideoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (document.pictureInPictureEnabled && video.readyState >= 2) await video.requestPictureInPicture();
      else setCameraMessage("Picture-in-picture is not supported by this browser.");
    } catch {
      setCameraMessage("Picture-in-picture could not be started.");
    }
    setMoreOpen(false);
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
            <video ref={remoteVideoRef} autoPlay playsInline muted onPlaying={() => setRemoteVideoPlaying(true)} onPause={() => setRemoteVideoPlaying(false)} className="w-full h-full object-cover" />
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

      {isVideo && callStatus === "connected" && (
        <div className="absolute top-16 left-4 z-20 flex items-center gap-2 rounded-full bg-black/55 border border-white/10 px-3 py-1.5 backdrop-blur-xl">
          <span className={`h-1.5 w-1.5 rounded-full ${networkState === "good" ? "bg-emerald-400" : networkState === "poor" ? "bg-rose-400" : "bg-amber-300"}`} />
          <span className="text-[11px] text-white/75">{networkState === "good" ? "Good connection" : networkState === "poor" ? "Weak connection" : "Reconnecting"}</span>
          <span className="text-[10px] text-white/45">{remoteVideoPlaying ? "Video live" : "Waiting for video"}</span>
        </div>
      )}
      {cameraMessage && (
        <div className="absolute top-28 left-1/2 -translate-x-1/2 z-30 max-w-[min(90vw,360px)] rounded-xl bg-amber-400/95 px-3 py-2 text-center text-xs font-medium text-black shadow-xl">
          {cameraMessage}
          <button onClick={() => setCameraMessage("")} className="ml-2 underline">Dismiss</button>
        </div>
      )}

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
            <video ref={localVideoRef} autoPlay playsInline muted onPlaying={() => setLocalVideoPlaying(true)} onPause={() => setLocalVideoPlaying(false)} className={`w-full h-full object-cover ${isVideoOff ? "invisible" : ""}`} />
            {(!localVideoPlaying && !isVideoOff) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-[#0d1830] to-[#04060d]">
                <Camera className="w-5 h-5 text-white/45" />
                <span className="text-[10px] text-white/60">{localStreamReady ? "Starting camera…" : "Camera not ready"}</span>
              </div>
            )}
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
              <button onClick={flipCamera} className="w-full px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] flex items-center gap-3 text-left">
                <FlipHorizontal className="w-4 h-4 text-white/70" />
                <span className="text-sm text-white">Switch camera</span>
              </button>
            )}
            {isVideo && (
              <button onClick={changeVideoQuality} className="w-full px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] flex items-center gap-3 text-left">
                <Signal className="w-4 h-4 text-white/70" />
                <span className="text-sm text-white">Video quality: {videoQuality === "standard" ? "Standard" : "High"}</span>
              </button>
            )}
            {isVideo && (
              <button onClick={togglePictureInPicture} className="w-full px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] flex items-center gap-3 text-left">
                <PictureInPicture2 className="w-4 h-4 text-white/70" />
                <span className="text-sm text-white">Picture in picture</span>
              </button>
            )}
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
