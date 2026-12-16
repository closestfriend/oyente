import { describe, expect, it } from "vitest";
import { promptTemplates } from "@/lib/prompt-templates";

describe("mainstream listening prompts", () => {
  it("includes concrete mix, danceability, and production-improvement templates", () => {
    const labels = promptTemplates.map((template) => template.label);
    expect(labels).toEqual(
      expect.arrayContaining([
        "Mix clarity and balance",
        "Danceability and movement",
        "Production improvement notes",
      ]),
    );
    expect(
      promptTemplates.find(
        (template) => template.label === "Production improvement notes",
      )?.prompt,
    ).toMatch(/specific production changes/i);
  });

  it("includes the full mainstream listening and lineage template set", () => {
    const labels = promptTemplates.map((template) => template.label);
    expect(labels).toEqual(
      expect.arrayContaining([
        "First-listen verdict",
        "Vocal clarity and presence",
        "Hook and replay value",
        "Energy for a setting",
        "Reference-track comparison",
        "Intro and ending effectiveness",
        "Low-end and impact check",
        "Accessibility for casual listeners",
        "Song lineage and scene context",
      ]),
    );
    expect(
      promptTemplates.find(
        (template) => template.label === "Song lineage and scene context",
      )?.prompt,
    ).toMatch(/subgenre/i);
    expect(
      promptTemplates.find(
        (template) => template.label === "Song lineage and scene context",
      )?.prompt,
    ).toMatch(/uncertainty/i);
  });
});
