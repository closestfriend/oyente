export type ComparisonCard = {
  model: string;
  blindLabel: string;
  status: string;
  raw?: string;
  normalized?: {
    summary?: string;
    observations?: unknown[];
    interpretations?: unknown[];
    uncertainties?: unknown[];
  };
  error?: string;
  latencyMs?: number | null;
  actualProvider?: string | null;
  finishReason?: string | null;
};

export const SAMPLE_AUDIO_URL = "/samples/piano.wav";
export const SAMPLE_AUDIO_NAME = "mozart-sonata-14-cc0.wav";
export const SAMPLE_AUDIO_DURATION = 6.0;
export const SAMPLE_PROMPT =
  "Analyze instrumentation, rhythmic feel, harmonic movement, arrangement, production, and uncertainty. Cite timestamps for changes.";

/**
 * Built-in walkthrough using the repository's cleared CC0 Mozart Piano Sonata No. 14
 * excerpt (`public/samples/piano.wav`). Clearly labeled as a static walkthrough so
 * visitors without an OpenRouter key can inspect the blind-vs-diagnostic workflow
 * before running a live BYOK comparison.
 */
export const SAMPLE_COMPARISON_RESULTS: ComparisonCard[] = [
  {
    model: "sample/detailed-analyst (walkthrough)",
    blindLabel: "Response A",
    status: "success",
    actualProvider: "Built-in CC0 walkthrough (no live API call)",
    latencyMs: 0,
    finishReason: "stop",
    raw: JSON.stringify(
      {
        summary:
          "Solo acoustic piano playing an unhurried, classical minor-key opening with clear room ambience and measured rubato across the 6-second excerpt.",
        observations: [
          "00:00–00:06: Single acoustic grand piano; no percussion, bass, or vocal elements.",
          "00:00–00:03: Steady left-hand bass octaves anchor a slow, stately pulse.",
          "00:03–00:06: Right-hand melodic figure rises slightly in dynamic weight while decay tails overlap via sustain pedal.",
        ],
        interpretations: [
          "Phrasing and pedaling reflect classical solo repertoire (Mozart Piano Sonata No. 14, CC0 stimulus).",
          "Close-to-mid room miking preserves natural hammer transients without heavy modern compression.",
        ],
        uncertainties: [
          "Excerpt length (6 s) prevents confirming full movement form or subsequent tempo changes.",
          "Exact microphone array and hall dimensions cannot be determined from mono PCM audio alone.",
        ],
      },
      null,
      2,
    ),
    normalized: {
      summary:
        "Solo acoustic piano playing an unhurried, classical minor-key opening with clear room ambience and measured rubato across the 6-second excerpt.",
      observations: [
        "00:00–00:06: Single acoustic grand piano; no percussion, bass, or vocal elements.",
        "00:00–00:03: Steady left-hand bass octaves anchor a slow, stately pulse.",
        "00:03–00:06: Right-hand melodic figure rises slightly in dynamic weight while decay tails overlap via sustain pedal.",
      ],
      interpretations: [
        "Phrasing and pedaling reflect classical solo repertoire (Mozart Piano Sonata No. 14, CC0 stimulus).",
        "Close-to-mid room miking preserves natural hammer transients without heavy modern compression.",
      ],
      uncertainties: [
        "Excerpt length (6 s) prevents confirming full movement form or subsequent tempo changes.",
        "Exact microphone array and hall dimensions cannot be determined from mono PCM audio alone.",
      ],
    },
  },
  {
    model: "sample/concise-listener (walkthrough)",
    blindLabel: "Response B",
    status: "success",
    actualProvider: "Built-in CC0 walkthrough (no live API call)",
    latencyMs: 0,
    finishReason: "stop",
    raw: JSON.stringify(
      {
        summary:
          "Sparse, contemplative solo piano clip with moderate sustain and gentle dynamic contour.",
        observations: [
          "00:00–00:06: Solo piano throughout, mono mix with clean noise floor.",
          "00:02–00:05: Articulation softens slightly into a legato cadence.",
        ],
        interpretations: [
          "Tonal center feels dark and classical rather than jazz-voiced or synth-layered.",
        ],
        uncertainties: [
          "Too short to identify larger harmonic progression beyond the opening phrase.",
        ],
      },
      null,
      2,
    ),
    normalized: {
      summary:
        "Sparse, contemplative solo piano clip with moderate sustain and gentle dynamic contour.",
      observations: [
        "00:00–00:06: Solo piano throughout, mono mix with clean noise floor.",
        "00:02–00:05: Articulation softens slightly into a legato cadence.",
      ],
      interpretations: [
        "Tonal center feels dark and classical rather than jazz-voiced or synth-layered.",
      ],
      uncertainties: [
        "Too short to identify larger harmonic progression beyond the opening phrase.",
      ],
    },
  },
];
