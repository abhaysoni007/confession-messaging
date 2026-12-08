import { supabase } from "@/integrations/supabase/client";
import {
  MAX_IMAGE_SIZE_BYTES,
  MAX_MESSAGE_LENGTH,
  USERNAME_REGEX,
  formatVideoNoteMarker,
  formatVoiceNoteMarker,
  isAllowedImageType,
  sortUserPair,
  type Conversation,
  type ConversationListItem,
  type Message,
  type Profile,
} from "./chat-types";
import { saveVoiceNote } from "./voice-notes-fn";

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export async function fetchCurrentProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function updateProfile(
  userId: string,
  input: { display_name: string; username: string | null },
): Promise<Profile> {
  const displayName = input.display_name.trim();
  if (displayName.length < 1 || displayName.length > 40) {
    throw new Error("Display name must be between 1 and 40 characters.");
  }

  const normalizedUsername = input.username ? input.username.trim().toLowerCase() : null;
  if (normalizedUsername !== null && !USERNAME_REGEX.test(normalizedUsername)) {
    throw new Error("Username must be 3–24 lowercase letters, numbers, or underscores.");
  }

  const { data, error } = await supabase
    .from("profiles")
    .update({
      display_name: displayName,
      username: normalizedUsername,
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId)
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("That username is already taken.");
    }
    throw error;
  }

  return data;
}

export async function searchProfiles(query: string, currentUserId: string): Promise<Profile[]> {
  const trimmed = query.trim().replace(/^@/, "");
  let builder = supabase
    .from("profiles")
    .select("*")
    .neq("id", currentUserId)
    .order("display_name", { ascending: true })
    .limit(20);

  if (trimmed.length > 0) {
    const pattern = `%${trimmed}%`;
    builder = builder.or(`username.ilike.${pattern},display_name.ilike.${pattern}`);
  }

  const { data, error } = await builder;
  if (error) throw error;
  return data ?? [];
}

export async function fetchConversations(currentUserId: string): Promise<ConversationListItem[]> {
  const { data: conversations, error: convError } = await supabase
    .from("conversations")
    .select("*")
    .or(`user_one_id.eq.${currentUserId},user_two_id.eq.${currentUserId}`)
    .order("created_at", { ascending: false });

  if (convError) throw convError;
  if (!conversations || conversations.length === 0) return [];

  const otherUserIds = Array.from(
    new Set(
      conversations.map((c) => (c.user_one_id === currentUserId ? c.user_two_id : c.user_one_id)),
    ),
  );

  const conversationIds = conversations.map((c) => c.id);

  const [profilesRes, messagesRes] = await Promise.all([
    supabase.from("profiles").select("*").in("id", otherUserIds),
    supabase
      .from("messages")
      .select("*")
      .in("conversation_id", conversationIds)
      .order("created_at", { ascending: false }),
  ]);

  if (profilesRes.error) throw profilesRes.error;
  if (messagesRes.error) throw messagesRes.error;

  const profileMap = new Map<string, Profile>();
  for (const profile of profilesRes.data ?? []) {
    profileMap.set(profile.id, profile);
  }

  const lastMessageMap = new Map<string, Message>();
  for (const message of messagesRes.data ?? []) {
    if (!lastMessageMap.has(message.conversation_id)) {
      lastMessageMap.set(message.conversation_id, message);
    }
  }

  const items: ConversationListItem[] = [];
  for (const conversation of conversations) {
    const otherId =
      conversation.user_one_id === currentUserId
        ? conversation.user_two_id
        : conversation.user_one_id;
    const otherUser = profileMap.get(otherId);
    if (!otherUser) continue;
    items.push({
      conversation,
      otherUser,
      lastMessage: lastMessageMap.get(conversation.id) ?? null,
    });
  }

  return items.toSorted((a, b) => {
    const timeA = a.lastMessage?.created_at ?? a.conversation.created_at;
    const timeB = b.lastMessage?.created_at ?? b.conversation.created_at;
    return timeB.localeCompare(timeA);
  });
}

