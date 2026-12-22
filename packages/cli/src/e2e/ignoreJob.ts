import { applyStep, job, search } from "./companyJobs.ts";
import { ats, formStep, req, res } from "./step.ts";

const company = { ats, id: "seed-ignore", name: "Ignore" };
const control = { ats, id: "seed-ignore-control", name: "Ignore Control" };
const now = Date.now();
const target = job(company.id, "ignore-target", now - 1000);
const sibling = job(company.id, "ignore-sibling", now - 2000);
const other = job(control.id, "ignore-control", now - 3000);

const controlSearch = search(control.id, [other]);
const deletion = [
  formStep(
    "Ignore " + target.id,
    req.del("company/job", {
      body: { ats, companyId: company.id, jobId: target.id },
    }),
    res.ok(),
  ),
  search(company.id, [sibling]),
  formStep(
    "Apply to ignored job",
    req.get("job/apply", {
      query: { id: target.id, companyId: company.id },
    }),
    res.err("Job not found", 404),
  ),
  controlSearch,
];

/** Verify manual exclusion and repeated deletion of a single job. */
export const ignoreJob = {
  seed: {
    name: "ignoreJob",
    data: {
      companies: [company, control],
      jobs: [target, sibling, other],
      removeIgnoreJobs: [{ company, jobId: target.id }],
    },
  },
  steps: [
    search(company.id, [target, sibling]),
    controlSearch,
    applyStep(target),
    ...deletion,
    ...deletion,
  ],
};
