import assert from "node:assert/strict";
import { after, suite, test } from "node:test";
import { e2e } from "../../src/e2e/commands.ts";
import { flows } from "../../src/e2e/flows.ts";
import { afterReset, mockFetch } from "../setup.ts";

after(afterReset);

suite("e2e command", () => {
  test("smokeLocal runs local checks once without prompts", () => {
    assert.deepEqual(flows["smokeLocal"], [
      ...flows["pings"]!,
      ...flows["validations"]!,
      ...flows["searchAndApply"]!,
    ]);
    assert.ok(flows["smokeLocal"]!.every((step) => !step.confirm));
  });

  test("smokeExternal runs the live flows in order", () => {
    assert.deepEqual(flows["smokeExternal"], [
      ...flows["unknowns"]!,
      ...flows["companies"]!,
      ...flows["jobs"]!,
    ]);
  });

  const data = {
    id: "seed-data-engineer",
    companyId: "seed-harbor",
    title: "Data Engineer",
    isRemote: true,
  };
  const field = {
    id: "seed-field-engineer",
    companyId: "seed-harbor",
    title: "Field Engineer",
    isRemote: false,
  };
  for (const jobs of [[field, data], [data, field, data], []]) {
    test(`searchAndApply rejects Harbor results [${jobs.map((job) => job.id)}]`, async () => {
      const responses = [{ status: "success" }, [], jobs];
      mockFetch(async () => Response.json(responses.shift()));
      assert.ok(e2e.run);
      await assert.rejects(e2e.run(["searchAndApply"]), {
        name: "AssertionError",
        message: /^FAIL: Step 3 Wrong Response/,
        expected: [data, field],
        actual: jobs,
      });
    });
  }

  test("rejects when a step assertion fails", async () => {
    mockFetch(async () => new Response("Unavailable", { status: 503 }));

    assert.ok(e2e.run);
    await assert.rejects(e2e.run(["pings"]), {
      name: "AssertionError",
      message: /^FAIL: Step 1 Wrong Status/,
      expected: 200,
      actual: 503,
    });
  });
});
