import { datasets } from "../db/datasets.ts";
import { atsTypes } from "../portal/pConsts.ts";
import type { FlowDefinition, Step } from "./e2eTypes.ts";
import { ats, formStep, req, res } from "./step.ts";

const unknown = "unknown_id";
const UNDEFINED_ID =
  "id field is invalid: Invalid input: expected string, received undefined";

const harbor = { companyId: "seed-harbor" };

const generateSearch = datasets.get("search");
if (!generateSearch) {
  throw new Error('Cannot resolve dataset "search".');
}

/** Shared by the static search expectations and the database seed. */
const searchData = generateSearch(Date.now());
const seed = { name: "search", data: searchData };
const { companies, jobs: searchJobs } = searchData;
if (
  !searchJobs ||
  !companies?.some((company) => company.id === harbor.companyId)
) {
  throw new Error("Missing seed-harbor company or jobs in the search dataset.");
}
const harborJobs = searchJobs
  .filter((job) => job.companyId === harbor.companyId)
  .sort((a, b) => b.postTS - a.postTS);
const remoteJob = harborJobs.find((job) => job.presence === "remote");
if (!remoteJob) {
  throw new Error("The search dataset needs a remote Harbor Works job.");
}
const applyQuery = { id: remoteJob.id, ...harbor };
const destination = new URL(remoteJob.applyUrl);

function expectedJob({
  id,
  companyId,
  title,
  presence,
}: (typeof harborJobs)[number]) {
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

const searchAndApply: Step[] = [
  formStep(
    "Server responds",
    req.get(""),
    res.partial(200, { status: "success" }),
  ),
  formStep("Search without criteria", req.get("jobs"), searchResults([])),
  formStep(
    "Search Harbor Works",
    req.get("jobs", { query: harbor }),
    searchResults(harborJobs.map(expectedJob)),
  ),
  formStep(
    "Narrow search to remote jobs",
    req.get("jobs", { query: { ...harbor, isRemote: "true" } }),
    searchResults(
      [
        {
          ...expectedJob(remoteJob),
          applyUrl: `/job/apply?${new URLSearchParams(applyQuery)}`,
        },
      ],
      true,
    ),
  ),
  formStep(
    "Apply to the matching job",
    req.get("job/apply", { query: applyQuery, stopRedirect: true }),
    res.projected(
      302,
      {
        origin: destination.origin,
        pathname: destination.pathname,
        source: "betterjobboard.net",
        medium: "apply",
      },
      (_, location) => {
        if (!location || !URL.canParse(location)) {
          return location;
        }
        const { origin, pathname, searchParams } = new URL(location);
        return {
          origin,
          pathname,
          source: searchParams.get("utm_source"),
          medium: searchParams.get("utm_medium"),
        };
      },
    ),
  ),
  formStep(
    "Apply to a missing job",
    req.get("job/apply", {
      query: { id: "seed-smoke-missing-job", ...harbor },
      stopRedirect: true,
    }),
    res.err("Job not found", 404),
  ),
];

const pings: Step[] = [
  formStep("Ping", req.get(""), res.partial(200, { status: "success" })),
  formStep("404", req.get("unknown"), res.exact(404, "Not Found")),
  formStep("Empty query", req.get("jobs"), res.exact(200, [])),
  formStep("Metadata", req.get("metadata"), res.partial(200, {})),
  formStep("Beacon", req.post("beacon"), res(204)),
];

const companyIds = [harbor.companyId];
const refreshJobsErrors: Step[] = [
  formStep(
    "Auth Missing",
    req.post("refresh/jobs", { asAdmin: false }),
    res.err("Unauthorized", 401),
  ),
  formStep(
    "Unknown Argument",
    req.post("refresh/jobs", { body: { ats, companyIds, unknown } }),
    res.err('Unrecognized key: "unknown"'),
  ),
  formStep(
    "Missing ATS",
    req.post("refresh/jobs", { body: { companyIds } }),
    res.err("ats field is required when using companyIds"),
  ),
  formStep(
    "Unknown ATS",
    req.post("refresh/jobs", { body: { ats: unknown, companyIds } }),
    res.err(
      `ats field is invalid: Invalid option: expected one of ${atsTypes.map((type) => `"${type}"`).join("|")}`,
    ),
  ),
];

const companyErrors: Step[] = [
  formStep(
    "Empty Body Error",
    req.put("company", { asAdmin: false, body: {} }),
    res.err(UNDEFINED_ID),
  ),
  formStep(
    "Empty Body Error",
    req.put("companies", { body: {} }),
    res.err(
      "ids field is invalid: Invalid input: expected array, received undefined",
    ),
  ),
  formStep(
    "Empty IDs Error",
    req.put("companies", { body: { ats: "greenhouse", ids: [] } }),
    res.err(
      "ids field is invalid: Too small: expected array to have >=1 items",
    ),
  ),
  formStep(
    "Empty Body Error",
    req.del("company", { body: {} }),
    res.err(UNDEFINED_ID),
  ),
];

const jobErrors: Step[] = [
  formStep(
    "Missing Query Error",
    req.get("job/apply", { stopRedirect: true }),
    res.err(UNDEFINED_ID),
  ),
  formStep(
    "Not Found Error",
    req.get("job/apply", {
      stopRedirect: true,
      query: {
        id: unknown,
        companyId: unknown,
      },
    }),
    res.err("Job not found", 404),
  ),
  formStep(
    "Empty Body Error",
    req.del("company/job", { body: {} }),
    res.err(
      "companyId field is invalid: Invalid input: expected string, received undefined",
    ),
  ),
];

const validations: Step[] = [
  ...refreshJobsErrors,
  ...companyErrors,
  ...jobErrors,
];

/** Checks that require no external ATS or LLM requests. */
export const flowsLocal = {
  pings,
  refreshJobsErrors,
  companyErrors,
  jobErrors,
  validations,
  searchAndApply: { steps: searchAndApply, seed },
  smokeLocal: { steps: [...pings, ...validations, ...searchAndApply], seed },
} satisfies Record<string, FlowDefinition>;
