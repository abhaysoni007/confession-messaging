import type { Tables } from "@/integrations/supabase/types";

export type Profile = Tables<"profiles">;
export type Conversation = Tables<"conversations">;
export type Message = Tables<"messages">;

export interface ConversationListItem {
  conversation: Conversation;
  otherUser: Profile;
  lastMessage: Message | null;
}

export const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
] as const;

export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_MESSAGE_LENGTH = 4000;
export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

export function isAllowedImageType(mimeType: string): mimeType is AllowedImageType {
  return (ALLOWED_IMAGE_TYPES as readonly string[]).includes(mimeType);
}

export function sortUserPair(userA: string, userB: string): [string, string] {
  return userA < userB ? [userA, userB] : [userB, userA];
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "?";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const second = parts.length > 1 ? (parts[1]?.[0] ?? "") : (parts[0]?.[1] ?? "");
  return (first + second).toUpperCase() || "?";
}

export function getAvatarTone(seed: string): "lime" | "coral" | "paper" {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const mod = Math.abs(hash) % 3;
  if (mod === 1) return "coral";
  if (mod === 2) return "paper";
  return "lime";
}

export function formatMessageTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatConversationTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return formatMessageTime(isoDate);
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(date);
}

const VOICE_NOTE_MARKER_REGEX = /^\[voice-note:([0-9a-f-]{36}):(\d+)\]$/i;
const VIDEO_NOTE_MARKER_REGEX = /^\[video-note:([0-9a-f-]{36}):(\d+)\]$/i;

export function formatVoiceNoteMarker(id: string, durationMs: number): string {
  return `[voice-note:${id}:${Math.max(200, Math.round(durationMs))}]`;
}

export function parseVoiceNoteMarker(
  body: string,
): { id: string; durationMs: number } | null {
  const match = VOICE_NOTE_MARKER_REGEX.exec(body.trim());
  if (!match?.[1] || !match[2]) return null;
  const durationMs = Number.parseInt(match[2], 10);
  if (Number.isNaN(durationMs)) return null;
  return { id: match[1], durationMs };
}

export function formatVideoNoteMarker(id: string, durationMs: number): string {
  return `[video-note:${id}:${Math.max(200, Math.round(durationMs))}]`;
}

export function parseVideoNoteMarker(
  body: string,
): { id: string; durationMs: number } | null {
  const match = VIDEO_NOTE_MARKER_REGEX.exec(body.trim());
  if (!match?.[1] || !match[2]) return null;
  const durationMs = Number.parseInt(match[2], 10);
  if (Number.isNaN(durationMs)) return null;
  return { id: match[1], durationMs };
}

export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

