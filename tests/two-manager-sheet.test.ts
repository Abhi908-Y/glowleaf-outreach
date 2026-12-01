import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The 6-creator, 2-manager sheet is built from the professor's template and must pass our own validator.
describe("two-manager test sheet", () => {
  it("parses cleanly: 6 invitations, 2 managers, 3 creators each", async () => {
    const { parseWorkbook } = await import("@/lib/parse");
    const p = await parseWorkbook(readFileSync("test-data/Glowleaf_Test_6_TwoManagers.xlsx"));
    expect(p.errors).toEqual([]);
    expect(p.ok).toBe(true);
    expect(p.invitations).toHaveLength(6);
    const by = Object.groupBy(p.invitations, (i) => i.managerEmail);
    expect(Object.values(by).map((x) => x!.length)).toEqual([3, 3]);
  });
});
