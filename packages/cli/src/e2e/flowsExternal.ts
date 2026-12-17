import { atsTypes } from "../portal/pConsts.ts";
import type { FlowDefinition, Step } from "./e2eTypes.ts";
import {
  allAddAts,
  allDelAts,
  ats,
  companyId,
  formStep,
  oneAddEachAts,
  req,
  res,
} from "./step.ts";

const unknown = "unknown_id";
const unknowns: Step[] = [
  formStep(
    "Unknown Company",
    req.post("refresh/jobs", { body: { ats, companyIds: [unknown] } }),
    res.accepted,
    "Verify internal Not Found exception",
  ),
  formStep(
    "Unknown Company",
    req.put("company", { asAdmin: false, body: { ats, id: unknown } }),
    res.err(`greenhouse / ${unknown}: Not Found`, 404),
  ),
  formStep(
    "Unknown Companies",
    req.put("companies", {
      body: {
        ats: "greenhouse",
        ids: [unknown, unknown + "2", unknown + "3"],
      },
    }),
    res.ok(),
    "Verify internal Not Found exceptions",
  ),
  formStep(
    "Unknown Company",
    req.del("company", { body: { ats, id: unknown } }),
    res.ok(),
  ),
  formStep(
    "Unknown Company",
    req.del("company/job", {
      body: { ats, companyId: unknown, jobId: unknown },
    }),
    res.ok(),
  ),
  formStep(
    "Unknown Job",
    req.del("company/job", { body: { ats, companyId, jobId: unknown } }),
    res.ok(),
  ),
];

const companies: Step[] = [
  ...allDelAts,
  ...oneAddEachAts,
  // Re-add the same companies to test idempotency
  ...oneAddEachAts,
  ...allAddAts,

  formStep(
    "Refresh All Companies",
    req.post("refresh/companies"),
    res.accepted,
    "Verify Company Refreshes",
  ),
];

const jobsBaseBody = { ats, companyIds: [companyId] };
const jobsLongAgo = new Date(2026, 0, 1).getTime();
const jobs: Step[] = [
  formStep(
    "Specific Company",
    req.post("refresh/jobs", { body: jobsBaseBody }),
    res.accepted,
    `Verify jobs refreshed for ${ats}/${companyId}`,
  ),
  formStep(
    "Specific Company",
    req.post("refresh/jobs", { body: jobsBaseBody }),
    res.accepted,
    `Verify jobs refreshed for ${ats}/${companyId} again (no new jobs)`,
  ),
  formStep(
    "Specific Company",
    req.post("refresh/jobs", {
      body: { ...jobsBaseBody, replaceJobsOlderThan: jobsLongAgo },
    }),
    res.accepted,
    `Verify jobs refreshed for ${ats}/${companyId} (no new jobs)`,
  ),
  formStep(
    "Specific Company",
    req.post("refresh/jobs", {
      body: { ...jobsBaseBody, replaceJobsOlderThan: "now" },
    }),
    res.accepted,
    `Verify jobs refreshed for ${ats}/${companyId}`,
  ),
  formStep(
    "Full ATS",
    req.post("refresh/jobs", { body: { ats } }),
    res.accepted,
    `Verify jobs refreshed for ${ats}`,
  ),
  formStep(
    "Full Site",
    req.post("refresh/jobs"),
    res.accepted,
    `Verify jobs refreshed for full site`,
  ),
];

/** Flows that can trigger live ATS or LLM requests. */
export const flowsExternal = {
  unknowns: { steps: unknowns, requiredCompanies: [ats] },
  companies: { steps: companies, requiredCompanies: atsTypes },
  jobs: { steps: jobs, requiredCompanies: [ats] },
  smokeExternal: {
    steps: [...unknowns, ...companies, ...jobs],
    requiredCompanies: atsTypes,
  },
} satisfies Record<string, FlowDefinition>;
