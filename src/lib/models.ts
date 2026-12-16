export type CatalogModel = {
  id: string;
  name: string;
  created?: number;
  context_length?: number;
  pricing?: Record<string, string>;
  architecture?: {
    input_modalities?: string[];
    output_modalities?: string[];
    modality?: string;
    tokenizer?: string;
  };
  supported_parameters?: string[];
  top_provider?: { context_length?: number; max_completion_tokens?: number };
  // Per-model reasoning controls as declared by the catalog (see reasoning.ts).
  reasoning?: {
    supported_efforts?: string[] | null;
    default_effort?: string | null;
    mandatory?: boolean;
    supports_max_tokens?: boolean;
  } | null;
};
export const AUDIO_MODEL_SHORTLIST_SIZE = 30;
// Every Auralis request asks for response_format with require_parameters and no
// fallbacks, so a model whose catalog entry omits response_format has no
// endpoint that can serve it ("No endpoints found that can handle the
// requested parameters"). An entry with no parameter list at all is unknown,
// so it stays selectable.
export function supportsJsonResponse(
  model: Pick<CatalogModel, "supported_parameters">,
) {
  return model.supported_parameters?.includes("response_format") ?? true;
}
export function filterAudioModels(models: CatalogModel[]) {
  return models.filter((model) =>
    model.architecture?.input_modalities?.includes("audio"),
  );
}
export function selectNewestAudioModels(
  models: CatalogModel[],
  limit = AUDIO_MODEL_SHORTLIST_SIZE,
) {
  return filterAudioModels(models)
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
    .slice(0, limit);
}
export async function getAudioModels(
  limit = AUDIO_MODEL_SHORTLIST_SIZE,
): Promise<CatalogModel[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(
      `https://openrouter.ai/api/v1/models?input_modalities=audio&sort=newest&limit=${limit}`,
      {
        signal: controller.signal,
        headers: process.env.OPENROUTER_API_KEY
          ? { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` }
          : {},
        next: { revalidate: 300 },
      },
    );
    if (!response.ok)
      throw new Error(`Model discovery failed (${response.status}).`);
    const payload = (await response.json()) as { data?: CatalogModel[] };
    return selectNewestAudioModels(payload.data ?? [], limit);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw new Error("Model discovery timed out. Try refreshing.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
