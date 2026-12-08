import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pause, Play, Volume2 } from "lucide-react";
import { formatDuration } from "@/lib/chat-types";
import { getVoiceNote } from "@/lib/voice-notes-fn";

interface VoiceNotePlayerProps {
  voiceNoteId: string;
  durationMs: number;
}

function base64ToBlobUrl(base64: string, mimeType: string): string | null {
  try {
    const marker = ";base64,";
    const markerIndex = base64.indexOf(marker);
    const cleanBase64 = (markerIndex !== -1 ? base64.slice(markerIndex + marker.length) : base64).replace(
      /\s+/g,
      "",
    );
    const binary = atob(cleanBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function VoiceNotePlayer({ voiceNoteId, durationMs }: VoiceNotePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["voice-note", voiceNoteId],
    queryFn: () => getVoiceNote({ data: { voiceNoteId } }),
    staleTime: Infinity,
    retry: 1,
  });

  const audioUrl = useMemo(() => {
    if (!data?.audioBase64) return null;
    return base64ToBlobUrl(data.audioBase64, data.mimeType);
  }, [data?.audioBase64, data?.mimeType]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const totalMs = data?.durationMs ?? durationMs;
  const progressPct = totalMs > 0 ? Math.min(100, (currentMs / totalMs) * 100) : 0;

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  if (isError) {
    return (
      <div className="message-bubble flex items-center gap-2 text-xs text-muted-foreground">
        <Volume2 className="h-4 w-4" />
        <span>Voice note unavailable</span>
      </div>
    );
  }

  return (
    <div className="message-bubble flex min-w-[220px] max-w-[300px] items-center gap-3">
      {audioUrl ? (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onTimeUpdate={(event) => {
            setCurrentMs(event.currentTarget.currentTime * 1000);
          }}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentMs(0);
          }}
          onPause={() => setIsPlaying(false)}
        />
      ) : null}

      <button
        type="button"
        disabled={isLoading || !audioUrl}
        onClick={() => void togglePlayback()}
        aria-label={isPlaying ? "Pause voice note" : "Play voice note"}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-foreground bg-card text-foreground shadow-[2px_2px_0_var(--foreground)] transition-transform hover:translate-x-[1px] hover:translate-y-[1px] disabled:opacity-50"
      >
        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 pl-0.5" />}
      </button>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="h-2 w-full overflow-hidden rounded-full border border-foreground/40 bg-secondary">
          <div
            className="h-full bg-foreground transition-[width] duration-100"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] font-semibold text-foreground/80">
          <span>{isLoading ? "Loading..." : isPlaying ? "Playing" : "Voice note"}</span>
          <span>
            {isPlaying || currentMs > 0 ? formatDuration(currentMs) : formatDuration(totalMs)}
          </span>
        </div>
      </div>
    </div>
  );
}
