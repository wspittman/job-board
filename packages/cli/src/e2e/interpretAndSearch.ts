import assert from "node:assert/strict";
import type { Filters } from "../portal/pTypes.ts";
import type { Bag } from "../types.ts";
import { checkJob } from "./companyJobs.ts";
import type { Flow } from "./e2eTypes.ts";
import { formStep, req, res } from "./step.ts";

const filterTypes = {
  companyId: "string",
  jobId: "string",
  isRemote: "boolean",
  workTimeBasis: "string",
  jobFamily: "string",
  companyStage: "string",
  payCadence: "string",
  state: "string",
  title: "string",
  city: "string",
  daysSince: "number",
  maxExperience: "number",
  minSalary: "number",
  orderBy: "string",
} satisfies Record<keyof Filters, "string" | "boolean" | "number">;

function checkFilters(value: unknown) {
  assert.ok(value && typeof value === "object" && !Array.isArray(value));
  assert.ok(
    Object.keys(value).some((key) => key !== "orderBy"),
    "Missing search criterion",
  );
  for (const [key, field] of Object.entries(value)) {
    assert.ok(Object.hasOwn(filterTypes, key), `Unknown filter: ${key}`);
    assert.equal(typeof field, filterTypes[key as keyof Filters], key);
    if (typeof field === "string")
      assert.ok(field.trim(), `Blank filter: ${key}`);
    if (typeof field === "number") assert.ok(Number.isFinite(field), key);
  }
  return true;
}

const filtersBag = (value: unknown) => ({
  filters: Object.fromEntries(
    Object.entries(value as object).map(([key, value]) => [key, String(value)]),
  ),
});

const filtersQuery = (storage: Bag) => ({
  query: storage["filters"] as Record<string, string>,
});

/** Follow a public interpretation with the same search a client would send. */
export const interpretAndSearch = {
  steps: [
    formStep(
      "Interpret query",
      req.post("interpret", {
        asAdmin: false,
        body: { query: "Remote software engineering jobs" },
      }),
      res.projected(200, true, checkFilters),
      { store: filtersBag },
    ),
    formStep(
      "Search with interpreted filters",
      req.get("jobs"),
      res.projected(200, true, (jobs) => {
        assert.ok(Array.isArray(jobs));
        jobs.forEach(checkJob);
        return true;
      }),
      { retrieve: filtersQuery },
    ),
  ],
} satisfies Flow;
