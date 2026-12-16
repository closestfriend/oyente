const allowed = new Map([
  ["audio/wav", "wav"],
  ["audio/x-wav", "wav"],
  ["audio/mpeg", "mp3"],
  ["audio/flac", "flac"],
  ["audio/mp4", "m4a"],
  ["audio/aac", "aac"],
  ["audio/ogg", "ogg"],
]);
export const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 120;
export type AudioCandidate = {
  name: string;
  type: string;
  size: number;
  duration: number;
};
export function validateAudio(file: AudioCandidate) {
  const ext = file.name.toLowerCase().split(".").pop();
  if (
    !allowed.has(file.type) ||
    !["wav", "mp3", "flac", "m4a", "aac", "ogg"].includes(ext ?? "")
  )
    return { ok: false, message: "Use WAV, MP3, FLAC, M4A/AAC, or OGG audio." };
  if (file.size > MAX_AUDIO_BYTES)
    return { ok: false, message: "Audio excerpts must be 20 MiB or smaller." };
  if (
    !Number.isFinite(file.duration) ||
    file.duration <= 0 ||
    file.duration > MAX_AUDIO_SECONDS
  )
    return {
      ok: false,
      message: "Audio excerpts must be 120 seconds or shorter.",
    };
  return { ok: true as const, format: allowed.get(file.type)! };
}
export function sanitizedFilename(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}
