import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { after, suite, test, type TestContext } from "node:test";
import { afterReset, mockFetch, setEnv } from "../setup.ts";

setEnv({
  ADMIN_TOKEN: "test-admin-token-1",
  E2E_COMPANIES: "greenhouse:tiny-board,other|ashby:ash-1|lever:lv-1",
});
const { e2e } = await import("../../src/e2e/commands.ts");
after(afterReset);

const run = () => e2e.run!(["jobs"]);
const company = { ats: "greenhouse", id: "tiny-board" };
const key = { companyId: company.id, id: "123" };
const job = { ...key, applyUrl: "/job/apply?id=123&companyId=tiny-board" };
const redirect =
  "https://boards.greenhouse.io/tiny-board/jobs/123?utm_medium=apply&utm_source=betterjobboard.net";

function setup(t: TestContext, answers = Array<string>(7).fill("y")) {
  t.mock.getter(process, "stdin", () => {
    const input = new PassThrough();
    const answer = answers.shift();
    input.end(answer === undefined ? undefined : answer + "\n");
    return input as unknown as typeof process.stdin;
  });
  const missing = () =>
    Response.json(
      { status: "error", statusCode: 404, message: "Job not found" },
      { status: 404 },
    );
  const accepted = () => new Response("Accepted", { status: 202 });
  const responses = [
    accepted(),
    Response.json([job]),
    Response.redirect(redirect),
    ...Array.from({ length: 5 }, accepted),
    new Response(),
    Response.json([]),
    missing(),
    accepted(),
    Response.json([]),
    missing(),
  ];
  const fetch = mockFetch(async () => responses.shift()!);
  return { fetch, responses };
}

