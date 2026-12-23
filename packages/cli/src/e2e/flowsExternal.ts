import { atsTypes } from "../portal/pConsts.ts";
import { jobs } from "./externalJobs.ts";
import type { FlowDefinition, Step } from "./e2eTypes.ts";
import { interpretAndSearch } from "./interpretAndSearch.ts";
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
    { confirm: "Log has Companies not found: unknown_id." },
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
    { confirm: "Log has exception unknown_id/2/3: Not Found." },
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
  formStep(
    "Check board is empty",
    req.get("jobs", { query: { companyId: companyId ?? "" } }),
    res.exact(200, []),
  ),
  ...oneAddEachAts,
  // Re-add the same companies to test idempotency
  ...oneAddEachAts,
  ...allAddAts,

  formStep(
    "Refresh All Companies",
    req.post("refresh/companies"),
    res.accepted,
    { confirm: "Log has RefreshCompanyInfo completion for all companies." },
  ),
];

/** Flows that can trigger live ATS or LLM requests. */
export const flowsExternal = {
  interpretAndSearch,
  unknowns: { steps: unknowns, requiredCompanies: [ats] },
  companies: { steps: companies, requiredCompanies: atsTypes },
  jobs: { steps: jobs, requiredCompanies: [ats] },
  smokeExternal: {
    steps: [...interpretAndSearch.steps, ...unknowns, ...companies, ...jobs],
    requiredCompanies: atsTypes,
  },
} satisfies Record<string, FlowDefinition>;
