import { MS_PER_DAY } from "../portal/pConsts.ts";
import type { SeedData } from "../portal/pTypes.ts";

function createSearchDataset(now: number): SeedData {
  return {
    companies: [
      {
        id: "seed-northstar",
        ats: "greenhouse",
        name: "Northstar Labs",
      },
      {
        id: "seed-harbor",
        ats: "lever",
        name: "Harbor Works",
      },
    ],
    jobs: [
      {
        id: "seed-platform-engineer",
        companyId: "seed-northstar",
        title: "Platform Engineer",
        description: "Build tools for application developers.",
        postTS: now - MS_PER_DAY,
        applyUrl: "https://example.com/jobs/platform-engineer",
        presence: "remote",
      },
      {
        id: "seed-data-engineer",
        companyId: "seed-harbor",
        title: "Data Engineer",
        description: "Build and maintain data pipelines.",
        postTS: now - 2 * MS_PER_DAY,
        applyUrl: "https://example.com/jobs/data-engineer",
        presence: "remote",
      },
      {
        id: "seed-field-engineer",
        companyId: "seed-harbor",
        title: "Field Engineer",
        description: "Install and maintain equipment on site.",
        postTS: now - 3 * MS_PER_DAY,
        applyUrl: "https://example.com/jobs/field-engineer",
        presence: "onsite",
      },
    ],
  };
}

/** The friendly names accepted by the seed command and their data generators. */
export const datasets = new Map([["search", createSearchDataset]]);
