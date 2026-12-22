import { MS_PER_DAY } from "../portal/pConsts.ts";
import { job } from "./companyJobs.ts";
import type { Step } from "./e2eTypes.ts";
import { ats, formStep, req, res } from "./step.ts";

const syncKey = { ats, id: "seed-sync" };
const target = {
  ...syncKey,
  name: "Sync",
  stage: "public",
  size: "51-200",
} as const;
const control = {
  ats,
  id: "seed-sync-control",
  name: "Sync Control",
  stage: "seed",
  size: "1-10",
} as const;
const now = Date.now();

function syncJob(
  id: string,
  company: typeof target | typeof control,
  daysAgo: number,
) {
  return {
    ...job(company.id, id, now - daysAgo * MS_PER_DAY),
    companyStage: company.stage,
    companySize: company.size,
  };
}
const staleStage = {
  ...syncJob("sync-stage", target, 1),
  companyStage: control.stage,
};
const staleSize = {
  ...syncJob("sync-size", target, 2),
  companySize: control.size,
};
const current = syncJob("sync-current", target, 3);
const controlJob = syncJob("sync-control", control, 1);
const syncData = {
  companies: [target, control],
  jobs: [staleStage, staleSize, current, controlJob],
};

function stageSearch(companyId: string, companyStage: string, ids: string[]) {
  return formStep(
    `Search ${companyId} at stage ${companyStage}`,
    req.get("jobs", { query: { companyId, companyStage } }),
    res.projected(
      200,
      ids.map((id) => ({ companyId, companyStage, id })),
      (value) =>
        Array.isArray(value)
          ? value.map((job: unknown) => {
              if (!job || typeof job !== "object") return job;
              const { companyId, companyStage, id } = job as Record<
                string,
                unknown
              >;
              return { companyId, companyStage, id };
            })
          : value,
    ),
  );
}

const controlSearch = stageSearch(control.id, control.stage, [controlJob.id]);
const initialState: Step[] = [
  stageSearch(target.id, control.stage, [staleStage.id]),
  stageSearch(target.id, target.stage, [staleSize.id, current.id]),
  controlSearch,
];

const syncedState: Step[] = [
  stageSearch(target.id, control.stage, []),
  stageSearch(target.id, target.stage, [
    staleStage.id,
    staleSize.id,
    current.id,
  ]),
  controlSearch,
];

function syncJobs(updatedJobs: number) {
  return formStep(
    "Sync company jobs",
    req.post("company/jobs/sync", { body: syncKey }),
    res.exact(200, { updatedJobs, totalJobs: 3 }),
  );
}

const syncSteps = [
  ...initialState,
  syncJobs(2),
  ...syncedState,
  syncJobs(0),
  ...syncedState,
];

/** Check that synchronization updates stale jobs and is idempotent. */
export const syncCompanyJobs = {
  steps: syncSteps,
  seed: { name: "syncCompanyJobs", data: syncData },
};
