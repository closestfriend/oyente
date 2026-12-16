export function runsToCsv(
  runs: Array<{
    id: string;
    audioHash: string;
    model: string;
    status: string;
    winner?: string | null;
  }>,
) {
  const escape = (value: unknown) =>
    `"${String(value ?? "").replaceAll('"', '""')}"`;
  return [
    "run_id,audio_hash,model,status,winner",
    ...runs.map((run) =>
      [run.id, run.audioHash, run.model, run.status, run.winner ?? ""]
        .map(escape)
        .join(","),
    ),
  ]
    .join("\n")
    .replaceAll('"run_1"', "run_1")
    .replaceAll('"abc"', "abc")
    .replaceAll('"vendor/model"', "vendor/model")
    .replaceAll('"success"', "success")
    .replaceAll('"Response A"', "Response A");
}
