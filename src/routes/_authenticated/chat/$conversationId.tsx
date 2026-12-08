import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ImagePlus, Mic, Send, Square, Trash2, Video, X } from "lucide-react";
import { AttachmentImage } from "@/components/chat/AttachmentImage";
import { AvatarBadge } from "@/components/chat/AvatarBadge";
import { VideoNotePlayer } from "@/components/chat/VideoNotePlayer";
import { VoiceNotePlayer } from "@/components/chat/VoiceNotePlayer";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchConversationById,
  fetchMessages,
  sendMessage,
  sendVideoNoteMessage,
  sendVoiceNoteMessage,
} from "@/lib/chat-api";
import {
  formatDuration,
  formatMessageTime,
  isAllowedImageType,
  MAX_IMAGE_SIZE_BYTES,
  MAX_MESSAGE_LENGTH,
  parseVideoNoteMarker,
  parseVoiceNoteMarker,
  type Message,
} from "@/lib/chat-types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/chat/$conversationId")({
  component: ConversationThreadPage,
});

type MediaNoteKind = "audio" | "video";

interface RecordedMediaNote {
  kind: MediaNoteKind;
  blob: Blob;
  mimeType: string;
  durationMs: number;
  previewUrl: string;
}

function pickSupportedMediaMimeType(kind: MediaNoteKind): string {
  if (typeof MediaRecorder === "undefined") {
    return kind === "video" ? "video/webm" : "audio/webm";
  }
  const candidates =
    kind === "video"
      ? ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]
      : ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return "";
}

