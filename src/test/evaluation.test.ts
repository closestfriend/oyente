import { describe, expect, it } from "vitest";
import { assignBlindLabels, normalizeResponse } from "@/lib/evaluation";

describe("blind evaluation", () => {
  it("assigns neutral labels from a supplied order rather than completion order", () => {
    expect(assignBlindLabels(["slow-model", "fast-model"], () => 0.99)).toEqual(
      {
        "slow-model": "Response A",
        "fast-model": "Response B",
      },
    );
  });

  it("retains raw model text when structured JSON is malformed", () => {
    const result = normalizeResponse("{not valid json");
    expect(result.raw).toBe("{not valid json");
    expect(result.summary).toBe("{not valid json");
  });
});

describe("response labels", () => {
  it("uses the requested model identity in diagnostic mode", async () => {
    const { responseDisplayLabel } = await import("@/lib/evaluation");
    expect(
      responseDisplayLabel(
        { model: "xiaomi/mimo-v2.5", blindLabel: "Response B" },
        "diagnostic",
      ),
    ).toBe("xiaomi/mimo-v2.5");
  });
});
