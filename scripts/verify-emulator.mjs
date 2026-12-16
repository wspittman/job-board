import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { config } from "../packages/backend/src/config.ts";
import { db } from "../packages/backend/src/db/db.ts";
import { datasets } from "../packages/cli/src/db/datasets.ts";

const endpoint = new URL(config.DATABASE_URL);
if (
  config.NODE_ENV !== "dev" ||
  endpoint.protocol !== "https:" ||
  !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname) ||
  config.DATABASE_MOCK_DATA_JSON ||
  config.DATABASE_MOCK_DATA_PATH
) {
  throw new Error(
    "Verification requires dev mode and a loopback HTTPS Cosmos emulator without mocks.",
  );
}

async function freePort() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  socket.close();
  await once(socket, "close");
  return port;
}

async function waitForBackend(server, url) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline && server.exitCode === null) {
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(1000),
    }).catch(() => undefined);
    if (response?.ok && (await response.json()).status === "success") return;
    await delay(250);
  }
  throw new Error(`Temporary backend failed to start at ${url}`);
}

async function runCli(env, ...args) {
  console.log("Running CLI", ...args);
  try {
    await promisify(execFile)(process.execPath, ["src/index.ts", ...args], {
      cwd: new URL("../packages/cli/", import.meta.url),
      env,
      timeout: 90000,
    });
  } catch (error) {
    console.error(error.stdout, error.stderr);
    throw error;
  }
}

/** Change a company outside Harbor's search results so restoration is checked independently. */
async function verify(env) {
  const fixture = datasets
    .get("search")(Date.now())
    .companies.find((company) => company.id === "seed-northstar");
  assert.ok(fixture, "The search dataset needs seed-northstar");
  const unrelated = {
    id: randomUUID(),
    ats: "lever",
    name: "Emulator verification",
  };
  await db.company.upsert(unrelated);
  try {
    await runCli(env, "db", "seed", "search");
    await runCli(env, "e2e", "searchAndApply");
    await runCli(env, "e2e", "smokeLocal");
    await db.company.upsert({ ...fixture, name: "Modified fixture" });
    try {
      await runCli(env, "e2e", "smokeLocal");
      assert.equal(
        (await db.company.get(unrelated))?.name,
        unrelated.name,
        "The unrelated company changed or disappeared",
      );
      assert.equal(
        (await db.company.get(fixture))?.name,
        fixture.name,
        `smokeLocal did not restore ${fixture.id}`,
      );
    } finally {
      await db.company.upsert(fixture);
    }
  } finally {
    await db.company.remove(unrelated);
  }
}

console.log("Connecting to the local Cosmos DB emulator");
config.DATABASE_LOCAL_CERT_PATH = resolve(
  "packages/backend",
  config.DATABASE_LOCAL_CERT_PATH,
);
await db.connect();
const port = await freePort();
const env = {
  ...process.env,
  PORT: String(port),
  API_URL: `http://127.0.0.1:${port}/api/`,
  DATABASE_LOCAL_CERT_PATH: config.DATABASE_LOCAL_CERT_PATH,
};
const server = spawn(process.execPath, ["src/app.ts"], {
  cwd: new URL("../packages/backend/", import.meta.url),
  env,
  stdio: ["ignore", "ignore", "inherit"],
});
try {
  await waitForBackend(server, env.API_URL);
  await verify(env);
  console.log("Emulator verification passed.");
} finally {
  server.kill();
}
