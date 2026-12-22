import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { removeCompany } from "../../src/controllers/company.ts";
import { db } from "../../src/db/db.ts";
import { mockDBContent } from "../setup.ts";

suite("removeCompany", () => {
  test("clears ignored jobs even when the company has no active jobs", async () => {
    const key = { id: "acme", ats: "greenhouse" } as const;
    await mockDBContent({ company: [key] });
    await db.ignoreJob.upsert("one", key, "Manual");
    await db.ignoreJob.upsert("two", key, "NonEnglish");

    await removeCompany(key);

    assert.deepEqual(await db.ignoreJob.getIds(key), []);
  });
});
