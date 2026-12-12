import assert from "node:assert/strict";
import { after, suite, test } from "node:test";
import { e2e } from "../../src/e2e/commands.ts";
import { afterReset, mockFetch } from "../setup.ts";

after(afterReset);

suite("e2e command", () => {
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
