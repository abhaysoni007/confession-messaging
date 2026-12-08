import { getAvatarTone, getInitials } from "@/lib/chat-types";
import { cn } from "@/lib/utils";

interface AvatarBadgeProps {
  id: string;
  name: string;
  tiny?: boolean;
  className?: string;
}

export function AvatarBadge({ id, name, tiny = false, className }: AvatarBadgeProps) {
  const tone = getAvatarTone(id);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "avatar",
        tone === "coral" && "avatar--coral",
        tone === "paper" && "avatar--paper",
        tiny && "avatar--tiny",
        className,
      )}
    >
      {getInitials(name)}
    </span>
  );
}
