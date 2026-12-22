import { applyStep, job, search } from "./companyJobs.ts";
import { ats, formStep, req, res } from "./step.ts";

const company = { ats, id: "seed-remove", name: "Remove" };
const control = { ats, id: "seed-remove-control", name: "Remove Control" };
const now = Date.now();
const targets = [
  job(company.id, "remove-first", now - 1000),
  job(company.id, "remove-second", now - 2000),
];
const other = job(control.id, "remove-control", now - 3000);
const etags = [
  { company, id: "listing", value: "target-list" },
  { company, id: "details", value: "target-details" },
  { company: control, id: "listing", value: "control-list" },
];

const controlSearch = search(control.id, [other]);
const deletion = [
  formStep(
    "Remove " + company.id,
    req.del("company", { body: { ats, id: company.id } }),
    res.ok(),
  ),
  search(company.id, []),
  ...targets.map(({ id, companyId }) =>
    formStep(
      "Apply to removed " + id,
      req.get("job/apply", { query: { id, companyId } }),
      res.err("Job not found", 404),
    ),
  ),
  controlSearch,
];

/** Run last in the verifier because deletion schedules a metadata rebuild. */
export const removeCompany = {
  seed: {
    name: "removeCompany",
    data: { companies: [company, control], jobs: [...targets, other], etags },
  },
  steps: [
    search(company.id, targets),
    controlSearch,
    ...targets.map(applyStep),
    ...deletion,
    ...deletion,
  ],
};
