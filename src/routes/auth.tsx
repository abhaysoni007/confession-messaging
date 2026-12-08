import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Lock } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Confession" },
      { name: "description", content: "Sign in or create your private Confession account." },
    ],
  }),
  component: AuthPage,
});

type AuthMode = "signin" | "signup";

function AuthPage() {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [oauthPending, setOauthPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && user) {
      void navigate({ to: "/chat", replace: true });
    }
  }, [isLoading, user, navigate]);

  const handleModeChange = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setInfoMessage(null);
  };

  const handleEmailAuth = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    setSubmitting(true);

    try {
      const trimmedEmail = email.trim();
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) throw error;
        await navigate({ to: "/chat", replace: true });
      } else {
        const trimmedName = displayName.trim();
        if (trimmedName.length < 1 || trimmedName.length > 40) {
          throw new Error("Display name must be between 1 and 40 characters.");
        }
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/chat`,
            data: {
              display_name: trimmedName,
            },
          },
        });
        if (error) throw error;
        if (data.session) {
          await navigate({ to: "/chat", replace: true });
        } else {
          setInfoMessage(
            "Check your inbox to confirm your email address, then sign in to open your chats.",
          );
        }
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setOauthPending(true);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: `${window.location.origin}/chat`,
      });
      if (result.error) {
        throw result.error;
      }
      if (!result.redirected) {
        await navigate({ to: "/chat", replace: true });
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Google sign-in failed.");
      setOauthPending(false);
    }
  };

  return (
    <div className="app-bg">
      <div className="auth-shell">
        <header className="auth-header">
          <Link to="/" className="wordmark no-underline text-foreground">
            confession
          </Link>
          <Link to="/" className="text-button text-sm no-underline">
            Back home
          </Link>
        </header>

        <main className="auth-content">
          <div>
            <span className="eyebrow">
              <Lock className="h-3.5 w-3.5" />
              Participant-only rooms
            </span>
            <h1 className="landing-title">
              Your private <em>corner</em> awaits.
            </h1>
            <p className="landing-copy">
              Every conversation is scoped strictly to its two participants, with private image
              attachments and real-time delivery.
            </p>
          </div>

          <section className="auth-card glass-panel">
            <div className="auth-tabs mb-5" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                aria-pressed={mode === "signin"}
                onClick={() => handleModeChange("signin")}
                className="auth-tab"
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-pressed={mode === "signup"}
                onClick={() => handleModeChange("signup")}
                className="auth-tab"
              >
                Create account
              </button>
            </div>

            <button
              type="button"
              disabled={oauthPending || submitting}
              onClick={() => void handleGoogleSignIn()}
              className="social-button mb-4"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{oauthPending ? "Connecting to Google..." : "Continue with Google"}</span>
            </button>

            <div className="my-4 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <span className="h-px flex-1 bg-foreground/20" />
              <span>or with email</span>
              <span className="h-px flex-1 bg-foreground/20" />
            </div>

            <form onSubmit={handleEmailAuth} className="flex flex-col gap-3.5">
              {mode === "signup" ? (
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  Display name
                  <input
                    type="text"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    required
                    maxLength={40}
                    autoComplete="name"
                    placeholder="Alex Chen"
                    className="auth-input"
                  />
                </label>
              ) : null}

              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                Email
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  className="auth-input"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                Password
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  minLength={6}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  placeholder="••••••••"
                  className="auth-input"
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

              {infoMessage ? (
                <p
                  role="status"
                  className="rounded-lg border border-foreground/30 bg-primary/25 px-3 py-2 text-sm text-foreground"
                >
                  {infoMessage}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={submitting || oauthPending}
                className="neo-button mt-1 w-full"
              >
                {submitting
                  ? mode === "signin"
                    ? "Signing in..."
                    : "Creating account..."
                  : mode === "signin"
                    ? "Sign in"
                    : "Create account"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </section>
        </main>
      </div>
    </div>
  );
}