suite("external jobs", () => {
  test("smokeExternal stops before board setup when interpretation fails", async () => {
    const fetch = mockFetch(
      async () => new Response("Unavailable", { status: 503 }),
    );
    await assert.rejects(
      e2e.run!(["smokeExternal"]),
      /Wrong Status.*POST interpret/,
    );
    assert.equal(fetch.callCount(), 1);
  });

  for (const [scenario, confirmations, remaining, error] of [
    ["completes all four flows", 14, 0, undefined],
    [
      "stops before ignoring the job on unconfirmed site refresh",
      12,
      6,
      /Incomplete.*all companies/,
    ],
    ["stops on unconfirmed final listing", 13, 2, /Incomplete.*Greenhouse/],
  ] as const) {
    test(`smokeExternal ${scenario}`, async (t) => {
      const answers = Array<string>(confirmations).fill("y");
      if (error) answers.push("n");
      const { fetch, responses } = setup(t, answers);
      const accepted = () => new Response("Accepted", { status: 202 });
      const ok = () => new Response();
      responses.unshift(
        Response.json({ city: "Boston" }),
        Response.json([]),
        accepted(),
        Response.json(
          {
            status: "error",
            statusCode: 404,
            message: "greenhouse / unknown_id: Not Found",
          },
          { status: 404 },
        ),
        ...Array.from({ length: 4 }, ok),
        // Delete four companies and verify the board is empty before adding any.
        ...Array.from({ length: 4 }, ok),
        Response.json([]),
        ...Array.from({ length: 9 }, ok),
        accepted(),
      );
      const result = e2e.run!(["smokeExternal"]);
      if (error) {
        await assert.rejects(result, error);
      } else {
        await result;
      }
      assert.equal(responses.length, remaining);
      assert.deepEqual(answers, []);
      if (error) return;
      const resets = fetch.calls.filter(
        ({ arguments: [url, opts] }) =>
          String(url).endsWith("/company") &&
          opts?.method === "DELETE" &&
          JSON.parse(String(opts.body)).id === company.id,
      );
      assert.equal(resets.length, 1);
      assert.equal(
        fetch.calls[12]!.arguments[0]?.toString().split("/api/")[1],
        "jobs?companyId=tiny-board",
      );
    });
  }

  test("companies stops before adding companies if the target still has jobs", async (t) => {
    const { fetch, responses } = setup(t, ["y"]);
    responses.unshift(
      ...Array.from({ length: 4 }, () => new Response()),
      Response.json([job]),
    );
    await assert.rejects(e2e.run!(["companies"]), /Wrong Response.*GET jobs/);
    assert.equal(fetch.callCount(), 5);
  });

  test("jobs selects a fresh job each run", async (t) => {
    const answers = Array<string>(14).fill("y");
    const { fetch, responses } = setup(t, answers);
    responses.push(...responses.map((response) => response.clone()));
    const other = {
      ...job,
      id: "456",
      applyUrl: job.applyUrl.replace("123", "456"),
    };
    responses[1] = Response.json([job, other]);
    responses[15] = Response.json([other]);
    await run();
    await run();
    assert.deepEqual(answers, []);
    const refresh = { ats: company.ats, companyIds: [company.id] };
    function expected(id: string) {
      const point = { companyId: company.id, jobId: id };
      const key = { companyId: company.id, id };
      return [
        ["POST refresh/jobs", refresh, true],
        ["GET jobs", { companyId: company.id }, false],
        ["GET job/apply", key, false],
        ["POST refresh/jobs", refresh, true],
        [
          "POST refresh/jobs",
          { ...refresh, replaceJobsOlderThan: new Date(2026, 0, 1).getTime() },
          true,
        ],
        [
          "POST refresh/jobs",
          { ...refresh, replaceJobsOlderThan: "now" },
          true,
        ],
        ["POST refresh/jobs", { ats: company.ats }, true],
        ["POST refresh/jobs", {}, true],
        ["DELETE company/job", { ats: company.ats, ...point }, true],
        ["GET jobs", point, false],
        ["GET job/apply", key, false],
        [
          "POST refresh/jobs",
          { ...refresh, replaceJobsOlderThan: Date.UTC(2024, 0, 1) },
          true,
        ],
        ["GET jobs", point, false],
        ["GET job/apply", key, false],
      ];
    }
    assert.deepEqual(
      fetch.calls.map(({ arguments: [input, opts] }) => {
        const url = new URL(String(input));
        assert.equal(opts?.redirect, "manual");
        return [
          opts?.method + " " + url.pathname.replace("/api/", ""),
          opts?.body
            ? JSON.parse(String(opts.body))
            : Object.fromEntries(url.searchParams),
          new Headers(opts?.headers).has("authorization"),
        ];
      }),
      [...expected("123"), ...expected("456")],
    );
  });

  for (const [reason, index, response, error] of [
    ["missing live job", 1, Response.json([]), /prerequisite/i],
    [
      "failed listing",
      1,
      new Response("Unavailable", { status: 503 }),
      /Step \[2\/14\] Wrong Status/,
    ],
    [
      "untracked URL",
      2,
      Response.redirect("https://example.com/"),
      /Step \[3\/14\] Wrong Response/,
    ],
    [
      "local URL",
      2,
      Response.redirect(redirect.replace("boards.greenhouse.io", "localhost")),
      /Step \[3\/14\] Wrong Response/,
    ],
    [
      "relative URL",
      2,
      new Response(undefined, {
        status: 302,
        headers: { Location: "/invalid" },
      }),
      /Step \[3\/14\] Wrong Response/,
    ],
    [
      "unexpected final apply",
      13,
      Response.redirect(redirect),
      /Step \[14\/14\] Wrong Status/,
    ],
    [
      "reappearing job",
      12,
      Response.json([job]),
      /Step \[13\/14\] Wrong Response/,
    ],
  ] as const) {
    test("rejects " + reason, async (t) => {
      const { responses, fetch } = setup(t);
      responses[index] = response;
      await assert.rejects(run(), error);
      assert.equal(fetch.callCount(), index + 1);
    });
  }

  for (const [answers, count] of [
    [[], 1],
    [["y", "n"], 4],
    [["y", "y", ""], 5],
  ] as const) {
    test("missing evidence after request " + count, async (t) => {
      const { fetch } = setup(t, [...answers]);
      await assert.rejects(run(), /incomplete/i);
      assert.equal(fetch.callCount(), count);
    });
  }
});
