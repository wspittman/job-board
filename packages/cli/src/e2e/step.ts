import { config } from "../config.ts";
import { atsTypes, type ATS } from "../portal/pConsts.ts";
import type { HttpMethod } from "../types.ts";
import type { Project, Req, ReqOpts, Res, Step } from "./e2eTypes.ts";

const { E2E_COMPANIES } = config;
const getIds = (ats: ATS) => E2E_COMPANIES[ats] ?? [];
const firstId = (ats: ATS) => getIds(ats)[0];

export const ats = "greenhouse" as const;
export const companyIds = getIds(ats);
export const companyId = firstId(ats);

// #region Request

export const req = (
  method: HttpMethod,
  path: string,
  opts: ReqOpts,
  asAdmin: boolean,
): Req => ({ method, path, asAdmin, ...opts });

req.get = (path: string, opts: ReqOpts = {}): Req =>
  req("GET", path, opts, false);
req.post = (path: string, opts: ReqOpts = {}): Req =>
  req("POST", path, opts, true);
req.put = (path: string, opts: ReqOpts = {}): Req =>
  req("PUT", path, opts, true);
req.del = (path: string, opts: ReqOpts = {}): Req =>
  req("DELETE", path, opts, true);

// #endregion

// #region Response

/** Check only the response status. */
export const res = (status: number): Res => ({ status, mode: "status" });
res.ok = (): Res => res(200);
/** Allow additional fields in the response body. */
res.partial = (status: number, value: object): Res => ({
  status,
  mode: "partial",
  value,
});
/** Compare the complete body, including explicit JSON null. */
res.exact = (status: number, value: unknown): Res => ({
  status,
  mode: "exact",
  value,
});
/** Compare the projected body or redirect destination exactly. */
res.projected = (status: number, value: unknown, project: Project): Res => ({
  status,
  mode: "projected",
  value,
  project,
});
res.err = (message: string, status = 400): Res =>
  res.partial(status, { status: "error", statusCode: status, message });
res.accepted = res.exact(202, "Accepted");

// #endregion

// #region Step

export const formStep = (
  name: string,
  req: Req,
  res: Res,
  opts?: Partial<Step>,
): Step => ({ name, req, res, ...opts });

export const oneAddEachAts = atsTypes.map((ats) =>
  formStep(
    `Add ${ats} company`,
    req.put("company", { asAdmin: false, body: { ats, id: firstId(ats) } }),
    res.ok(),
  ),
);

export const allAddAts = atsTypes.map((ats) =>
  formStep(
    `Add all ${ats} companies`,
    req.put("companies", {
      body: { ats, ids: getIds(ats) },
    }),
    res.ok(),
    {
      confirm: `Log has RefreshCompanyInfo completion for all ${ats} companies.`,
    },
  ),
);

export const allDelAts = atsTypes.flatMap((ats) =>
  getIds(ats).map((id) =>
    formStep(
      `Delete ${ats} company ${id}`,
      req.del("company", { body: { ats, id } }),
      res.ok(),
    ),
  ),
);
const lastDelStep = allDelAts.at(-1);
if (lastDelStep) {
  lastDelStep.confirm = "Verify companies deleted";
}

// #endregion
