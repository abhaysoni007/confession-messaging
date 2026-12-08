import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

export interface VoiceNoteRecord {
  id: string;
  conversation_id: string;
  sender_id: string;
  mime_type: string;
  duration_ms: number;
  audio_base64: string;
  created_at: string;
}

function readDatabaseUrlFromEnvLocal(): string | undefined {
  try {
    const envLocalPath = path.resolve(process.cwd(), ".env.local");
    if (!existsSync(envLocalPath)) return undefined;
    const raw = readFileSync(envLocalPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIndex = trimmed.indexOf("=");
      if (eqIndex <= 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      if (key !== "VOICE_NOTES_DATABASE_URL") continue;
      const value = trimmed.slice(eqIndex + 1).trim();
      return value.replace(/^["']|["']$/g, "");
    }
    return undefined;
  } catch {
    return undefined;
  }
}

let sqlClient: postgres.Sql | null = null;

function getSql(): postgres.Sql {
  if (sqlClient) return sqlClient;
  const connectionString =
    process.env["VOICE_NOTES_DATABASE_URL"] || readDatabaseUrlFromEnvLocal();

  if (!connectionString) {
    throw new Error("VOICE_NOTES_DATABASE_URL is not configured.");
  }

  sqlClient = postgres(connectionString, {
    max: 5,
    idle_timeout: 20,
    connect_timeout: 15,
  });
  return sqlClient;
}

export async function insertVoiceNote(input: {
  conversationId: string;
  senderId: string;
  mimeType: string;
  durationMs: number;
  audioBase64: string;
}): Promise<VoiceNoteRecord> {
  const sql = getSql();
  const rows = await sql<VoiceNoteRecord[]>`
    INSERT INTO public.voice_notes (
      conversation_id,
      sender_id,
      mime_type,
      duration_ms,
      audio_base64
    )
    VALUES (
      ${input.conversationId}::uuid,
      ${input.senderId}::uuid,
      ${input.mimeType},
      ${Math.round(input.durationMs)},
      ${input.audioBase64}
    )
    RETURNING
      id::text,
      conversation_id::text,
      sender_id::text,
      mime_type,
      duration_ms,
      audio_base64,
      created_at::text
  `;

  const created = rows[0];
  if (!created) {
    throw new Error("Failed to store voice note.");
  }
  return created;
}

export async function selectVoiceNoteById(voiceNoteId: string): Promise<VoiceNoteRecord | null> {
  const sql = getSql();
  const rows = await sql<VoiceNoteRecord[]>`
    SELECT
      id::text,
      conversation_id::text,
      sender_id::text,
      mime_type,
      duration_ms,
      audio_base64,
      created_at::text
    FROM public.voice_notes
    WHERE id = ${voiceNoteId}::uuid
    LIMIT 1
  `;

  return rows[0] ?? null;
}
