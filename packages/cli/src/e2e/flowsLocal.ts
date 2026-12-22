import { atsTypes } from "../portal/pConsts.ts";
import type { FlowDefinition, Step } from "./e2eTypes.ts";
import {
  harborCompanyId,
  searchAndApply,
  searchJobs,
} from "./searchAndApply.ts";
import { ats, formStep, req, res } from "./step.ts";
import { ignoreJob } from "./ignoreJob.ts";
import { emptyMetadata, populatedMetadata } from "./metadata.ts";
import { removeCompany } from "./removeCompany.ts";
import { syncCompanyJobs } from "./syncCompanyJobs.ts";

const unknown = "unknown_id";
const UNDEFINED_ID =
  "id field is invalid: Invalid input: expected string, received undefined";

function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function counts(value: unknown) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every(count)
  );
}

/** Preserve the offending response in diagnostics when a metadata field is malformed. */
function metadataShape(value: unknown) {
  if (!value || typeof value !== "object") return { invalid: value };
  const {
    companyNames,
    companyCount,
    jobCount,
    recentJobCount,
    timestamp,
    presenceCounts,
    jobFamilyCounts,
  } = value as Record<string, unknown>;
  if (
    Array.isArray(companyNames) &&
    companyNames.every(
      (pair) =>
        Array.isArray(pair) &&
        pair.length === 2 &&
        pair.every((part) => typeof part === "string"),
    ) &&
    [companyCount, jobCount, recentJobCount, timestamp].every(count) &&
    counts(presenceCounts) &&
    counts(jobFamilyCounts)
  ) {
    return true;
  }
  return value;
}

const pings: Step[] = [
  formStep("Ping", req.get(""), res.partial(200, { status: "success" })),
  formStep("404", req.get("unknown"), res.exact(404, "Not Found")),
  formStep("Empty query", req.get("jobs"), res.exact(200, [])),
  formStep(
    "Metadata",
    req.get("metadata"),
    res.projected(200, true, metadataShape),
  ),
  formStep("Beacon", req.post("beacon"), res(204)),
];

const companyIds = [harborCompanyId];
const unauthorized = res.err("Unauthorized", 401);

const refreshJobsWithoutAuth = formStep(
  "Missing admin credentials",
  req.post("refresh/jobs", { asAdmin: false, body: { unknown } }),
  unauthorized,
);
const missingAuth = { asAdmin: false, body: {} };
const adminAuthorization = [
  refreshJobsWithoutAuth,
  formStep(
    "Missing admin credentials",
    req.post("refresh/companies", { asAdmin: false }),
    unauthorized,
  ),
  formStep(
    "Missing admin credentials",
    req.put("companies", missingAuth),
    unauthorized,
  ),
  formStep(
    "Missing admin credentials",
    req.del("company", missingAuth),
    unauthorized,
  ),
  formStep(
    "Missing admin credentials",
    req.post("company/jobs/sync", missingAuth),
    unauthorized,
  ),
  formStep(
    "Missing admin credentials",
    req.del("company/job", missingAuth),
    unauthorized,
  ),
  formStep(
    "Invalid admin credentials",
    req.post("company/jobs/sync", { asAdmin: "invalid", body: {} }),
    unauthorized,
  ),
  formStep(
    "Authenticated sync validates company key",
    req.post("company/jobs/sync", { body: {} }),
    res.err(UNDEFINED_ID),
  ),
];

const refreshValidationErrors = [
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
  formStep("Missing Query Error", req.get("job/apply"), res.err(UNDEFINED_ID)),
  formStep(
    "Not Found Error",
    req.get("job/apply", {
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
  ...adminAuthorization,
  ...refreshValidationErrors,
  ...companyErrors,
  ...jobErrors,
];

const searchData = searchJobs.seed.data;
const syncData = syncCompanyJobs.seed.data;

/** Checks that require no external ATS or LLM requests. */
export const flowsLocal = {
  pings,
  adminAuthorization,
  refreshJobsErrors: [refreshJobsWithoutAuth, ...refreshValidationErrors],
  companyErrors,
  jobErrors,
  validations,
  searchJobs,
  searchAndApply,
  syncCompanyJobs,
  ignoreJob,
  emptyMetadata,
  populatedMetadata,
  removeCompany,
  smokeLocal: {
    steps: [
      ...pings,
      ...validations,
      ...searchAndApply.steps,
      ...syncCompanyJobs.steps,
      ...ignoreJob.steps,
    ],
    seed: {
      name: "search + syncCompanyJobs + ignoreJob",
      data: {
        removeIgnoreJobs: ignoreJob.seed.data.removeIgnoreJobs,
        companies: [
          ...searchData.companies,
          ...syncData.companies,
          ...ignoreJob.seed.data.companies,
        ],
        jobs: [
          ...searchData.jobs,
          ...syncData.jobs,
          ...ignoreJob.seed.data.jobs,
        ],
      },
    },
  },
} satisfies Record<string, FlowDefinition>;
