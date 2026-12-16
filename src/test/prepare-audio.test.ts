import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AudioPrepError, prepareAudio } from "@/lib/prepare-audio";

const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    execFileSync("ffprobe", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

// These tests make tiny real audio files with ffmpeg, so they run only where it is installed.
describe.skipIf(!hasFfmpeg)("prepareAudio", () => {
  let dir: string;
  const make = (
    name: string,
    source: string,
    codec: string,
    seconds: number,
  ) => {
    const file = path.join(dir, name);
    execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        source,
        "-t",
        String(seconds),
        "-c:a",
        codec,
        file,
      ],
      { stdio: "ignore" },
    );
    return file;
  };

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "auralis-test-"));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("sends an accepted file untouched", async () => {
    const file = make("tone.wav", "sine=frequency=440", "pcm_s16le", 3);
    const prepared = await prepareAudio(file);
    expect(prepared).toMatchObject({
      name: "tone.wav",
      type: "audio/wav",
      format: "wav",
      start: 0,
    });
    expect(prepared.duration).toBeCloseTo(3, 1);
    expect(prepared.preprocessing).toEqual({
      applied: false,
      note: "CLI sent the file unchanged.",
    });
  });

  it("trims a 32-bit float file to a 16-bit WAV and records what it did", async () => {
    const file = make("float.wav", "sine=frequency=220", "pcm_f32le", 8);
    const prepared = await prepareAudio(file, { start: 2, end: 6 });
    const bytes = Buffer.from(prepared.base64, "base64");
    expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
    expect(bytes.readUInt16LE(34)).toBe(16);
    expect(prepared.name).toBe("float_2.0-6.0s.wav");
    expect(prepared.duration).toBe(4);
    expect(prepared.end).toBe(4);
    expect(prepared.preprocessing).toMatchObject({
      applied: true,
      tool: "ffmpeg",
      source: "float.wav",
      startSeconds: 2,
      endSeconds: 6,
      output: "pcm_s16le wav",
      reasons: ["excerpt"],
    });
  });

  it("converts a format the app does not accept", async () => {
    const file = make("tone.aiff", "sine=frequency=330", "pcm_s16be", 2);
    const prepared = await prepareAudio(file);
    expect(prepared.type).toBe("audio/wav");
    expect(prepared.preprocessing.reasons).toEqual([
      "unsupported .aiff format",
    ]);
  });

  it("refuses to silently shorten audio longer than 120 s", async () => {
    const file = path.join(dir, "long.wav");
    execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=8000:cl=mono",
        "-t",
        "130",
        "-c:a",
        "pcm_s16le",
        file,
      ],
      { stdio: "ignore" },
    );
    await expect(prepareAudio(file)).rejects.toThrow(/120 s limit/);
    const prepared = await prepareAudio(file, { start: 0, end: 10 });
    expect(prepared.duration).toBe(10);
  });

  it("rejects a missing file and an impossible range", async () => {
    await expect(prepareAudio(path.join(dir, "nope.wav"))).rejects.toThrow(
      AudioPrepError,
    );
    const file = make("short.wav", "sine=frequency=440", "pcm_s16le", 2);
    await expect(prepareAudio(file, { start: 5, end: 9 })).rejects.toThrow(
      /Invalid range/,
    );
  });
});
