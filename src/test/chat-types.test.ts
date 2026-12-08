import { describe, expect, it } from "vitest";
import {
  formatDuration,
  formatVideoNoteMarker,
  formatVoiceNoteMarker,
  getAvatarTone,
  getInitials,
  isAllowedImageType,
  parseVideoNoteMarker,
  parseVoiceNoteMarker,
  sortUserPair,
} from "@/lib/chat-types";

describe("chat-types helpers", () => {
  it("sorts user IDs deterministically so user_one_id < user_two_id", () => {
    const a = "aaaaaaaa-0000-0000-0000-000000000001";
    const b = "bbbbbbbb-0000-0000-0000-000000000002";

    expect(sortUserPair(a, b)).toEqual([a, b]);
    expect(sortUserPair(b, a)).toEqual([a, b]);
  });

  it("extracts initials from single and multi-word names", () => {
    expect(getInitials("Alex Chen")).toBe("AC");
    expect(getInitials("Maya")).toBe("MA");
    expect(getInitials("   ")).toBe("?");
  });

  it("returns a deterministic avatar tone", () => {
    const tone = getAvatarTone("user-123");
    expect(["lime", "coral", "paper"]).toContain(tone);
    expect(getAvatarTone("user-123")).toBe(tone);
  });

  it("validates allowed image mime types", () => {
    expect(isAllowedImageType("image/png")).toBe(true);
    expect(isAllowedImageType("image/webp")).toBe(true);
    expect(isAllowedImageType("application/pdf")).toBe(false);
    expect(isAllowedImageType("image/svg+xml")).toBe(false);
  });

  it("formats and parses voice note markers and durations", () => {
    const id = "11111111-2222-3333-4444-555555555555";
    const marker = formatVoiceNoteMarker(id, 7400);
    expect(marker).toBe(`[voice-note:${id}:7400]`);
    expect(parseVoiceNoteMarker(marker)).toEqual({ id, durationMs: 7400 });
    expect(parseVoiceNoteMarker("hello world")).toBeNull();
    expect(formatDuration(7400)).toBe("0:07");
    expect(formatDuration(75000)).toBe("1:15");
  });

  it("formats and parses video note markers", () => {
    const id = "11111111-2222-3333-4444-555555555555";
    const marker = formatVideoNoteMarker(id, 5200);
    expect(marker).toBe(`[video-note:${id}:5200]`);
    expect(parseVideoNoteMarker(marker)).toEqual({ id, durationMs: 5200 });
    expect(parseVideoNoteMarker("[voice-note:11111111-2222-3333-4444-555555555555:5200]")).toBeNull();
  });
});
