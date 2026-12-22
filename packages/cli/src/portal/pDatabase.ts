import { CosmosClient } from "@azure/cosmos";
import fs from "node:fs";
import { Agent } from "node:https";
import { config } from "../../../backend/src/config.ts";
import { db } from "../../../backend/src/db/db.ts";
import { logger } from "./pLogger.ts";
import type { SeedData } from "./pTypes.ts";

const databaseName = "jobboard";

/** Reject non-local Cosmos endpoints before modifying emulator data. */
export function assertLocalEmulator() {
  const url = new URL(config.DATABASE_URL);
  if (
    url.protocol !== "https:" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  ) {
    throw new Error("Expected a local Cosmos emulator endpoint.");
  }
}

/** Deletes the local database if it exists. */
export async function clearDatabase(): Promise<void> {
  assertLocalEmulator();
  const endpoint = config.DATABASE_URL;
  const agent = new Agent({
    ca: fs.readFileSync(config.DATABASE_LOCAL_CERT_PATH),
  });
  const client = new CosmosClient({
    endpoint,
    key: config.DATABASE_KEY,
    agent,
  });

  try {
    await client.database(databaseName).delete();
    logger.info(`Deleted ${databaseName} on ${endpoint}.`);
  } catch (error) {
    if (
      typeof error !== "object" ||
      error === null ||
      !("code" in error) ||
      error.code !== 404
    ) {
      throw error;
    }
    logger.info(`${databaseName} is already absent.`);
  } finally {
    client.dispose();
    agent.destroy();
  }
}

/** Apply requested metadata resets, fixture upserts and ignore marker removals locally. */
export async function seedDatabase(seedData: SeedData): Promise<void> {
  assertLocalEmulator();
  const {
    companies = [],
    jobs = [],
    metadata = [],
    etags = [],
    removeIgnoreJobs = [],
  } = seedData;
  logger.info(`Seeding ${databaseName} on ${config.DATABASE_URL}.`);
  await db.connect();

  if (seedData.resetMetadata) {
    await db.metadata.deleteItem("company", "company");
    await db.metadata.deleteItem("job", "job");
  }

  for (const company of companies) await db.company.upsert(company);
  for (const job of jobs) await db.job.upsert(job);
  for (const { company, id, value } of etags)
    await db.eTag.set(id, company, value);
  for (const document of metadata) await db.metadata.upsert(document);
  for (const { company, jobId } of removeIgnoreJobs) {
    const partition = company.ats + "+" + company.id;
    await db.ignoreJob.deleteItem(jobId, partition);
  }

  logger.info(
    `Upserted ${companies.length} companies, ${jobs.length} jobs, and ${metadata.length} metadata documents.`,
  );
}
