import { CosmosClient } from "@azure/cosmos";
import fs from "node:fs";
import { Agent } from "node:https";
import { config } from "../../../backend/src/config.ts";
import { db } from "../../../backend/src/db/db.ts";
import { logger } from "./pLogger.ts";
import type { SeedData } from "./pTypes.ts";

const databaseName = "jobboard";
const endpoint = config.DATABASE_URL;

/** Deletes the local database if it exists. */
export async function clearDatabase(): Promise<void> {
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

/** Upserts a named dataset into the local database. */
export async function seedDatabase(seedData: SeedData): Promise<void> {
  const { companies = [], jobs = [], metadata = [] } = seedData;
  logger.info(`Seeding ${databaseName} on ${endpoint}.`);
  await db.connect();

  for (const company of companies) await db.company.upsert(company);
  for (const job of jobs) await db.job.upsert(job);
  for (const document of metadata) await db.metadata.upsert(document);

  logger.info(
    `Upserted ${companies.length} companies, ${jobs.length} jobs, and ${metadata.length} metadata documents.`,
  );
}
