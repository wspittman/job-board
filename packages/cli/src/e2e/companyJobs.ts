import assert from "node:assert/strict";
import { formStep, req, res } from "./step.ts";

/** Build a disposable job with a predictable redirect. */
export function job(companyId: string, id: string, postTS: number) {
  return {
    companyId,
    id,
    postTS,
    title: "Engineer",
    description: "Build tools.",
    applyUrl: "https://example.com/jobs/" + id,
  };
}

/** Select the job identifiers used in search results and apply links. */
export function jobKey({ id, companyId }: { id: string; companyId: string }) {
  return { id, companyId };
}

/** Require the exact ordered job keys for a company. */
export function search(companyId: string, jobs: ReturnType<typeof job>[]) {
  return formStep(
    "Search " + companyId,
    req.get("jobs", { query: { companyId } }),
    res.projected(200, jobs.map(jobKey), (value) =>
      Array.isArray(value)
        ? value.map((item: unknown) => {
            if (
              !item ||
              typeof item !== "object" ||
              !("id" in item) ||
              !("companyId" in item)
            ) {
              return item;
            }
            return { id: item.id, companyId: item.companyId };
          })
        : value,
    ),
  );
}

function redirectTarget(url: URL) {
  url.searchParams.sort();
  return {
    origin: url.origin,
    pathname: url.pathname,
    query: [...url.searchParams],
  };
}

/** Verify the tracked redirect without visiting the external destination. */
export function applyStep(job: {
  id: string;
  companyId: string;
  title: string;
  applyUrl: string;
}) {
  const destination = new URL(job.applyUrl);
  destination.searchParams.set("utm_source", "betterjobboard.net");
  destination.searchParams.set("utm_medium", "apply");
  return formStep(
    "Apply to " + job.title,
    req.get("job/apply", { query: jobKey(job) }),
    res.projected(302, redirectTarget(destination), (_, location) => {
      if (!location || !URL.canParse(location)) return location;
      return redirectTarget(new URL(location));
    }),
  );
}

/** Validate a public job's identifiers and encoded relative apply link. */
export function checkJob(job: unknown) {
  assert.ok(job && typeof job === "object");
  const { id, companyId, applyUrl } = job as Record<string, unknown>;
  assert.ok(typeof id === "string" && id.trim());
  assert.ok(typeof companyId === "string" && companyId.trim());
  assert.equal(
    applyUrl,
    `/job/apply?id=${encodeURIComponent(id)}&companyId=${encodeURIComponent(companyId)}`,
  );
  return { id, companyId };
}
