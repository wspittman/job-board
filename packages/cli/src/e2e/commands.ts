import assert from "node:assert/strict";
import { createInterface } from "node:readline";
import { config } from "../config.ts";
import { assertLocalEmulator, seedDatabase } from "../portal/pDatabase.ts";
import { logger } from "../portal/pLogger.ts";
import { CommandError, type Bag, type Command } from "../types.ts";
import { apiCall } from "../utils/http.ts";
import type { Flow } from "./e2eTypes.ts";
import { FLOW_NAMES, getFlow } from "./flows.ts";

const REQUEST_TIMEOUT_MS = 15_000;

export const e2e: Command = {
  args: "<FLOW>",
  usage: [
    "Run the e2e tests against a running local server",
    `FLOW: ${FLOW_NAMES}`,
  ],
  run: async ([name]: string[]): Promise<void> => {
    const flow = name && getFlow(name);
    if (!flow) {
      throw new CommandError("Invalid argument: FLOW");
    }

    for (const ats of flow.requiredCompanies ?? []) {
      if (!config.E2E_COMPANIES[ats]?.length) {
        throw new CommandError(`E2E_COMPANIES needs IDs for ${ats}.`);
      }
    }

    await runFlow(flow);
  },
};

/**
 * Execute the named flow against the configured backend API.
 */
export async function runFlow(flow: Flow): Promise<void> {
  assertLocalEmulator();
  const { name, steps, seed } = flow;
  logger.info(`Running flow "${name}"`);

  if (seed) {
    try {
      await seedDatabase(seed.data);
    } catch (cause) {
      throw new Error(
        `Failed to seed dataset "${seed.name}": ${cause instanceof Error ? cause.message : String(cause)}`,
        { cause },
      );
    }
  }

  try {
    const storage: Bag = {};
    for (let i = 0; i < steps.length; i++) {
      await runStep(flow, i, storage);
    }
  } catch (err) {
    if (err instanceof assert.AssertionError) {
      logger.error("Assertion Error", {
        message: err.message.split("\n")[0],
        expected: err.expected,
        actual: err.actual,
      });
    }
    throw err;
  }

  logger.info(`Flow "${name}" completed successfully.`);
}

async function runStep(flow: Flow, idx: number, storage: Bag): Promise<void> {
  const step = flow.steps[idx];
  if (!step) throw new Error("Bad flow.steps index");
  const { name, req, res, retrieve, store, confirm } = step;
  const { method, path, ...opts } = req;
  const stepStr = `[${idx + 1}/${flow.steps.length}]`;
  const context = `${flow.name} ${method} ${path || "/"} (${name})`;

  logger.info(`${stepStr} ${context}`);

  if (retrieve) {
    Object.assign(opts, retrieve(storage));
  }

  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  let response;

  try {
    response = await apiCall(method, path, {
      ...opts,
      signal,
      env: "local",
      stopRedirect: true,
      throwOnError: false,
    });
  } catch (cause) {
    const reason = signal.aborted
      ? `Request timed out after ${REQUEST_TIMEOUT_MS} ms`
      : "Request failed";
    throw new Error(`FAIL: Step ${stepStr} ${reason} in ${context}`, { cause });
  }

  const { status, value, stopRedirectUrl } = response;
  logger.info(`[${status}]`, value);

  try {
    assert.equal(status, res.status);
    switch (res.mode) {
      case "status":
        break;
      case "partial":
        assert.partialDeepStrictEqual(value, res.value);
        break;
      case "exact":
        assert.deepEqual(value, res.value);
        break;
      case "projected":
        assert.deepEqual(res.project(value, stopRedirectUrl), res.value);
        break;
    }
    if (store) {
      Object.assign(storage, store(value));
    }
  } catch (error) {
    if (error instanceof assert.AssertionError) {
      const reason = status !== res.status ? "Wrong Status" : "Wrong Response";
      error.message = `FAIL: Step ${stepStr} ${reason} in ${context}\n${error.message}`;
    }
    throw error;
  }

  if (confirm) {
    await confirmEvidence(confirm);
  }
}

/** Only an explicit yes confirms background work. EOF and cancellation fail closed. */
async function confirmEvidence(msg: string) {
  const input = process.stdin;
  const incomplete = new Error(`Incomplete: missing confirmation. ${msg}`);
  if (input.destroyed || input.readableEnded) throw incomplete;
  logger.info(`Confirm (y/n): ${msg}`);
  const reader = createInterface({ input, output: process.stdout });
  try {
    await new Promise<void>((resolve, reject) => {
      reader.once("close", () => reject(incomplete));
      reader.once("SIGINT", () => reject(incomplete));
      reader.once("error", () => reject(incomplete));
      reader.once("line", (line) => {
        if (line.trim().toLowerCase() === "y") resolve();
        else reject(incomplete);
      });
    });
  } finally {
    reader.close();
  }
}
