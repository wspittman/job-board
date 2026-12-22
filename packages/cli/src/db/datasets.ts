import { MS_PER_DAY } from "../portal/pConsts.ts";
import type { SeedData } from "../portal/pTypes.ts";

const salary = {
  currency: "USD",
  cadence: "salary",
  minOTE: -1,
  maxOTE: -1,
} as const;

/** Build the named search records and the seed that writes those same records. */
export function createSearchFixtures(now: number) {
  const northstar = {
    id: "seed-northstar",
    ats: "greenhouse",
    name: "Northstar Labs",
  } as const;
  const harbor = {
    id: "seed-harbor",
    ats: "lever",
    name: "Harbor Works",
  } as const;
  const platform = {
    id: "seed-platform-engineer",
    companyId: northstar.id,
    title: "Bjbquartz Platform Engineer",
    salaryRange: { ...salary, min: 100000, max: 120000 },
    description: "Build tools for application developers.",
    postTS: now - MS_PER_DAY,
    applyUrl: "https://example.com/jobs/platform-engineer?ref=board",
    presence: "remote",
  } as const;
  const data = {
    id: "seed-data-engineer",
    companyId: harbor.id,
    title: "Bjbquartz Data Engineer",
    salaryRange: { ...salary, min: 140000, max: 160000 },
    description: "Build and maintain data pipelines.",
    postTS: now - 2 * MS_PER_DAY,
    applyUrl: "https://example.com/jobs/data-engineer",
    presence: "remote",
  } as const;
  const field = {
    id: "seed-field-engineer",
    companyId: harbor.id,
    title: "Field Engineer",
    description: "Install and maintain equipment on site.",
    postTS: now - 3 * MS_PER_DAY,
    applyUrl: "https://example.com/jobs/field-engineer",
    presence: "onsite",
  } as const;
  const seedData = {
    companies: [northstar, harbor],
    jobs: [platform, data, field],
  } satisfies SeedData;
  return { northstar, harbor, platform, data, field, seedData };
}

/** The friendly names accepted by the seed command and their data generators. */
export const datasets = new Map<string, (now: number) => SeedData>([
  ["search", (now) => createSearchFixtures(now).seedData],
]);