export async function fetchConversationById(
  conversationId: string,
  currentUserId: string,
): Promise<{ conversation: Conversation; otherUser: Profile } | null> {
  const { data: conversation, error: convError } = await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();

  if (convError) throw convError;
  if (!conversation) return null;

  const isParticipant =
    conversation.user_one_id === currentUserId || conversation.user_two_id === currentUserId;
  if (!isParticipant) return null;

  const otherId =
    conversation.user_one_id === currentUserId
      ? conversation.user_two_id
      : conversation.user_one_id;

  const { data: otherUser, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", otherId)
    .single();

  if (profileError) throw profileError;

  return { conversation, otherUser };
}

export async function findOrCreateConversation(
  currentUserId: string,
  otherUserId: string,
): Promise<Conversation> {
  if (currentUserId === otherUserId) {
    throw new Error("You cannot start a conversation with yourself.");
  }

  const [userOneId, userTwoId] = sortUserPair(currentUserId, otherUserId);

  const { data: existing, error: findError } = await supabase
    .from("conversations")
    .select("*")
    .eq("user_one_id", userOneId)
    .eq("user_two_id", userTwoId)
    .maybeSingle();

  if (findError) throw findError;
  if (existing) return existing;

  const { data: created, error: insertError } = await supabase
    .from("conversations")
    .insert({
      user_one_id: userOneId,
      user_two_id: userTwoId,
      created_by: currentUserId,
    })
    .select("*")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      const { data: retry, error: retryError } = await supabase
        .from("conversations")
        .select("*")
        .eq("user_one_id", userOneId)
        .eq("user_two_id", userTwoId)
        .single();
      if (retryError) throw retryError;
      return retry;
    }
    throw insertError;
  }

  return created;
}

export async function fetchMessages(conversationId: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function uploadChatAttachment(
  conversationId: string,
  senderId: string,
  file: File,
): Promise<{ path: string; type: string }> {
  if (!isAllowedImageType(file.type)) {
    throw new Error("Only JPEG, PNG, WebP, GIF, and AVIF images are supported.");
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error("Image must be 5 MB or smaller.");
  }

  const ext = EXTENSION_BY_MIME[file.type] ?? "bin";
  const path = `${conversationId}/${senderId}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from("chat-attachments").upload(path, file, {
    contentType: file.type,
    upsert: false,
  });

  if (error) throw error;
  return { path, type: file.type };
}

export async function sendMessage(input: {
  conversationId: string;
  senderId: string;
  body: string;
  attachmentFile?: File | null;
}): Promise<Message> {
  const trimmedBody = input.body.trim();
  const hasFile = Boolean(input.attachmentFile);

  if (!trimmedBody && !hasFile) {
    throw new Error("Write a message or attach an image before sending.");
  }
  if (input.body.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
  }

  let attachmentPath: string | null = null;
  let attachmentType: string | null = null;

  if (input.attachmentFile) {
    const uploaded = await uploadChatAttachment(
      input.conversationId,
      input.senderId,
      input.attachmentFile,
    );
    attachmentPath = uploaded.path;
    attachmentType = uploaded.type;
  }

  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: input.conversationId,
      sender_id: input.senderId,
      body: input.body,
      attachment_path: attachmentPath,
      attachment_type: attachmentType,
    })
    .select("*")
    .single();

  if (error) throw error;
  return data;
}

export async function getSignedAttachmentUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from("chat-attachments")
    .createSignedUrl(path, 3600);

  if (error) throw error;
  return data.signedUrl;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const marker = ";base64,";
      const markerIndex = result.indexOf(marker);
      if (markerIndex === -1) {
        reject(new Error("Could not encode media recording."));
        return;
      }
      resolve(result.slice(markerIndex + marker.length));
    };
    reader.onerror = () => reject(new Error("Failed to read media recording."));
    reader.readAsDataURL(blob);
  });
}

export async function sendVoiceNoteMessage(input: {
  conversationId: string;
  senderId: string;
  blob: Blob;
  mimeType: string;
  durationMs: number;
}): Promise<Message> {
  const audioBase64 = await blobToBase64(input.blob);
  const saved = await saveVoiceNote({
    data: {
      conversationId: input.conversationId,
      mimeType: input.mimeType,
      durationMs: Math.max(200, Math.round(input.durationMs)),
      audioBase64,
    },
  });

  return sendMessage({
    conversationId: input.conversationId,
    senderId: input.senderId,
    body: formatVoiceNoteMarker(saved.id, saved.durationMs),
  });
}

export async function sendVideoNoteMessage(input: {
  conversationId: string;
  senderId: string;
  blob: Blob;
  mimeType: string;
  durationMs: number;
}): Promise<Message> {
  const audioBase64 = await blobToBase64(input.blob);
  const saved = await saveVoiceNote({
    data: {
      conversationId: input.conversationId,
      mimeType: input.mimeType,
      durationMs: Math.max(200, Math.round(input.durationMs)),
      audioBase64,
    },
  });

  return sendMessage({
    conversationId: input.conversationId,
    senderId: input.senderId,
    body: formatVideoNoteMarker(saved.id, saved.durationMs),
  });
}
