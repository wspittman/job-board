import assert from "node:assert/strict";
import { after, test } from "node:test";
import { afterReset, mockFetch, setEnv } from "../setup.ts";

setEnv({
  DATABASE_URL: "https://localhost.example.com:8081",
  DATABASE_MOCK_DATA_JSON: "{}",
});
const { seedDatabase } = await import("../../src/portal/pDatabase.ts");
const { runFlow } = await import("../../src/e2e/commands.ts");
const { formStep, req, res } = await import("../../src/e2e/step.ts");
after(afterReset);

test("unseeded flows reject remote Cosmos before the first request", async () => {
  const fetch = mockFetch(async () => new Response());
  await assert.rejects(
    runFlow({
      name: "unseeded",
      steps: [formStep("Search", req.get("jobs"), res.ok())],
    }),
    /local Cosmos emulator/,
  );
  assert.equal(fetch.callCount(), 0);
});

test("rejects a remote endpoint before modifying fixtures", async () => {
  await assert.rejects(seedDatabase({}), /local Cosmos emulator/);
  await assert.rejects(
    seedDatabase({ resetMetadata: true }),
    /local Cosmos emulator/,
  );
});
