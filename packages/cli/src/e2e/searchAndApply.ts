import { createSearchFixtures } from "../db/datasets.ts";
import { applyStep, jobKey } from "./companyJobs.ts";
import { formStep, req, res } from "./step.ts";

const { harbor, platform, data, field, seedData } = createSearchFixtures(
  Date.now(),
);
const harborQuery = { companyId: harbor.id };
const title = "Bjbquartz";
type SearchJob = (typeof seedData.jobs)[number];

function linkedJob(job: SearchJob) {
  return {
    ...expectedJob(job),
    applyUrl: `/job/apply?${new URLSearchParams(jobKey(job))}`,
  };
}

function expectedJob({ id, companyId, title, presence }: SearchJob) {
  return { id, companyId, title, isRemote: presence === "remote" };
}

/** Preserve result count and order while ignoring metadata and seed timestamps. */
function searchResults(expected: object[], includeLink = false) {
  return res.projected(200, expected, (value) => {
    if (!Array.isArray(value)) {
      return value;
    }
    return value.map((job: unknown) => {
      if (!job || typeof job !== "object") {
        return job;
      }
      const { id, companyId, title, isRemote, applyUrl } = job as Record<
        string,
        unknown
      >;
      return {
        id,
        companyId,
        title,
        isRemote,
        ...(includeLink && { applyUrl }),
      };
    });
  });
}

const searches = [
  formStep(
    "Search Harbor Works",
    req.get("jobs", { query: harborQuery }),
    searchResults([data, field].map(expectedJob)),
  ),
  formStep(
    "Narrow search to remote jobs",
    req.get("jobs", { query: { ...harborQuery, isRemote: "true" } }),
    searchResults([linkedJob(data)], true),
  ),
  formStep(
    "Search by title, newest first",
    req.get("jobs", { query: { title } }),
    searchResults([platform, data].map(expectedJob)),
  ),
  formStep(
    "Search by title, highest salary first",
    req.get("jobs", { query: { title, orderBy: "highest_salary" } }),
    searchResults([data, platform].map(expectedJob)),
  ),
  formStep(
    "Remote Harbor title match",
    req.get("jobs", { query: { ...harborQuery, title, isRemote: "true" } }),
    searchResults([expectedJob(data)]),
  ),
  formStep(
    "No onsite Harbor title match",
    req.get("jobs", { query: { ...harborQuery, title, isRemote: "false" } }),
    res.exact(200, []),
  ),
  formStep(
    "Read Northstar job",
    req.get("jobs", {
      query: { jobId: platform.id, companyId: platform.companyId },
    }),
    searchResults([linkedJob(platform)], true),
  ),
  formStep(
    "Wrong company for Northstar job",
    req.get("jobs", { query: { jobId: platform.id, ...harborQuery } }),
    res.exact(200, []),
  ),
];
const applications = [
  applyStep(data),
  applyStep(platform),
  formStep(
    "Apply to a missing job",
    req.get("job/apply", {
      query: { id: "seed-smoke-missing-job", ...harborQuery },
    }),
    res.err("Job not found", 404),
  ),
];

/** Company ID used in refresh validation requests. */
export const harborCompanyId = harbor.id;
const seed = { name: "search", data: seedData };

/** Search checks against the seeded jobs. */
export const searchJobs = { steps: searches, seed };

/** Standalone search and apply checks. */
export const searchAndApply = {
  steps: [...searches, ...applications],
  seed,
};
