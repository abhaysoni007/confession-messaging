import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Lock, Sparkles } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Confession — messages that feel like you" },
      { name: "description", content: "A little corner for private chats and shared moments." },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  const { user, isLoading } = useAuth();
  const primaryHref = user ? "/chat" : "/auth";
  const primaryLabel = isLoading ? "Loading..." : user ? "Open your chats" : "Start chatting";

  return (
    <div className="app-bg">
      <div className="landing-shell">
        <header className="landing-header">
          <Link to="/" className="wordmark no-underline text-foreground">
            confession
          </Link>
          <div className="flex items-center gap-3">
            {user ? (
              <Link to="/chat" className="neo-button text-sm no-underline">
                Open chats
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link to="/auth" className="neo-button neo-button-secondary text-sm no-underline">
                Sign in
              </Link>
            )}
          </div>
        </header>

        <main className="landing-content">
          <div>
            <span className="eyebrow">
              <Lock className="h-3.5 w-3.5" />
              Private 1-on-1 messaging
            </span>
            <h1 className="landing-title">
              Say what you <em>actually</em> mean.
            </h1>
            <p className="landing-copy">
              A quiet, participant-locked space for two-person conversations, instant replies, and
              shared photos that stay between you and your friend.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link to={primaryHref} className="neo-button text-base no-underline">
                {primaryLabel}
                <ArrowRight className="h-4 w-4" />
              </Link>
              {!user ? (
                <Link to="/auth" className="text-button text-sm no-underline">
                  Create an account
                </Link>
              ) : null}
            </div>
          </div>

          <div className="landing-preview glass-panel">
            <div className="mb-4 flex items-center justify-between border-b border-foreground/15 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="avatar avatar--coral avatar--tiny">M</span>
                <div>
                  <div className="text-sm font-bold">maya</div>
                  <div className="text-xs text-muted-foreground">@maya_k · online</div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-foreground/30 bg-primary/35 px-2.5 py-0.5 text-[11px] font-bold">
                <Sparkles className="h-3 w-3" />
                Live
              </span>
            </div>

            <div className="flex flex-col gap-3 text-sm">
              <div className="preview-message">
                did you make it home okay after the rain started?
              </div>
              <div className="preview-message mine">
                just walked in! soaked shoes, zero regrets. sending a pic of the street lights
              </div>
              <div className="preview-message">
                okay good. also i finally finished that playlist you asked for
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
