import type { ATS } from "../portal/pConsts.ts";
import type { SeedData } from "../portal/pTypes.ts";
import type { Bag, HttpMethod } from "../types.ts";

/** Optional request settings for the step builders. */
export interface ReqOpts {
  asAdmin?: boolean | "invalid";
  query?: Record<string, string>;
  body?: unknown;
}

/** HTTP request sent for a step. */
export interface Req extends ReqOpts {
  method: HttpMethod;
  path: string;
}

/** Select the response fields or redirect details to compare. */
export type Project = (value: unknown, url?: string) => unknown;

/** Expected HTTP status and response comparison. */
export type Res = { status: number } & (
  | { mode: "status" }
  | { mode: "partial"; value: object }
  | { mode: "exact"; value: unknown }
  | { mode: "projected"; value: unknown; project: Project }
);

/**
 * Defines a single step in an end-to-end flow.
 */
export interface Step {
  name: string;
  req: Req;
  res: Res;
  /** Override request options using values stored during this run. */
  retrieve?: (storage: Bag) => ReqOpts;
  /** Merge values from the validated response body into this run's storage. */
  store?: (value: unknown) => Bag;
  /** Require an explicit yes before continuing. */
  confirm?: string;
}

/** Settings apply to the whole flow, including steps composed from other arrays. */
export interface Flow {
  steps: Step[];
  name?: string;
  /** Prepare fixtures once before the first step. */
  seed?: { name: string; data: SeedData };
  requiredCompanies?: readonly ATS[];
}

/** A plain step array uses the runner defaults. */
export type FlowDefinition = Flow | Step[];
