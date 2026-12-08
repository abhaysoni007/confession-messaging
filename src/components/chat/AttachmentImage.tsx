import { useQuery } from "@tanstack/react-query";
import { ImageOff } from "lucide-react";
import { getSignedAttachmentUrl } from "@/lib/chat-api";

interface AttachmentImageProps {
  path: string;
  alt?: string;
}

export function AttachmentImage({ path, alt = "Shared image" }: AttachmentImageProps) {
  const {
    data: url,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["attachment-url", path],
    queryFn: () => getSignedAttachmentUrl(path),
    staleTime: 45 * 60 * 1000,
    retry: 1,
  });

  if (isLoading) {
    return (
      <div
        className="attachment-image flex items-center justify-center text-xs text-muted-foreground"
        aria-label="Loading image"
      >
        Loading image...
      </div>
    );
  }

  if (isError || !url) {
    return (
      <div className="attachment-image flex flex-col items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <ImageOff className="h-5 w-5" />
        <span>Image unavailable</span>
      </div>
    );
  }

  return (
    <a href={url} target="_blank" rel="noreferrer" className="block">
      <img src={url} alt={alt} className="attachment-image" loading="lazy" />
    </a>
  );
}
