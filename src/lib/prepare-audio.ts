import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  MAX_AUDIO_BYTES,
  MAX_AUDIO_SECONDS,
  sanitizedFilename,
  validateAudio,
} from "./audio";

const exec = promisify(execFile);

const MIME_BY_EXTENSION: Record<string, string> = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  flac: "audio/flac",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
};

/** The user's file or range cannot be sent (missing, too long, unreadable). */
export class AudioPrepError extends Error {}

export type PreparedAudio = {
  name: string;
  type: string;
  format: string;
  base64: string;
  sizeBytes: number;
  /** Length of the audio that will be uploaded, in seconds. */
  duration: number;
  /** Selection inside the upload, as the browser records it (the whole upload). */
  start: number;
  end: number;
  /** Stored with the run, so a result can be traced back to what ffmpeg did. */
  preprocessing: Record<string, unknown>;
};

const missingTool = (tool: string) =>
  new AudioPrepError(
    `${tool} was not found. Install ffmpeg (for example: brew install ffmpeg).`,
  );

async function sourceDuration(file: string) {
  try {
    const { stdout } = await exec("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "json",
      file,
    ]);
    const seconds = Number(JSON.parse(stdout).format?.duration);
    if (Number.isFinite(seconds) && seconds > 0) return seconds;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw missingTool("ffprobe");
  }
  throw new AudioPrepError(`Could not read audio from ${file}.`);
}

/**
 * Turns a local file into the exact bytes Auralis sends. A file the app already
 * accepts is sent untouched; anything else (a time range, an unsupported
 * format, over 20 MiB, such as a 32-bit float stem) is converted with ffmpeg to
 * a 16-bit WAV. Nothing is silently shortened: a range is only applied when
 * asked for, and a file longer than 120 s must be given one.
 */
export async function prepareAudio(
  file: string,
  range: { start?: number; end?: number } = {},
): Promise<PreparedAudio> {
  const source = path.resolve(file);
  const info = await stat(source).catch(() => {
    throw new AudioPrepError(`No such file: ${source}`);
  });
  if (!info.isFile()) throw new AudioPrepError(`Not a file: ${source}`);
  const total = await sourceDuration(source);
  const start = range.start ?? 0;
  const end = Math.min(range.end ?? total, total);
  if (!(start >= 0) || !(end > start))
    throw new AudioPrepError(
      `Invalid range: start ${start}, end ${end}. The file is ${total.toFixed(1)} s long.`,
    );
  const length = end - start;
  if (length > MAX_AUDIO_SECONDS)
    throw new AudioPrepError(
      `${length.toFixed(1)} s is longer than the ${MAX_AUDIO_SECONDS} s limit. Choose an excerpt with --start and --end.`,
    );

  const extension = path.extname(source).slice(1).toLowerCase();
  const reasons: string[] = [];
  if (start > 0 || end < total - 0.05) reasons.push("excerpt");
  if (!MIME_BY_EXTENSION[extension])
    reasons.push(`unsupported .${extension || "?"} format`);
  if (info.size > MAX_AUDIO_BYTES) reasons.push("larger than 20 MiB");

  let bytes: Buffer;
  let name: string;
  let type: string;
  let preprocessing: Record<string, unknown>;
  if (reasons.length === 0) {
    bytes = await readFile(source);
    name = path.basename(source);
    type = MIME_BY_EXTENSION[extension];
    preprocessing = { applied: false, note: "CLI sent the file unchanged." };
  } else {
    const dir = await mkdtemp(path.join(tmpdir(), "auralis-"));
    try {
      const output = path.join(dir, "excerpt.wav");
      await exec("ffmpeg", [
        "-v",
        "error",
        "-y",
        "-ss",
        String(start),
        "-t",
        String(length),
        "-i",
        source,
        "-vn",
        "-af",
        "aresample=osf=s16:dither_method=triangular",
        "-c:a",
        "pcm_s16le",
        output,
      ]);
      bytes = await readFile(output);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        throw missingTool("ffmpeg");
      throw new AudioPrepError(
        `ffmpeg could not convert the audio: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    const stem = sanitizedFilename(path.basename(source, path.extname(source)));
    name = `${stem}_${start.toFixed(1)}-${end.toFixed(1)}s.wav`;
    type = "audio/wav";
    preprocessing = {
      applied: true,
      tool: "ffmpeg",
      source: path.basename(source),
      sourceBytes: info.size,
      sourceDurationSeconds: Number(total.toFixed(3)),
      startSeconds: start,
      endSeconds: end,
      output: "pcm_s16le wav",
      dither: "triangular",
      reasons,
    };
  }

  const checked = validateAudio({
    name,
    type,
    size: bytes.length,
    duration: length,
  });
  if (!checked.ok || checked.format === undefined)
    throw new AudioPrepError(checked.message ?? "That audio cannot be sent.");
  return {
    name,
    type,
    format: checked.format,
    base64: bytes.toString("base64"),
    sizeBytes: bytes.length,
    duration: length,
    start: 0,
    end: length,
    preprocessing,
  };
}