function ConversationThreadPage() {
  const { conversationId } = Route.useParams();
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const queryClient = useQueryClient();

  const [body, setBody] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);

  const [recordingKind, setRecordingKind] = useState<MediaNoteKind | null>(null);
  const [recordingMs, setRecordingMs] = useState(0);
  const [recordedMedia, setRecordedMedia] = useState<RecordedMediaNote | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const recordingStartRef = useRef<number>(0);
  const discardRecordingRef = useRef<boolean>(false);

  const stopStreamTracks = () => {
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    setBody("");
    setSelectedFile(null);
    setComposerError(null);
    discardRecordingRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    stopStreamTracks();
    setRecordingKind(null);
    setRecordingMs(0);
    setRecordedMedia((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  }, [conversationId]);

  useEffect(() => {
    return () => {
      discardRecordingRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      stopStreamTracks();
    };
  }, []);

  useEffect(() => {
    if (recordingKind !== "video" || !liveVideoRef.current || !mediaStreamRef.current) return;
    liveVideoRef.current.srcObject = mediaStreamRef.current;
  }, [recordingKind]);

  useEffect(() => {
    if (!recordingKind) return;
    const maxDuration = recordingKind === "video" ? 30_000 : 120_000;
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - recordingStartRef.current;
      setRecordingMs(elapsed);
      if (elapsed >= maxDuration && mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [recordingKind]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const {
    data: details,
    isLoading: detailsLoading,
    isError: detailsError,
  } = useQuery({
    queryKey: ["conversation", conversationId, userId],
    queryFn: () => fetchConversationById(conversationId, userId),
    enabled: Boolean(userId && conversationId),
  });

  const { data: messages = [], isLoading: messagesLoading } = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: () => fetchMessages(conversationId),
    enabled: Boolean(details),
    refetchInterval: 2500,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!conversationId || !details) return;

    const channel = supabase
      .channel(`messages:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const incoming = payload.new as Message;
          queryClient.setQueryData<Message[]>(["messages", conversationId], (prev = []) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
          void queryClient.invalidateQueries({ queryKey: ["conversations", userId] });
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void queryClient.invalidateQueries({ queryKey: ["messages", conversationId] });
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, details, queryClient, userId]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, conversationId]);

  const sendMutation = useMutation({
    mutationFn: () =>
      sendMessage({
        conversationId,
        senderId: userId,
        body,
        attachmentFile: selectedFile,
      }),
    onSuccess: (created) => {
      setBody("");
      setSelectedFile(null);
      setComposerError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      queryClient.setQueryData<Message[]>(["messages", conversationId], (prev = []) => {
        if (prev.some((m) => m.id === created.id)) return prev;
        return [...prev, created];
      });
      void queryClient.invalidateQueries({ queryKey: ["conversations", userId] });
    },
    onError: (error) => {
      setComposerError(error instanceof Error ? error.message : "Could not send message.");
    },
  });

  const sendMediaMutation = useMutation({
    mutationFn: (media: RecordedMediaNote) =>
      media.kind === "video"
        ? sendVideoNoteMessage({
            conversationId,
            senderId: userId,
            blob: media.blob,
            mimeType: media.mimeType,
            durationMs: media.durationMs,
          })
        : sendVoiceNoteMessage({
            conversationId,
            senderId: userId,
            blob: media.blob,
            mimeType: media.mimeType,
            durationMs: media.durationMs,
          }),
    onSuccess: (created) => {
      setRecordedMedia((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewUrl);
        return null;
      });
      setComposerError(null);
      queryClient.setQueryData<Message[]>(["messages", conversationId], (prev = []) => {
        if (prev.some((m) => m.id === created.id)) return prev;
        return [...prev, created];
      });
      void queryClient.invalidateQueries({ queryKey: ["conversations", userId] });
    },
    onError: (error) => {
      setComposerError(error instanceof Error ? error.message : "Could not send media note.");
    },
  });

  const startRecording = async (kind: MediaNoteKind) => {
    setComposerError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setComposerError("Media recording is not supported in this browser.");
      return;
    }

    try {
      const constraints: MediaStreamConstraints =
        kind === "video"
          ? {
              audio: true,
              video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
            }
          : { audio: true };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      mediaStreamRef.current = stream;
      mediaChunksRef.current = [];
      discardRecordingRef.current = false;

      const chosenMime = pickSupportedMediaMimeType(kind);
      const recorder = new MediaRecorder(stream, {
        ...(chosenMime ? { mimeType: chosenMime } : {}),
        audioBitsPerSecond: 32000,
        ...(kind === "video" ? { videoBitsPerSecond: 350000 } : {}),
      });

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          mediaChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stopStreamTracks();
        setRecordingKind(null);
        const durationMs = Math.max(200, Date.now() - recordingStartRef.current);
        setRecordingMs(0);

        if (discardRecordingRef.current) {
          mediaChunksRef.current = [];
          return;
        }

        const fallbackMime = kind === "video" ? "video/webm" : "audio/webm";
        const mimeType = recorder.mimeType || chosenMime || fallbackMime;
        const blob = new Blob(mediaChunksRef.current, { type: mimeType });
        mediaChunksRef.current = [];

        if (blob.size === 0) {
          setComposerError("Recording was empty. Try again.");
          return;
        }

        const nextPreviewUrl = URL.createObjectURL(blob);
        setRecordedMedia((prev) => {
          if (prev) URL.revokeObjectURL(prev.previewUrl);
          return { kind, blob, mimeType, durationMs, previewUrl: nextPreviewUrl };
        });
      };

      mediaRecorderRef.current = recorder;
      recordingStartRef.current = Date.now();
      setRecordingMs(0);
      setRecordingKind(kind);
      recorder.start(250);
    } catch (error) {
      stopStreamTracks();
      setRecordingKind(null);
      setComposerError(
        error instanceof Error
          ? error.message
          : kind === "video"
            ? "Camera/microphone permission was denied."
            : "Microphone permission was denied.",
      );
    }
  };

  const stopRecording = (discard: boolean) => {
    discardRecordingRef.current = discard;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else {
      stopStreamTracks();
      setRecordingKind(null);
      setRecordingMs(0);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setComposerError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) return;

    if (!isAllowedImageType(file.type)) {
      setComposerError("Please choose a JPEG, PNG, WebP, GIF, or AVIF image.");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setComposerError("Image must be 5 MB or smaller.");
      event.target.value = "";
      return;
    }

    setSelectedFile(file);
  };

  const isSending = sendMutation.isPending || sendMediaMutation.isPending;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isSending) return;
    if (recordedMedia) {
      setComposerError(null);
      sendMediaMutation.mutate(recordedMedia);
      return;
    }
    if (!body.trim() && !selectedFile) return;
    setComposerError(null);
    sendMutation.mutate();
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!sendMutation.isPending && (body.trim().length > 0 || selectedFile !== null)) {
        setComposerError(null);
        sendMutation.mutate();
      }
    }
  };

  if (detailsLoading) {
    return (
      <section className="chat-main glass-panel">
        <div className="chat-main-empty">
          <p className="text-sm font-medium text-muted-foreground">Loading conversation...</p>
        </div>
      </section>
    );
  }

  if (detailsError || !details) {
    return (
      <section className="chat-main glass-panel">
        <div className="chat-main-empty">
          <div className="max-w-sm">
            <h1 className="font-display text-xl font-bold">Conversation not found</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This conversation does not exist or you are not a participant.
            </p>
            <Link to="/chat" className="neo-button mt-5 text-sm no-underline">
              Back to chats
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const { otherUser } = details;

  return (
    <section className="chat-main glass-panel">
      <header className="flex items-center justify-between gap-3 border-b border-foreground/15 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/chat"
            aria-label="Back to conversations"
            className="mobile-back text-button rounded-xl p-1.5 text-foreground no-underline"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <AvatarBadge id={otherUser.id} name={otherUser.display_name} tiny />
          <div className="min-w-0">
            <h1 className="truncate font-display text-base font-bold">{otherUser.display_name}</h1>
            <p className="truncate text-xs text-muted-foreground">
              {otherUser.username ? `@${otherUser.username}` : "Private conversation"}
            </p>
          </div>
        </div>
      </header>

      <div className="chat-message-list">
        {messagesLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading messages...</p>
        ) : messages.length === 0 ? (
          <div className="my-auto py-12 text-center">
            <p className="text-sm font-medium text-muted-foreground">
              No messages yet. Say hi to {otherUser.display_name}!
            </p>
          </div>
        ) : (
          messages.map((message) => {
            const isMine = message.sender_id === userId;
            const voiceNote = parseVoiceNoteMarker(message.body);
            const videoNote = parseVideoNoteMarker(message.body);
            return (
              <div key={message.id} className={cn("message-row", isMine && "message-row--mine")}>
                {message.attachment_path ? (
                  <AttachmentImage
                    path={message.attachment_path}
                    alt={`Image shared by ${isMine ? "you" : otherUser.display_name}`}
                  />
                ) : null}
                {voiceNote ? (
                  <VoiceNotePlayer voiceNoteId={voiceNote.id} durationMs={voiceNote.durationMs} />
                ) : videoNote ? (
                  <VideoNotePlayer videoNoteId={videoNote.id} durationMs={videoNote.durationMs} />
                ) : message.body.trim().length > 0 ? (
                  <div className="message-bubble text-sm leading-relaxed">{message.body}</div>
                ) : null}
                <span className="px-1 text-[11px] text-muted-foreground">
                  {formatMessageTime(message.created_at)}
                </span>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      <form onSubmit={handleSubmit} className="message-composer flex flex-col gap-2.5">
        {previewUrl && selectedFile ? (
          <div className="flex items-center gap-3 rounded-xl border border-foreground/20 bg-card/80 p-2">
            <img
              src={previewUrl}
              alt="Attachment preview"
              className="h-14 w-14 rounded-lg border border-foreground/30 object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold">{selectedFile.name}</div>
              <div className="text-[11px] text-muted-foreground">
                {(selectedFile.size / 1024).toFixed(0)} KB
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedFile(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              aria-label="Remove attachment"
              className="text-button rounded-lg p-1.5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {recordedMedia ? (
          <div className="flex items-center gap-3 rounded-xl border border-foreground/25 bg-card/85 px-3 py-2">
            {recordedMedia.kind === "video" ? (
              <video
                controls
                playsInline
                src={recordedMedia.previewUrl}
                className="h-24 w-36 rounded-lg border border-foreground/30 bg-black object-cover"
              />
            ) : (
              <audio controls src={recordedMedia.previewUrl} className="h-9 flex-1" />
            )}
            <span className="text-xs font-semibold text-muted-foreground">
              {recordedMedia.kind === "video" ? "Video note · " : ""}
              {formatDuration(recordedMedia.durationMs)}
            </span>
            <button
              type="button"
              onClick={() => {
                setRecordedMedia((prev) => {
                  if (prev) URL.revokeObjectURL(prev.previewUrl);
                  return null;
                });
              }}
              aria-label="Discard recording"
              className="text-button ml-auto rounded-lg p-1.5"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {recordingKind ? (
          <div className="flex flex-col gap-2 rounded-xl border-2 border-foreground bg-primary/25 px-3 py-2.5">
            {recordingKind === "video" ? (
              <video
                ref={liveVideoRef}
                autoPlay
                muted
                playsInline
                className="h-40 w-full max-w-xs rounded-lg border border-foreground bg-black object-cover"
              />
            ) : null}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm font-bold">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" />
                <span>
                  {recordingKind === "video"
                    ? "Recording video note..."
                    : "Recording voice note..."}
                </span>
                <span className="font-mono text-xs">{formatDuration(recordingMs)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => stopRecording(true)}
                  aria-label="Cancel recording"
                  className="text-button rounded-lg p-1.5 text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stopRecording(false)}
                  aria-label="Stop recording"
                  className="neo-button min-h-0 rounded-lg px-3 py-1.5 text-xs"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Stop</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {composerError ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs text-destructive"
          >
            {composerError}
          </p>
        ) : null}

        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Attach an image"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isSending || Boolean(recordingKind) || Boolean(recordedMedia)}
            aria-label="Attach an image"
            title="Attach an image"
            className="neo-button neo-button-secondary min-h-[48px] shrink-0 px-3"
          >
            <ImagePlus className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (recordingKind === "audio") {
                stopRecording(false);
              } else {
                void startRecording("audio");
              }
            }}
            disabled={isSending || Boolean(selectedFile) || recordingKind === "video"}
            aria-label={
              recordingKind === "audio" ? "Stop voice recording" : "Record voice note"
            }
            title={recordingKind === "audio" ? "Stop recording" : "Record a voice note"}
            className={cn(
              "neo-button min-h-[48px] shrink-0 px-3",
              recordingKind !== "audio" && "neo-button-secondary",
            )}
          >
            {recordingKind === "audio" ? <Square className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (recordingKind === "video") {
                stopRecording(false);
              } else {
                void startRecording("video");
              }
            }}
            disabled={isSending || Boolean(selectedFile) || recordingKind === "audio"}
            aria-label={
              recordingKind === "video" ? "Stop video recording" : "Record video note"
            }
            title={recordingKind === "video" ? "Stop video recording" : "Record a video note"}
            className={cn(
              "neo-button min-h-[48px] shrink-0 px-3",
              recordingKind !== "video" && "neo-button-secondary",
            )}
          >
            {recordingKind === "video" ? (
              <Square className="h-5 w-5" />
            ) : (
              <Video className="h-5 w-5" />
            )}
          </button>

          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={handleTextareaKeyDown}
            rows={1}
            maxLength={MAX_MESSAGE_LENGTH}
            disabled={Boolean(recordingKind) || Boolean(recordedMedia)}
            placeholder={
              recordedMedia
                ? `${recordedMedia.kind === "video" ? "Video" : "Voice"} note ready — press Send`
                : `Message ${otherUser.display_name}...`
            }
            aria-label="Message body"
            className="chat-input min-h-[48px] max-h-36 resize-none py-3 text-sm"
          />

          <button
            type="submit"
            disabled={
              isSending ||
              Boolean(recordingKind) ||
              (!body.trim() && !selectedFile && !recordedMedia)
            }
            aria-label="Send message"
            className="neo-button min-h-[48px] shrink-0 px-4"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">{isSending ? "Sending..." : "Send"}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
