import { describe, expect, it } from "vitest";
import {
  filterAudioModels,
  selectNewestAudioModels,
  supportsJsonResponse,
} from "@/lib/models";

describe("filterAudioModels", () => {
  it("excludes catalog entries without declared audio input", () => {
    expect(
      filterAudioModels([
        {
          id: "audio-model",
          name: "Audio",
          architecture: { input_modalities: ["text", "audio"] },
        },
        {
          id: "text-model",
          name: "Text",
          architecture: { input_modalities: ["text"] },
        },
      ]),
    ).toMatchObject([{ id: "audio-model" }]);
  });
});

describe("selectNewestAudioModels", () => {
  it("limits the chooser to the 30 newest audio-capable models", () => {
    const catalog = Array.from({ length: 35 }, (_, i) => ({
      id: `model-${i}`,
      name: `Model ${i}`,
      created: i,
      architecture: { input_modalities: ["audio"] },
    }));
    const selected = selectNewestAudioModels(catalog, 30);
    expect(selected).toHaveLength(30);
    expect(selected[0].id).toBe("model-34");
    expect(selected.at(-1)?.id).toBe("model-5");
  });
});

describe("supportsJsonResponse", () => {
  it("accepts a model that lists response_format", () => {
    expect(
      supportsJsonResponse({
        supported_parameters: ["max_tokens", "response_format", "temperature"],
      }),
    ).toBe(true);
  });

  it("rejects a model whose parameter list omits response_format", () => {
    // perceptron/perceptron-mk1.5 lists structured_outputs but not response_format
    expect(
      supportsJsonResponse({
        supported_parameters: ["max_tokens", "structured_outputs"],
      }),
    ).toBe(false);
  });

  it("keeps a model with no parameter list selectable, since support is unknown", () => {
    expect(supportsJsonResponse({})).toBe(true);
  });
});
