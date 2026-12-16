import { describe, expect, it } from "vitest";
import { validateAudio } from "@/lib/audio";

describe("validateAudio", () => {
  it("rejects formats and payloads outside the controlled excerpt limits", () => {
    expect(
      validateAudio({
        name: "song.txt",
        type: "text/plain",
        size: 500,
        duration: 3,
      }).ok,
    ).toBe(false);
    expect(
      validateAudio({
        name: "song.wav",
        type: "audio/wav",
        size: 21 * 1024 * 1024,
        duration: 3,
      }).message,
    ).toMatch(/20 MiB/);
    expect(
      validateAudio({
        name: "song.mp3",
        type: "audio/mpeg",
        size: 100,
        duration: 121,
      }).message,
    ).toMatch(/120 seconds/);
  });
});
