import { describe, expect, it } from "vitest";
import {
  CliUsageError,
  findTemplate,
  formatResponseText,
  parseModelList,
  presentResponse,
  sortByLabel,
  type PresentedResponse,
  type ResponseRow,
} from "@/lib/cli-helpers";

describe("parseModelList", () => {
  it("accepts one to four distinct slugs and trims them", () => {
    expect(parseModelList("a/one")).toEqual(["a/one"]);
    expect(parseModelList(" a/one , b/two,a/one ")).toEqual(["a/one", "b/two"]);
    expect(parseModelList("a/1,b/2,c/3,d/4")).toHaveLength(4);
  });

  it.each([undefined, "", "a/1,b/2,c/3,d/4,e/5"])(
    "rejects %j",
    (value) => {
      expect(() => parseModelList(value)).toThrow(CliUsageError);
    },
  );
});

describe("findTemplate", () => {
  it("finds the drum transcription template by a unique part of its name", () => {
    const template = findTemplate("drum sequencing");
    expect(template.label).toBe(
      "Drum sequencing transcription (MIDI-oriented)",
    );
    expect(template.prompt).toMatch(/observations/);
    expect(template.prompt).toMatch(/BACKBEAT/);
  });

  it("prefers an exact label over a partial match", () => {
    expect(findTemplate("Mix clarity and balance").label).toBe(
      "Mix clarity and balance",
    );
  });

  it("explains a miss and an ambiguous query", () => {
    expect(() => findTemplate("zzz")).toThrow(/No template matches/);
    expect(() => findTemplate("and")).toThrow(/matches \d+ templates/);
  });
});

const row = (over: Partial<ResponseRow> = {}): ResponseRow => ({
  blindLabel: "Response A",
  status: "success",
  model: "google/gemini-4-neon",
  returnedModel: "google/gemini-4-neon-001",
  requestedProvider: null,
  actualProvider: "Google AI Studio",
  requestId: "gen-123",
  latencyMs: 21000,
  usage: JSON.stringify({ completion_tokens: 900, cost: 0.0042 }),
  finishReason: "stop",
  error: null,
  raw: JSON.stringify({
    summary: "Dense loop.",
    observations: ["TEMPO: ~140 BPM"],
    interpretations: [],
    uncertainties: ["Snare may be bleed."],
    grid: ["BAR 1 | V1 | x.x.x.x.x.x.x.x."],
    backbeat: "Beat 3",
  }),
  normalized: JSON.stringify({
    summary: "Dense loop.",
    observations: ["TEMPO: ~140 BPM"],
    interpretations: [],
    uncertainties: ["Snare may be bleed."],
  }),
  ...over,
});

describe("presentResponse", () => {
  it("hides identity, provider, request id, usage and timing when blind", () => {
    const blind = presentResponse(row(), false);
    expect(Object.keys(blind).sort()).toEqual([
      "error",
      "extra",
      "finishReason",
      "interpretations",
      "label",
      "observations",
      "status",
      "summary",
      "uncertainties",
    ]);
    expect(JSON.stringify(blind)).not.toMatch(
      /gemini|Google AI Studio|gen-123/,
    );
  });

  it("keeps the finish reason and any extra JSON keys the model added", () => {
    const blind = presentResponse(row({ finishReason: "length" }), false);
    expect(blind.finishReason).toBe("length");
    expect(blind.extra).toEqual({
      grid: ["BAR 1 | V1 | x.x.x.x.x.x.x.x."],
      backbeat: "Beat 3",
    });
  });

  it("reveals identity and parses usage when asked", () => {
    const revealed = presentResponse(row(), true);
    expect(revealed).toMatchObject({
      model: "google/gemini-4-neon",
      actualProvider: "Google AI Studio",
      requestId: "gen-123",
      latencyMs: 21000,
      usage: { completion_tokens: 900, cost: 0.0042 },
    });
  });

  it("accepts normalized as an object (fresh run) or a JSON string (stored run)", () => {
    const fresh = presentResponse(
      row({ normalized: { summary: "Same.", observations: ["x"] } }),
      false,
    );
    expect(fresh.summary).toBe("Same.");
    expect(fresh.observations).toEqual(["x"]);
  });

  it("presents a failed response with its error and no content", () => {
    const failed = presentResponse(
      row({
        status: "failure",
        raw: null,
        normalized: null,
        error: "This operation was aborted",
        finishReason: null,
      }),
      false,
    );
    expect(failed).toMatchObject({
      status: "failure",
      error: "This operation was aborted",
      summary: null,
      observations: [],
      extra: {},
    });
  });
});

describe("formatResponseText", () => {
  it("flags a successful reply that was cut off at the token limit", () => {
    const text = formatResponseText(
      presentResponse(
        row({ finishReason: "length" }),
        false,
      ) as PresentedResponse,
    );
    expect(text).toContain("finish: length");
    expect(text).toContain("cut off at the token limit");
  });

  it("shows the model and cost only when revealed", () => {
    const blind = formatResponseText(
      presentResponse(row(), false) as PresentedResponse,
    );
    const revealed = formatResponseText(
      presentResponse(row(), true) as PresentedResponse,
    );
    expect(blind).not.toMatch(/gemini|cost/);
    expect(revealed).toContain("google/gemini-4-neon via Google AI Studio");
    expect(revealed).toContain("cost $0.0042");
  });

  it("prints extra keys such as a drum grid", () => {
    const text = formatResponseText(
      presentResponse(row(), false) as PresentedResponse,
    );
    expect(text).toContain("grid:");
    expect(text).toContain("BAR 1 | V1 | x.x.x.x.x.x.x.x.");
  });
});

describe("sortByLabel", () => {
  it("orders responses by blind label, not completion order", () => {
    expect(
      sortByLabel([{ label: "Response C" }, { label: "Response A" }]).map(
        (r) => r.label,
      ),
    ).toEqual(["Response A", "Response C"]);
  });
});
