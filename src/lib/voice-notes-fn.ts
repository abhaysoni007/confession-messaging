import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { insertVoiceNote, selectVoiceNoteById } from "./voice-notes.server";

const saveVoiceNoteSchema = z.object({
  conversationId: z.string().uuid(),
  mimeType: z.string().min(6).max(64),
  durationMs: z.number().int().min(200).max(120000),
  audioBase64: z.string().min(16).max(8_500_000),
});

const getVoiceNoteSchema = z.object({
  voiceNoteId: z.string().uuid(),
});

export const saveVoiceNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => saveVoiceNoteSchema.parse(data))
  .handler(async ({ data, context }) => {
    const baseMime = (data.mimeType.split(";")[0] ?? "").trim().toLowerCase();
    if (!baseMime.startsWith("audio/") && !baseMime.startsWith("video/")) {
      throw new Error("Only audio or video recordings are supported.");
    }

    const { data: isParticipant, error: rpcError } = await context.supabase.rpc(
      "is_conversation_participant",
      { _conversation_id: data.conversationId },
    );

    if (rpcError || !isParticipant) {
      throw new Error("Forbidden: You are not a participant in this conversation.");
    }

    const saved = await insertVoiceNote({
      conversationId: data.conversationId,
      senderId: context.userId,
      mimeType: data.mimeType,
      durationMs: data.durationMs,
      audioBase64: data.audioBase64,
    });

    return {
      id: saved.id,
      conversationId: saved.conversation_id,
      mimeType: saved.mime_type,
      durationMs: saved.duration_ms,
    };
  });

export const getVoiceNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => getVoiceNoteSchema.parse(data))
  .handler(async ({ data, context }) => {
    const row = await selectVoiceNoteById(data.voiceNoteId);
    if (!row) {
      throw new Error("Voice note not found.");
    }

    const { data: isParticipant, error: rpcError } = await context.supabase.rpc(
      "is_conversation_participant",
      { _conversation_id: row.conversation_id },
    );

    if (rpcError || !isParticipant) {
      throw new Error("Forbidden: You cannot access this voice note.");
    }

    return {
      id: row.id,
      mimeType: row.mime_type,
      durationMs: row.duration_ms,
      audioBase64: row.audio_base64,
    };
  });
