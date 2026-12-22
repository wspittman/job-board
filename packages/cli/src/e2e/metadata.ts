import type { Flow } from "./e2eTypes.ts";
import { formStep, req, res } from "./step.ts";

/** Delete both global documents and check the public defaults on a fresh backend. */
export const emptyMetadata = {
  seed: { name: "emptyMetadata", data: { resetMetadata: true } },
  steps: [
    formStep(
      "Public metadata",
      req.get("metadata"),
      res.exact(200, {
        timestamp: 0,
        companyCount: 0,
        companyNames: [],
        jobCount: 0,
        recentJobCount: 0,
        presenceCounts: {},
        jobFamilyCounts: {},
      }),
    ),
  ],
} satisfies Flow;

/** Replace global metadata and compare every field except the Cosmos write time. */
export const populatedMetadata = {
  seed: {
    name: "populatedMetadata",
    data: {
      metadata: [
        {
          id: "company",
          companyCount: 2,
          companyQuickRef: [
            ["north", "North Labs", "https://example.com"],
            ["south", "South Works"],
          ],
        },
        {
          id: "job",
          jobCount: 5,
          recentJobCount: 3,
          presenceCounts: { remote: 4, onsite: 1 },
          jobFamilyCounts: { engineering: 2, design: 3 },
        },
      ],
    },
  },
  steps: [
    formStep(
      "Public metadata",
      req.get("metadata"),
      res.projected(
        200,
        {
          companyCount: 2,
          companyNames: [
            ["north", "North Labs"],
            ["south", "South Works"],
          ],
          jobCount: 5,
          recentJobCount: 3,
          presenceCounts: { remote: 4, onsite: 1 },
          jobFamilyCounts: { engineering: 2, design: 3 },
        },
        (value) => {
          if (!value || typeof value !== "object" || Array.isArray(value)) {
            return value;
          }
          const metadata: Record<string, unknown> = { ...value };
          delete metadata["timestamp"];
          return metadata;
        },
      ),
    ),
  ],
} satisfies Flow;
