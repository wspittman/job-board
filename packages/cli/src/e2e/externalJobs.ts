import assert from "node:assert/strict";
import type { Bag } from "../types.ts";
import type { Step } from "./e2eTypes.ts";
import { ats, companyId as firstBoard, formStep, req, res } from "./step.ts";

const companyId = firstBoard ?? "";

const refresh = { ats, companyIds: [companyId] };

function trackedRedirect(_: unknown, location?: string) {
  assert.ok(
    location && URL.canParse(location),
    "Expected an absolute redirect URL",
  );
  const url = new URL(location);
  assert.ok(["http:", "https:"].includes(url.protocol));
  assert.match(url.hostname, /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i);
  assert.ok(!url.hostname.endsWith(".localhost"));
  assert.deepEqual(url.searchParams.getAll("utm_source"), [
    "betterjobboard.net",
  ]);
  assert.deepEqual(url.searchParams.getAll("utm_medium"), ["apply"]);
  return true;
}

const absent = [
  formStep("Ignored job is absent", req.get("jobs"), res.exact(200, []), {
    retrieve: (storage: Bag) => ({
      query: { companyId, jobId: storage["jobId"] as string },
    }),
  }),
  formStep(
    "Ignored job cannot be opened",
    req.get("job/apply"),
    res.err("Job not found", 404),
    {
      retrieve: (storage: Bag) => ({
        query: { companyId, id: storage["jobId"] as string },
      }),
    },
  ),
];

const jobsLongAgo = new Date(2026, 0, 1).getTime();
const jobCompletion =
  "Log has RefreshJobsForCompany and all RefreshJobInfo completion";
const boardCompletion = `${jobCompletion} for ${ats}/${companyId}.`;

/** Import and refresh jobs, then verify the selected job stays ignored. */
export const jobs: Step[] = [
  formStep(
    "Import board jobs",
    req.post("refresh/jobs", { body: refresh }),
    res.accepted,
    { confirm: boardCompletion },
  ),
  formStep(
    "Select an active job",
    req.get("jobs", { query: { companyId } }),
    res.ok(),
    {
      store: (value: unknown) => {
        assert.ok(Array.isArray(value));
        assert.ok(
          value.length,
          `Unmet prerequisite: no eligible jobs for ${companyId}. Check Greenhouse availability, expiry and filters.`,
        );
        const { id } = value[0] as Record<string, unknown>;
        return { jobId: id };
      },
    },
  ),
  formStep(
    "Check tracked apply redirect",
    req.get("job/apply"),
    res.projected(302, true, trackedRedirect),
    {
      retrieve: (storage: Bag) => ({
        query: { companyId, id: storage["jobId"] as string },
      }),
    },
  ),

  formStep(
    "Repeat board refresh",
    req.post("refresh/jobs", { body: refresh }),
    res.accepted,
    { confirm: `${boardCompletion} (No new jobs).` },
  ),
  formStep(
    "Refresh with historical cutoff",
    req.post("refresh/jobs", {
      body: { ...refresh, replaceJobsOlderThan: jobsLongAgo },
    }),
    res.accepted,
    { confirm: `${boardCompletion} (No new jobs).` },
  ),
  formStep(
    "Force job replacement",
    req.post("refresh/jobs", {
      body: { ...refresh, replaceJobsOlderThan: "now" },
    }),
    res.accepted,
    { confirm: `${boardCompletion} (Reprocess all jobs).` },
  ),
  formStep(
    "Full ATS",
    req.post("refresh/jobs", { body: { ats } }),
    res.accepted,
    { confirm: `${jobCompletion} for all ${ats} companies.` },
  ),
  formStep("Full Site", req.post("refresh/jobs", { body: {} }), res.accepted, {
    confirm: `${jobCompletion} for all companies.`,
  }),
  formStep("Ignore target", req.del("company/job"), res.ok(), {
    retrieve: (storage: Bag) => ({
      body: { ats, companyId, jobId: storage["jobId"] },
    }),
  }),
  ...absent,
  // Bypass the listing ETag while keeping jobs imported during this run.
  formStep(
    "Fetch a fresh listing",
    req.post("refresh/jobs", {
      body: { ...refresh, replaceJobsOlderThan: Date.UTC(2024, 0, 1) },
    }),
    res.accepted,
    {
      confirm: `${boardCompletion} Verify a fresh listing (ATS_Jobs_All). Verify on Greenhouse that the selected job on ${companyId} was still listed, eligible and updated within 90 days during this refresh. An ignored count alone is insufficient.`,
    },
  ),
  ...absent,
];
