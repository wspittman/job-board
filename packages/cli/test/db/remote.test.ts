import assert from "node:assert/strict";
import { after, test } from "node:test";
import { afterReset, setEnv } from "../setup.ts";

setEnv({
  DATABASE_URL: "https://localhost.example.com:8081",
  DATABASE_MOCK_DATA_JSON: "{}",
});
const { seedDatabase } = await import("../../src/portal/pDatabase.ts");
after(afterReset);

test("rejects a remote endpoint before modifying fixtures", async () => {
  await assert.rejects(seedDatabase({}), /local Cosmos emulator/);
  await assert.rejects(
    seedDatabase({ resetMetadata: true }),
    /local Cosmos emulator/,
  );
});
