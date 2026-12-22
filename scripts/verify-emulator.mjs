import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { config } from "../packages/backend/src/config.ts";
import { assertLocalEmulator } from "../packages/cli/src/portal/pDatabase.ts";

assertLocalEmulator();
if (
  config.NODE_ENV !== "dev" ||
  config.DATABASE_MOCK_DATA_JSON ||
  config.DATABASE_MOCK_DATA_PATH
) {
  throw new Error("Verification requires a local Cosmos emulator in dev mode.");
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
  while (
    Date.now() < deadline &&
    server.exitCode === null &&
    server.signalCode === null
  ) {
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(1000),
    }).catch(() => undefined);
    if (response?.ok && (await response.json()).status === "success") return;
    await delay(250);
  }
  throw new Error(`Temporary backend failed to start at ${url}`);
}

/** Run the CLI entry point with the temporary backend's URL and certificate. */
async function runCli(env, flow) {
  console.log(`Running npm run cli -- e2e ${flow}`);
  const child = spawn(process.execPath, ["src/index.ts", "e2e", flow], {
    cwd: new URL("../packages/cli/", import.meta.url),
    env,
    stdio: "inherit",
    timeout: 90000,
  });
  const [code, signal] = await once(child, "exit");
  if (code !== 0) throw new Error(`e2e ${flow} failed (${signal ?? code})`);
}

/** Stop each backend before changing the metadata it caches. */
async function withBackend(...flows) {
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
  const stopped = once(server, "exit");
  try {
    await Promise.race([
      waitForBackend(server, env.API_URL),
      stopped.then(() => {
        throw new Error("Backend exited before readiness");
      }),
    ]);
    for (const flow of flows) await runCli(env, flow);
  } finally {
    server.kill();
    await stopped;
  }
}

config.DATABASE_LOCAL_CERT_PATH = resolve(
  "packages/backend",
  config.DATABASE_LOCAL_CERT_PATH,
);
await withBackend("emptyMetadata");
await withBackend("populatedMetadata", "smokeLocal", "smokeLocal", "removeCompany");
console.log("Emulator verification passed.");
