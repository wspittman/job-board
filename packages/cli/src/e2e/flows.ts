import type { Flow, FlowDefinition, Step } from "./e2eTypes.ts";
import { flowsExternal } from "./flowsExternal.ts";
import { flowsLocal } from "./flowsLocal.ts";
import { formStep, req, res } from "./step.ts";

const manualAts = "ashby";
const manualCompanyId = "asdf";
const manual: Step[] = [
  /*formStep(
    `Add ${manualAts} company ${manualCompanyId}`,
    req.put("company", {
      asAdmin: false,
      body: { ats: manualAts, id: manualCompanyId },
    }),
    res.ok(),
  ),*/
  formStep(
    `Specific Company ${manualCompanyId}`,
    req.post("refresh/jobs", {
      body: { ats: manualAts, companyIds: [manualCompanyId] },
    }),
    res.accepted,
  ),
  /*formStep(
    `Delete ${manualAts} company ${manualCompanyId}`,
    req.del("company", { body: { ats: manualAts, id: manualCompanyId } }),
    res.ok(),
  ),*/
];

/*
To be added to a flow:
/refresh/jobs for specific ATS
/refresh/jobs
(async -> trigger job info queue -> job metadata executor)

/job/apply (greenhouse, lever)

/jobs (specific company)

/job delete job (specific job)
*/

/*
TBD: reading metadata specifically to diffing expected changes?
  Stop option: meta baseline, meta comparison?
*/

/** Named flows available to the e2e command. */
export const flows: Record<string, FlowDefinition> = {
  ...flowsLocal,
  ...flowsExternal,
  manual,
};

export const FLOW_NAMES = Object.keys(flows).join("|");

/** Resolve a registered flow without mutating its shared definition. */
export function getFlow(name: string): Flow | undefined {
  const def = flows[name];
  if (!def) return undefined;
  return Array.isArray(def) ? { name, steps: def } : { name, ...def };
}
