// Opt-in check against the real Gemini API (costs ~240 calls). Run:  RUN_GEMINI=1 npx vitest run tests/gemini.live.test.ts
// Writes test-data/gemini-check-report.txt. Skipped in normal runs.
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe.skipIf(!process.env.RUN_GEMINI)("real Gemini on the 100-creator sheet", () => {
  it("handles every reply the way the rules expect", async () => {
    for (const l of readFileSync(".env.local", "utf8").split("\n")) {
      const m = l.match(/^(GEMINI_API_KEY|GEMINI_MODEL)=(.*)$/);
      if (m) process.env[m[1]] = m[2].trim();
    }
    delete process.env.DATABASE_URL;
    expect(process.env.GEMINI_API_KEY).toBeTruthy();

    const { parseWorkbook } = await import("@/lib/parse");
    const { createRun, getView } = await import("@/lib/run");
    const expected = readFileSync("test-data/expected_results.csv", "utf8").trim().split("\n").slice(1).map((l) => {
      const c = l.split(",");
      return { id: c[0], scenario: c[5], status: c[6], fee: c[7] };
    });

    const t0 = Date.now();
    const p = await parseWorkbook(readFileSync("test-data/Glowleaf_Test_100_Complete.xlsx"));
    const run = await createRun(p, { fileName: "gemini-check" });
    const v = (await getView(run.id))!;
    const secs = Math.round((Date.now() - t0) / 1000);

    const bad = v.invites
      .map((i, k) => ({ i, e: expected[k] }))
      .filter(({ i, e }) => `${i.status} ${i.agreedFee ?? "-"}` !== `${e.status} ${e.fee || "-"}`)
      .map(({ i, e }) => `${e.id} [${e.scenario}] expected ${e.status} ${e.fee || "-"} | got ${i.status} ${i.agreedFee ?? "-"} | ${i.lastEvent}`);

    const offers = v.mails.filter((m) => m.kind === "offer");
    const templated = offers.filter((m) => m.body.includes("and would love to work together on our upcoming")).length;
    const sample = offers.slice(0, 3).map((m) => m.body.split("\n\n")[1]);
    const over = v.invites.filter((i) => i.status === "CONFIRMED" && i.agreedFee! > i.creator.maxFee).length;

    writeFileSync("test-data/gemini-check-report.txt", [
      `model: ${process.env.GEMINI_MODEL}  time: ${secs}s`,
      `invitations: ${v.invites.length}  summary sent: ${Boolean(v.summary)}  mismatches: ${bad.length}  fees above maximum: ${over}`,
      `offers using the plain template opener (Gemini fell back): ${templated}/${offers.length}`,
      "sample Gemini openers:", ...sample.map((s) => "  - " + s),
      "mismatches:", ...bad,
    ].join("\n"));
    expect(over).toBe(0); // the cap holds whatever the model says
  }, 1_500_000);
});
