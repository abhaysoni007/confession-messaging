import { createFileRoute } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";

export const Route = createFileRoute("/_authenticated/chat/")({
  component: ChatEmptyState,
});

function ChatEmptyState() {
  return (
    <section className="chat-main glass-panel">
      <div className="chat-main-empty">
        <div className="max-w-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-foreground bg-primary shadow-[3px_3px_0_var(--foreground)]">
            <MessageCircle className="h-7 w-7" />
          </div>
          <h1 className="font-display text-2xl font-bold">Pick a conversation</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Choose someone from the sidebar or start a new chat to send messages and photos
            privately.
          </p>
        </div>
      </div>
    </section>
  );
}
