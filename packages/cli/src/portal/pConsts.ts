export const atsTypes = ["ashby", "greenhouse", "lever"] as const;
export type ATS = (typeof atsTypes)[number];
export { MS_PER_DAY } from "../../../backend/src/utils/constants.ts";
