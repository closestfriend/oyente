import { describe, expect, it } from "vitest";
import { runsToCsv } from "@/lib/export";

describe("analysis export", () => {
  it("emits reproducibility and evaluator fields as CSV columns", () => {
    const csv = runsToCsv([
      {
        id: "run_1",
        audioHash: "abc",
        model: "vendor/model",
        status: "success",
        winner: "Response A",
      },
    ]);
    expect(csv.split("\n")[0]).toBe("run_id,audio_hash,model,status,winner");
    expect(csv).toContain("run_1,abc,vendor/model,success,Response A");
  });
});
