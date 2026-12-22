import assert from "node:assert/strict";
import { config } from "../config.ts";
import { seedDatabase } from "../portal/pDatabase.ts";
import { logger } from "../portal/pLogger.ts";
import { CommandError, type Command } from "../types.ts";
import { apiCall } from "../utils/http.ts";
import type { Flow, Step } from "./e2eTypes.ts";
import { flows } from "./flows.ts";

const REQUEST_TIMEOUT_MS = 15_000;

export const e2e: Command = {
  args: "<FLOW>",
  usage: [
    "Run the e2e tests against a running local server",
    `FLOW: ${Object.keys(flows).join("|")}`,
  ],
  run: async ([name]: string[]): Promise<void> => {
    const definition = name && flows[name];
    if (!definition || !Object.hasOwn(flows, name)) {
      throw new CommandError("Invalid argument: FLOW");
    }

    const flow: Flow = Array.isArray(definition)
      ? { steps: definition }
      : definition;
    for (const ats of flow.requiredCompanies ?? []) {
      if (!config.E2E_COMPANIES[ats]?.length) {
        throw new CommandError(
          `E2E_COMPANIES needs IDs for ${ats}. Example: ashby:a|greenhouse:g|lever:l`,
        );
      }
    }
    await runFlow(name, flow);
  },
};

/**
 * Execute the named flow against the configured backend API.
 */
export async function runFlow(
  name: string,
  { steps, seed }: Flow,
): Promise<void> {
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

  logger.info(`Running flow "${name}"`);

  try {
    for (let i = 0; i < steps.length; i++) {
      await runStep(name, i + 1, steps.length, steps[i]!);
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

async function runStep(
  flow: string,
  n: number,
  total: number,
  { name, req, res, confirm }: Step,
): Promise<void> {
  const { method, path, ...opts } = req;
  logger.info(`[${n}/${total}] ${method} ${path}: ${name}`);

  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const context = `${flow} ${method} ${path || "/"} (${name})`;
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
    throw new Error(`FAIL: Step ${n} ${reason} in ${context}`, { cause });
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
  } catch (error) {
    if (error instanceof assert.AssertionError) {
      const reason = status !== res.status ? "Wrong Status" : "Wrong Response";
      const company = opts.query?.["companyId"];
      error.message = `FAIL: Step ${n} ${reason} in ${context}${company ? " for " + company : ""}\n${error.message}`;
    }
    throw error;
  }

  if (confirm) {
    logger.info(`${confirm}, then press Enter to continue...`);
    await new Promise<void>((resolve) => {
      // When you attach a data listener to process.stdin, it switches the stream into "flowing" mode.
      // To allow the script to exit, you need to explicitly pause() the stdin stream after receiving the data.
      process.stdin.resume();
      process.stdin.once("data", () => {
        process.stdin.pause();
        resolve();
      });
    });
  }
}
