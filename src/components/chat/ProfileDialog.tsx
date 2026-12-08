import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { updateProfile } from "@/lib/chat-api";
import { USERNAME_REGEX, type Profile } from "@/lib/chat-types";

interface ProfileDialogProps {
  profile: Profile;
  open: boolean;
  onClose: () => void;
}

export function ProfileDialog({ profile, open, onClose }: ProfileDialogProps) {
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [username, setUsername] = useState(profile.username ?? "");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!open) return;
    setDisplayName(profile.display_name);
    setUsername(profile.username ?? "");
    setErrorMessage(null);
  }, [open, profile.display_name, profile.username]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const mutation = useMutation({
    mutationFn: () =>
      updateProfile(profile.id, {
        display_name: displayName,
        username: username.trim() ? username.trim().toLowerCase() : null,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile", profile.id] }),
        queryClient.invalidateQueries({ queryKey: ["conversations", profile.id] }),
      ]);
      onClose();
    },
    onError: (error) => {
      setErrorMessage(error instanceof Error ? error.message : "Could not save profile.");
    },
  });

  if (!open) return null;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedName = displayName.trim();
    if (trimmedName.length < 1 || trimmedName.length > 40) {
      setErrorMessage("Display name must be between 1 and 40 characters.");
      return;
    }

    const trimmedUsername = username.trim().toLowerCase();
    if (trimmedUsername.length > 0 && !USERNAME_REGEX.test(trimmedUsername)) {
      setErrorMessage("Handle must be 3–24 lowercase letters, numbers, or underscores.");
      return;
    }

    mutation.mutate();
  };

  return (
    <div
      className="dialog-scrim"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-dialog-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-card glass-panel flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="profile-dialog-title" className="font-display text-xl font-bold">
              Your profile
            </h2>
            <p className="text-sm text-muted-foreground">Choose how friends find and see you.</p>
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

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Display name
            <input
              type="text"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={40}
              required
              placeholder="Your name"
              className="auth-input"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            @handle (optional)
            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value.toLowerCase())}
              maxLength={24}
              placeholder="e.g. alex_chen"
              className="auth-input"
            />
            <span className="text-xs font-normal text-muted-foreground">
              3–24 lowercase letters, numbers, or underscores.
            </span>
          </label>

          {errorMessage ? (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {errorMessage}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="neo-button neo-button-secondary text-sm"
            >
              Cancel
            </button>
            <button type="submit" disabled={mutation.isPending} className="neo-button text-sm">
              {mutation.isPending ? "Saving..." : "Save profile"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
