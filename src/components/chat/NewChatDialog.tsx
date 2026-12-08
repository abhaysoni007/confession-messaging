import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { findOrCreateConversation, searchProfiles } from "@/lib/chat-api";
import type { Profile } from "@/lib/chat-types";
import { AvatarBadge } from "./AvatarBadge";

interface NewChatDialogProps {
  currentUserId: string;
  open: boolean;
  onClose: () => void;
  onConversationReady: (conversationId: string) => void;
}

export function NewChatDialog({
  currentUserId,
  open,
  onClose,
  onConversationReady,
}: NewChatDialogProps) {
  const [query, setQuery] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setErrorMessage(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const { data: people = [], isLoading } = useQuery({
    queryKey: ["profile-search", currentUserId, query],
    queryFn: () => searchProfiles(query, currentUserId),
    enabled: open,
  });

  const startConversationMutation = useMutation({
    mutationFn: (otherUser: Profile) => findOrCreateConversation(currentUserId, otherUser.id),
    onSuccess: async (conversation) => {
      await queryClient.invalidateQueries({ queryKey: ["conversations", currentUserId] });
      onConversationReady(conversation.id);
      onClose();
    },
    onError: (error) => {
      setErrorMessage(error instanceof Error ? error.message : "Could not start chat.");
    },
  });

  if (!open) return null;

  return (
    <div
      className="dialog-scrim"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-chat-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-card glass-panel flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="new-chat-title" className="font-display text-xl font-bold">
              Start a new chat
            </h2>
            <p className="text-sm text-muted-foreground">Search by @handle or display name.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="text-button rounded-lg p-1.5"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <label className="relative block">
          <span className="sr-only">Search people</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search @username or name..."
            autoFocus
            className="auth-input pl-10"
          />
        </label>

        {errorMessage ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {errorMessage}
          </p>
        ) : null}

        <div className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
          {isLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Searching people...</p>
          ) : people.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No matching people found yet.
            </p>
          ) : (
            people.map((person) => (
              <button
                key={person.id}
                type="button"
                disabled={startConversationMutation.isPending}
                onClick={() => startConversationMutation.mutate(person)}
                className="search-result"
              >
                <AvatarBadge id={person.id} name={person.display_name} tiny />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{person.display_name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {person.username ? `@${person.username}` : "No @handle set"}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
