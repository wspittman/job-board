import { Database, Databases } from "@azure/cosmos";
import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { clearDatabase, db, seedDatabase } from "../../src/portal/pDatabase.ts";
import type { SeedData } from "../../src/portal/pTypes.ts";

suite("database portal", () => {
  const clearCases = [
    ["deleted", undefined],
    ["already absent", 404],
    ["forbidden", 403],
  ] as const;

  clearCases.forEach(([name, status]) => {
    test(`clear when ${name}`, async (context) => {
      context.mock.method(fs, "readFileSync", () => Buffer.from("certificate"));
      const provision = context.mock.method(
        Databases.prototype,
        "createIfNotExists",
        async () => {
          assert.fail("Clear should never provision a database");
        },
      );
      const targets: string[] = [];
      const failure = Object.assign(new Error(name), { code: status });
      context.mock.method(
        Database.prototype,
        "delete",
        async function (this: Database) {
          targets.push(this.id);
          if (status) throw failure;
        },
      );

      if (status === 403) {
        await assert.rejects(clearDatabase, (error) => error === failure);
      } else {
        await clearDatabase();
      }
      assert.deepEqual(targets, ["jobboard"]);
      assert.equal(provision.mock.callCount(), 0);
    });
  });

  const company = {
    id: "northstar",
    ats: "greenhouse",
    name: "Northstar",
  } as const;
  const job = {
    id: "platform-engineer",
    companyId: company.id,
    title: "Platform Engineer",
    description: "Build developer tools.",
    postTS: 123_456_789_000,
    applyUrl: "https://example.com/jobs/platform-engineer",
  };
  const metadata = {
    id: "company" as const,
    companyCount: 0,
    companyQuickRef: [],
  };

  [false, true].forEach((withMetadata) => {
    test(`upserts only supplied records with metadata ${withMetadata}`, async (context) => {
      const seedData: SeedData = { companies: [company], jobs: [job] };
      if (withMetadata) seedData.metadata = [metadata];

      const connect = db.connect.bind(db);
      context.mock.method(db, "connect", () => connect({}));

      await seedDatabase(seedData);

      assert.deepEqual(await db.company.query("SELECT * FROM c"), [company]);
      assert.deepEqual(await db.job.query("SELECT * FROM c"), [job]);
      assert.deepEqual(
        await db.metadata.query("SELECT * FROM c"),
        withMetadata ? [metadata] : [],
      );
    });
  });
});
