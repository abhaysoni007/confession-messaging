import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, useMatch, useNavigate } from "@tanstack/react-router";
import { LogOut, MessageSquarePlus, Search, Settings } from "lucide-react";
import { AvatarBadge } from "@/components/chat/AvatarBadge";
import { NewChatDialog } from "@/components/chat/NewChatDialog";
import { ProfileDialog } from "@/components/chat/ProfileDialog";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { fetchConversations, fetchCurrentProfile } from "@/lib/chat-api";
import {
  formatConversationTime,
  formatDuration,
  parseVideoNoteMarker,
  parseVoiceNoteMarker,
} from "@/lib/chat-types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({
    meta: [
      { title: "Chats — Confession" },
      { name: "description", content: "Your private conversations on Confession." },
    ],
  }),
  component: ChatLayout,
});

function ChatLayout() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const activeChatMatch = useMatch({
    from: "/_authenticated/chat/$conversationId",
    shouldThrow: false,
  });
  const activeConversationId = activeChatMatch?.params.conversationId ?? null;

  const [filterQuery, setFilterQuery] = useState("");
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const userId = user?.id ?? "";

  const { data: profile } = useQuery({
    queryKey: ["profile", userId],
    queryFn: () => fetchCurrentProfile(userId),
    enabled: Boolean(userId),
  });

  const { data: conversations = [], isLoading: conversationsLoading } = useQuery({
    queryKey: ["conversations", userId],
    queryFn: () => fetchConversations(userId),
    enabled: Boolean(userId),
    refetchInterval: 4000,
  });

  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`sidebar:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["conversations", userId] });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        void queryClient.invalidateQueries({ queryKey: ["conversations", userId] });
        const insertedConversationId =
          payload.new &&
          typeof payload.new === "object" &&
          "conversation_id" in payload.new &&
          typeof payload.new["conversation_id"] === "string"
            ? payload.new["conversation_id"]
            : null;
        if (insertedConversationId) {
          void queryClient.invalidateQueries({ queryKey: ["messages", insertedConversationId] });
        }
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    await navigate({ to: "/auth", replace: true });
  };

  const normalizedFilter = filterQuery.trim().toLowerCase().replace(/^@/, "");
  const filteredConversations = conversations.filter((item) => {
    if (!normalizedFilter) return true;
    const nameMatch = item.otherUser.display_name.toLowerCase().includes(normalizedFilter);
    const handleMatch = (item.otherUser.username ?? "").toLowerCase().includes(normalizedFilter);
    return nameMatch || handleMatch;
  });

  const displayName = profile?.display_name ?? user?.email ?? "Friend";

  return (
    <div className="app-bg chat-page">
      <div className={cn("chat-frame", activeConversationId && "has-active-chat")}>
        <aside className="chat-sidebar glass-panel">
          <div className="chat-topbar mb-3">
            <Link to="/chat" className="wordmark text-foreground no-underline">
              confession
            </Link>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNewChatOpen(true)}
                aria-label="New chat"
                title="Start a new chat"
                className="neo-button min-h-0 rounded-xl px-3 py-2 text-xs"
              >
                <MessageSquarePlus className="h-4 w-4" />
                <span>New</span>
              </button>
              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                aria-label="Profile settings"
                title="Edit your profile"
                className="text-button rounded-xl p-2"
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                aria-label="Sign out"
                title="Sign out"
                className="text-button rounded-xl p-2"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mb-3 flex items-center justify-between rounded-xl border border-foreground/15 bg-card/70 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <AvatarBadge id={userId} name={displayName} tiny />
              <div className="min-w-0">
                <div className="truncate text-sm font-bold">{displayName}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {profile?.username ? `@${profile.username}` : "Tap settings to set @handle"}
                </div>
              </div>
            </div>
          </div>

          <label className="relative mb-3 block">
            <span className="sr-only">Filter conversations</span>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={filterQuery}
              onChange={(event) => setFilterQuery(event.target.value)}
              placeholder="Filter chats..."
              className="auth-input py-2 pl-10 text-sm"
            />
          </label>

          <div className="conversation-list flex flex-col gap-1">
            {conversationsLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Loading conversations...
              </p>
            ) : filteredConversations.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="text-sm text-muted-foreground">
                  {conversations.length === 0
                    ? "No conversations yet."
                    : "No chats match your filter."}
                </p>
                {conversations.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setNewChatOpen(true)}
                    className="neo-button neo-button-secondary text-xs"
                  >
                    Find someone to message
                  </button>
                ) : null}
              </div>
            ) : (
              filteredConversations.map(({ conversation, otherUser, lastMessage }) => {
                const isActive = conversation.id === activeConversationId;
                const voiceNote = lastMessage ? parseVoiceNoteMarker(lastMessage.body) : null;
                const videoNote = lastMessage ? parseVideoNoteMarker(lastMessage.body) : null;
                const preview = lastMessage
                  ? voiceNote
                    ? `Voice note (${formatDuration(voiceNote.durationMs)})`
                    : videoNote
                      ? `Video note (${formatDuration(videoNote.durationMs)})`
                      : lastMessage.body.trim() || "Sent an image"
                  : "Say hello";
                const timestamp = formatConversationTime(
                  lastMessage?.created_at ?? conversation.created_at,
                );

                return (
                  <Link
                    key={conversation.id}
                    to="/chat/$conversationId"
                    params={{ conversationId: conversation.id }}
                    aria-current={isActive ? "true" : undefined}
                    className="conversation-row no-underline"
                  >
                    <AvatarBadge id={otherUser.id} name={otherUser.display_name} />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold">{otherUser.display_name}</div>
                      <div className="truncate text-xs text-muted-foreground">{preview}</div>
                    </div>
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {timestamp}
                    </span>
                  </Link>
                );
              })
            )}
          </div>
        </aside>

        <Outlet />
      </div>

      {userId ? (
        <NewChatDialog
          currentUserId={userId}
          open={newChatOpen}
          onClose={() => setNewChatOpen(false)}
          onConversationReady={(conversationId) => {
            void navigate({
              to: "/chat/$conversationId",
              params: { conversationId },
            });
          }}
        />
      ) : null}

      {profile ? (
        <ProfileDialog profile={profile} open={profileOpen} onClose={() => setProfileOpen(false)} />
      ) : null}
    </div>
  );
}
