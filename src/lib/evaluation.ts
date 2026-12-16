export type NormalizedResponse = {
  raw: string;
  summary: string;
  observations: unknown[];
  interpretations: unknown[];
  uncertainties: unknown[];
};
const labels = ["Response A", "Response B", "Response C", "Response D"];
export function assignBlindLabels(modelIds: string[], random = Math.random) {
  const shuffled = [...modelIds];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return Object.fromEntries(shuffled.map((id, index) => [id, labels[index]]));
}
export function normalizeResponse(raw: string): NormalizedResponse {
  try {
    const parsed = JSON.parse(raw) as Partial<NormalizedResponse>;
    return {
      raw,
      summary: typeof parsed.summary === "string" ? parsed.summary : raw,
      observations: Array.isArray(parsed.observations)
        ? parsed.observations
        : [],
      interpretations: Array.isArray(parsed.interpretations)
        ? parsed.interpretations
        : [],
      uncertainties: Array.isArray(parsed.uncertainties)
        ? parsed.uncertainties
        : [],
    };
  } catch {
    return {
      raw,
      summary: raw,
      observations: [],
      interpretations: [],
      uncertainties: [],
    };
  }
}

export function responseDisplayLabel(
  response: { model: string; blindLabel: string },
  mode: "blind" | "diagnostic",
) {
  return mode === "diagnostic" ? response.model : response.blindLabel;
}
