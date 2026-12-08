import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { VideoOff } from "lucide-react";
import { formatDuration } from "@/lib/chat-types";
import { getVoiceNote } from "@/lib/voice-notes-fn";

interface VideoNotePlayerProps {
  videoNoteId: string;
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

export function VideoNotePlayer({ videoNoteId, durationMs }: VideoNotePlayerProps) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["voice-note", videoNoteId],
    queryFn: () => getVoiceNote({ data: { voiceNoteId: videoNoteId } }),
    staleTime: Infinity,
    retry: 1,
  });

  const videoUrl = useMemo(() => {
    if (!data?.audioBase64) return null;
    return base64ToBlobUrl(data.audioBase64, data.mimeType);
  }, [data?.audioBase64, data?.mimeType]);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  if (isLoading) {
    return (
      <div
        className="attachment-image flex items-center justify-center text-xs text-muted-foreground"
        aria-label="Loading video note"
      >
        Loading video note...
      </div>
    );
  }

  if (isError || !videoUrl) {
    return (
      <div className="attachment-image flex flex-col items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <VideoOff className="h-5 w-5" />
        <span>Video note unavailable</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <video
        src={videoUrl}
        controls
        playsInline
        preload="metadata"
        className="attachment-image bg-black"
      />
      <span className="px-1 text-[11px] font-medium text-muted-foreground">
        Video note · {formatDuration(data?.durationMs ?? durationMs)}
      </span>
    </div>
  );
}
