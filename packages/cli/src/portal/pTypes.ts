import { llm } from "../../../backend/src/ai/llm.ts";
import type {
  ExtractionBenefitHighlights,
  ExtractionCompany,
  ExtractionJob,
  ExtractionLocation,
  ExtractionRemoteEligibility,
  ExtractionSalaryRange,
} from "../../../backend/src/models/extractionModels.ts";
import type {
  Company,
  Job,
  Metadata,
} from "../../../backend/src/models/models.ts";
import type { Context } from "../../../backend/src/types/types.ts";

export type {
  ExtractionBenefitHighlights as BenefitHighlights,
  ExtractionCompany as Company,
  Context,
  ExtractionJob as Job,
  ExtractionLocation as Location,
  ExtractionRemoteEligibility as RemoteEligibility,
  ExtractionSalaryRange as SalaryRange,
};

export type LLMAction = keyof typeof llm;
export const llmActionTypes = Object.getOwnPropertyNames(
  Object.getPrototypeOf(llm),
).slice(1) as LLMAction[];

export interface SeedData {
  companies?: Company[];
  jobs?: Job[];
  metadata?: Metadata[];
}
