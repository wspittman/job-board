import { Container } from "dry-utils-cosmosdb";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { after, suite, test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { afterReset, mockFetch, setEnv } from "../setup.ts";

setEnv({
  ADMIN_TOKEN: "test-admin-token-1",
  DATABASE_MOCK_DATA_JSON: "{}",
  E2E_COMPANIES: "greenhouse:gh-1|ashby:ash-1",
});
const { e2e, runFlow } = await import("../../src/e2e/commands.ts");
const { flowsExternal } = await import("../../src/e2e/flowsExternal.ts");
const { flowsLocal } = await import("../../src/e2e/flowsLocal.ts");
const { flows } = await import("../../src/e2e/flows.ts");
const { res, req, formStep } = await import("../../src/e2e/step.ts");
after(afterReset);

suite("e2e command", () => {
  test("rejects an unknown flow name", async () => {
    await assert.rejects(e2e.run!(["missing-flow"]), /Invalid argument: FLOW/);
  });

  test("storage merges successful results within one run and leaves requests unchanged", async () => {
    const responses = ["first", "second", "done"];
    const fetch = mockFetch(async () => Response.json(responses.shift()));
    const read = formStep("Read", req.get("jobs"), res.ok(), {
      retrieve: (storage) => ({
        query: { value: String(storage["value"] ?? "empty") },
      }),
      store: (value) => ({ first: value, value }),
    });
    const flow = {
      name: "storage",
      steps: [
        read,
        formStep("Update", req.get("jobs"), res.ok(), {
          store: (value) => ({ extra: true, value }),
        }),
        formStep("Send", req.post("jobs", { asAdmin: false }), res.ok(), {
          retrieve: (storage) => ({ body: storage }),
        }),
      ],
    };
    await runFlow(flow);
    responses.push("third", "fourth", "done");
    await runFlow(flow);
    for (const index of [0, 3]) {
      const [input] = fetch.calls[index]!.arguments;
      assert.equal(new URL(String(input)).search, "?value=empty");
    }
    assert.deepEqual(
      [2, 5].map((i) => JSON.parse(String(fetch.calls[i]!.arguments[1]?.body))),
      [
        { first: "first", extra: true, value: "second" },
        { first: "third", extra: true, value: "fourth" },
      ],
    );
    assert.deepEqual(read.req, req.get("jobs"));
  });

  for (const status of [200, 503]) {
    test("invalid response skips store for status " + status, async (t) => {
      const store = t.mock.fn(() => ({}));
      mockFetch(async () => Response.json([], { status }));
      const step = formStep("Read", req.get("jobs"), res.exact(200, ["job"]), {
        store,
      });
      await assert.rejects(
        runFlow({ name: "storage", steps: [step] }),
        status === 200 ? /Wrong Response/ : /Wrong Status/,
      );
      assert.equal(store.mock.callCount(), 0);
    });
  }

  test("Enter alone stops an external flow before its next request", async (t) => {
    const input = new PassThrough();
    t.mock.getter(
      process,
      "stdin",
      () => input as unknown as typeof process.stdin,
    );
    input.end("\n");
    const fetch = mockFetch(
      async () => new Response("Accepted", { status: 202 }),
    );
    await assert.rejects(
      e2e.run!(["unknowns"]),
      /Incomplete.*Companies not found/,
    );
    assert.equal(fetch.callCount(), 1);
  });

  test("jobs requires the Greenhouse board", () => {
    assert.deepEqual(flowsExternal.jobs.requiredCompanies, ["greenhouse"]);
  });

  const job = {
    id: "a&b",
    companyId: "greenhouse+abc",
    applyUrl: "/job/apply?id=a%26b&companyId=greenhouse%2Babc",
  };

  test("interpretAndSearch exposes both routes before execution", () => {
    assert.deepEqual(
      flowsExternal.interpretAndSearch.steps.map(({ req }) => [
        req.method,
        req.path,
      ]),
      [
        ["POST", "interpret"],
        ["GET", "jobs"],
      ],
    );
  });

  test("interpretAndSearch uses only this run's public filters", async () => {
    const responses = [
      { title: "C++ & web", isRemote: false, maxExperience: 0 },
      [job],
      { city: "Boston" },
      [],
    ];
    const fetch = mockFetch(async () => Response.json(responses.shift()));
    await e2e.run!(["interpretAndSearch"]);
    await e2e.run!(["interpretAndSearch"]);
    assert.deepEqual(
      fetch.calls.map(({ arguments: [input, options] }) => {
        const url = new URL(String(input));
        assert.equal(new Headers(options?.headers).has("authorization"), false);
        if (options?.method === "POST") {
          assert.ok(JSON.parse(String(options.body)).query.trim());
        }
        return [
          options?.method,
          url.pathname.split("/").pop(),
          Object.fromEntries(url.searchParams),
        ];
      }),
      [
        ["POST", "interpret", {}],
        [
          "GET",
          "jobs",
          { title: "C++ & web", isRemote: "false", maxExperience: "0" },
        ],
        ["POST", "interpret", {}],
        ["GET", "jobs", { city: "Boston" }],
      ],
    );
  });

  for (const filters of [
    null,
    [],
    {},
    "remote",
    { orderBy: "salary" },
    { title: " ", isRemote: true },
    { title: ["web"] },
    { city: {} },
    { isRemote: "false" },
    { title: "web", unknown: true },
  ]) {
    test("reject interpretation " + JSON.stringify(filters), async () => {
      const fetch = mockFetch(async () => Response.json(filters));
      await assert.rejects(
        e2e.run!(["interpretAndSearch"]),
        /Step \[1\/2\] Wrong Response.*POST interpret/,
      );
      assert.equal(fetch.callCount(), 1);
    });
  }

  for (const jobs of [
    job,
    [job, null],
    [{ ...job, id: " " }],
    [{ ...job, companyId: "" }],
    [{ ...job, id: "other" }],
    [{ ...job, applyUrl: "https://example.org" + job.applyUrl }],
  ]) {
    test("reject search result " + JSON.stringify(jobs), async () => {
      const responses = [{ isRemote: true }, jobs];
      mockFetch(async () => Response.json(responses.shift()));
      await assert.rejects(
        e2e.run!(["interpretAndSearch"]),
        /Step \[2\/2\] Wrong Response.*GET jobs/,
      );
    });
  }

  for (const stage of ["headers", "body"]) {
    test("stalled " + stage + " stops the flow", async (t) => {
      const deadline = new AbortController();
      const timeout = t.mock.method(
        AbortSignal,
        "timeout",
        () => deadline.signal,
      );
      const fetch = mockFetch(async (_, options) => {
        assert.equal(options?.signal, deadline.signal);
        const stall = async (): Promise<never> => {
          deadline.abort();
          throw new DOMException("Aborted", "AbortError");
        };
        if (stage === "headers") {
          return stall();
        }
        const response = new Response();
        response.text = stall;
        return response;
      });
      await assert.rejects(
        e2e.run!(["unknowns"]),
        /Step \[1\/6\].*timed out after 15000 ms.*unknowns POST refresh\/jobs/,
      );
      assert.deepEqual(timeout.mock.calls[0]?.arguments, [15000]);
      assert.equal(fetch.callCount(), 1);
    });
  }

  test("a fast response leaves a fresh deadline for the next request", async (t) => {
    const timeout = t.mock.method(AbortSignal, "timeout");
    const failure = new TypeError("fetch failed");
    const fetch = mockFetch(async (_, options) => {
      if (
        options?.signal === timeout.mock.calls[0]?.result &&
        options?.signal
      ) {
        return Response.json({ status: "success" });
      }
      throw failure;
    });
    await assert.rejects(e2e.run!(["pings"]), {
      message: /Step \[2\/5\].*Request failed.*pings GET unknown/,
      cause: failure,
    });
    assert.deepEqual(
      timeout.mock.calls.map((call) => call.arguments),
      [[15000], [15000]],
    );
    assert.equal(fetch.callCount(), 2);
    assert.equal(
      fetch.calls[1]?.arguments[1]?.signal,
      timeout.mock.calls[1]?.result,
    );
  });

  const searchIds = [
    "seed-northstar",
    "seed-harbor",
    "seed-platform-engineer",
    "seed-data-engineer",
    "seed-field-engineer",
  ];
  const syncIds = [
    "seed-sync",
    "seed-sync-control",
    "sync-stage",
    "sync-size",
    "sync-current",
    "sync-control",
  ];
  test("a removal-only seed deletes every requested marker", async (t) => {
    const remove = t.mock.method(Container.prototype, "deleteItem");
    const company = { ats: "greenhouse", id: "seed-ignore" } as const;
    await runFlow({
      name: "removals",
      steps: [],
      seed: {
        name: "removals",
        data: {
          removeIgnoreJobs: [
            { company, jobId: "first" },
            { company: { ...company, ats: "lever" }, jobId: "second" },
          ],
        },
      },
    });
    const keys = [
      ["first", "greenhouse+seed-ignore"],
      ["second", "lever+seed-ignore"],
    ];
    assert.deepEqual(
      remove.mock.calls.map((call) => call.arguments),
      keys,
    );
  });
  const ignoreIds = [
    "seed-ignore",
    "seed-ignore-control",
    "ignore-target",
    "ignore-sibling",
    "ignore-control",
  ];

  test("removeCompany accepts both successful deletes", async () => {
    const { removeCompany } = flowsLocal;
    assert.equal(flows["removeCompany"], removeCompany);
    const deletes = removeCompany.steps.filter(
      (step) => step.req.method === "DELETE",
    );
    assert.deepEqual(
      deletes.map((step) => step.req),
      Array(2).fill(
        req.del("company", { body: { ats: "greenhouse", id: "seed-remove" } }),
      ),
    );
    mockFetch(async () => Response.json({}));
    await runFlow({ name: "removeCompany", steps: deletes });
  });

  test("ignoreJob accepts both deletes and rejects a search returning the ignored job", async () => {
    const { steps } = flowsLocal.ignoreJob;
    assert.deepEqual(flowsLocal.smokeLocal.steps.slice(-steps.length), steps);
    const deletes = steps.filter((step) => step.req.method === "DELETE");
    assert.deepEqual(
      deletes.map((step) => step.req),
      Array(2).fill(
        req.del("company/job", {
          body: {
            ats: "greenhouse",
            companyId: "seed-ignore",
            jobId: "ignore-target",
          },
        }),
      ),
    );
    mockFetch(async () => Response.json({}));
    await runFlow({ name: "ignoreJob", steps: deletes });
    const search = steps[steps.indexOf(deletes[0]!) + 1]!;
    mockFetch(async () =>
      Response.json([{ companyId: "seed-ignore", id: "ignore-target" }]),
    );
    await assert.rejects(
      runFlow({ name: "ignoreJob", steps: [search] }),
      /Wrong Response/,
    );
  });
  for (const [flow, expected] of Object.entries({
    searchJobs: searchIds,
    searchAndApply: searchIds,
    syncCompanyJobs: syncIds,
    ignoreJob: ignoreIds,
    smokeLocal: [...searchIds, ...syncIds, ...ignoreIds],
    pings: [],
    adminAuthorization: [],
    validations: [],
    jobs: [],
  })) {
    test(flow + " prepares fixtures only when required", async (t) => {
      const remove = t.mock.method(Container.prototype, "deleteItem");
      const writes = t.mock.method(Container.prototype, "upsertItem");
      mockFetch(async () => new Response(null, { status: 503 }));
      await assert.rejects(e2e.run!([flow]), /Wrong Status/);
      assert.deepEqual(
        remove.mock.calls.map((call) => call.arguments),
        flow === "ignoreJob" || flow === "smokeLocal"
          ? [["ignore-target", "greenhouse+seed-ignore"]]
          : [],
      );
      assert.deepEqual(
        writes.mock.calls.map(({ arguments: [item] }) => item.id).sort(),
        expected.toSorted(),
      );
    });
  }

  test("pings honors metadata supplied by its definition", async (t) => {
    const original = flows["pings"]!;
    t.after(() => {
      flows["pings"] = original;
    });
    const timeout = t.mock.method(AbortSignal, "timeout");
    const writes = t.mock.method(Container.prototype, "upsertItem");
    const fetch = mockFetch(async () => new Response(null, { status: 503 }));
    const definition = {
      steps: flowsLocal.pings,
      seed: flowsLocal.searchAndApply.seed,
    };
    flows["pings"] = { ...definition, requiredCompanies: ["lever"] };
    await assert.rejects(e2e.run!(["pings"]), /E2E_COMPANIES.*lever/);
    assert.equal(writes.mock.callCount(), 0);
    assert.equal(fetch.callCount(), 0);

    flows["pings"] = definition;
    await assert.rejects(e2e.run!(["pings"]), /Wrong Status/);
    assert.equal(writes.mock.callCount(), 5);
    assert.deepEqual(timeout.mock.calls[0]?.arguments, [15000]);
  });

  test("failed seed skips even the first smoke request", async (t) => {
    const cause = new Error("write failed");
    t.mock.method(Container.prototype, "upsertItem", async () => {
      throw cause;
    });
    const fetch = mockFetch(async () => new Response(null, { status: 503 }));
    await assert.rejects(e2e.run!(["smokeLocal"]), {
      message: /seed.*search/i,
      cause,
    });
    assert.equal(fetch.callCount(), 0);
  });

  test("sync rejects an incorrect update count", async () => {
    const { steps } = flowsLocal.syncCompanyJobs;
    const post = steps.find(({ req }) => req.method === "POST");
    assert.ok(post);
    mockFetch(async () => Response.json({ updatedJobs: 1, totalJobs: 3 }));
    await assert.rejects(runFlow({ name: "syncCompanyJobs", steps: [post] }), {
      expected: { updatedJobs: 2, totalJobs: 3 },
      actual: { updatedJobs: 1, totalJobs: 3 },
    });
  });

  test("sync rejects the wrong job for a stage", async () => {
    mockFetch(async () =>
      Response.json([
        { companyId: "seed-sync", id: "sync-size", companyStage: "seed" },
      ]),
    );
    await assert.rejects(
      e2e.run!(["syncCompanyJobs"]),
      /Wrong Response.*seed-sync/,
    );
  });

  test("sync accepts updated stage results and an idempotent second POST", async () => {
    let posts = 0;
    mockFetch(async (url, options) => {
      if (options?.method === "POST") {
        posts++;
        return Response.json({
          updatedJobs: posts === 1 ? 2 : 0,
          totalJobs: 3,
        });
      }
      const query = new URL(String(url)).searchParams;
      const companyId = query.get("companyId");
      const companyStage = query.get("companyStage");
      const jobs = flowsLocal.syncCompanyJobs.seed.data.jobs
        .filter((job) => job.companyId === companyId)
        .map(({ id, companyStage: stage }) => ({
          id,
          companyId,
          companyStage:
            posts > 0 && companyId === "seed-sync" ? "public" : stage,
        }));
      return Response.json(
        jobs.filter((job) => job.companyStage === companyStage),
      );
    });
    await e2e.run!(["syncCompanyJobs"]);
    assert.equal(posts, 2);
  });

  test("smokeLocal runs pings, search, apply and authorization once without prompts", () => {
    const { steps } = flowsLocal.smokeLocal;
    for (const { req } of [
      ...flowsLocal.pings,
      ...flowsLocal.searchAndApply.steps,
      ...flowsLocal.adminAuthorization,
    ]) {
      assert.equal(
        steps.filter((step) => isDeepStrictEqual(step.req, req)).length,
        1,
      );
    }
    assert.ok(steps.every((step) => !step.confirm));
  });

  test("emptyMetadata deletes only company and job metadata and requires an exact response", async (t) => {
    const remove = t.mock.method(Container.prototype, "deleteItem");
    mockFetch(async () => Response.json({ ...emptyMetadata, extra: true }));
    await assert.rejects(
      e2e.run!(["emptyMetadata"]),
      /Wrong Response.*emptyMetadata/,
    );
    assert.deepEqual(flowsLocal.emptyMetadata.seed.data, {
      resetMetadata: true,
    });
    assert.deepEqual(remove.mock.calls.map((call) => call.arguments).sort(), [
      ["company", "company"],
      ["job", "job"],
    ]);
  });

  test("admin probes use malformed bodies and only authenticate the sync control", async () => {
    const fetch = mockFetch(async (_, options) => {
      const valid =
        new Headers(options?.headers).get("authorization") ===
        "Bearer test-admin-token-1";
      const status = valid ? 400 : 401;
      return Response.json(
        {
          status: "error",
          statusCode: status,
          message: valid
            ? "id field is invalid: Invalid input: expected string, received undefined"
            : "Unauthorized",
        },
        { status },
      );
    });
    await e2e.run!(["adminAuthorization"]);
    assert.deepEqual(
      fetch.calls.map(({ arguments: [url, opts] }) => [
        opts?.method,
        new URL(String(url)).pathname.replace(/^.*?api\//, ""),
        opts?.body ? JSON.parse(String(opts.body)) : undefined,
        new Headers(opts?.headers).get("authorization") ?? undefined,
      ]),
      [
        ["POST", "refresh/jobs", { unknown: "unknown_id" }, undefined],
        ["POST", "refresh/companies", undefined, undefined],
        ["PUT", "companies", {}, undefined],
        ["DELETE", "company", {}, undefined],
        ["POST", "company/jobs/sync", {}, undefined],
        ["DELETE", "company/job", {}, undefined],
        ["POST", "company/jobs/sync", {}, "Bearer e2e-invalid"],
        ["POST", "company/jobs/sync", {}, "Bearer test-admin-token-1"],
      ],
    );
  });

  test("admin authorization rejects an incorrect 401 envelope", async () => {
    mockFetch(async () =>
      Response.json(
        { status: "error", statusCode: 401, message: "Forbidden" },
        { status: 401 },
      ),
    );
    await assert.rejects(
      e2e.run!(["adminAuthorization"]),
      /Wrong Response.*adminAuthorization.*refresh\/jobs/,
    );
  });

  const emptyMetadata = {
    timestamp: 0,
    companyCount: 0,
    companyNames: [],
    jobCount: 0,
    recentJobCount: 0,
    presenceCounts: {},
    jobFamilyCounts: {},
  };
  const populatedMetadata = {
    timestamp: 123000,
    companyCount: 1,
    companyNames: [["one", "One"]],
    jobCount: 2,
    recentJobCount: 1,
    presenceCounts: { remote: 2 },
    jobFamilyCounts: { design: 2 },
  };
  test("populatedMetadata ignores only the timestamp without reading back fixtures", async (t) => {
    const reads = t.mock.method(Container.prototype, "getItem");
    const writes = t.mock.method(Container.prototype, "upsertItem");
    const response = {
      timestamp: 123000,
      companyCount: 2,
      companyNames: [
        ["north", "North Labs"],
        ["south", "South Works"],
      ],
      jobCount: 5,
      recentJobCount: 3,
      presenceCounts: { remote: 4, onsite: 1 },
      jobFamilyCounts: { engineering: 2, design: 3 },
    };
    mockFetch(async () => Response.json(response));
    await e2e.run!(["populatedMetadata"]);
    assert.equal(reads.mock.callCount(), 0);
    assert.deepEqual(
      writes.mock.calls.map(({ arguments: [item] }) => item.id),
      ["company", "job"],
    );
    response.companyNames.push(["extra", "Unexpected"]);
    await assert.rejects(
      e2e.run!(["populatedMetadata"]),
      /Wrong Response.*populatedMetadata/,
    );
  });
  test("metadata shape accepts empty and populated records and rejects malformed fields", () => {
    const check = flowsLocal.pings.find(
      ({ req }) => req.path === "metadata",
    )!.res;
    assert.equal(check.mode, "projected");
    for (const value of [emptyMetadata, populatedMetadata]) {
      assert.deepEqual(check.project(value), check.value);
    }
    for (const value of [
      {},
      [],
      { ...emptyMetadata, companyNames: [["one"]] },
      { ...emptyMetadata, jobCount: "2" },
      { ...emptyMetadata, presenceCounts: [] },
      { ...emptyMetadata, jobFamilyCounts: { design: -1 } },
    ]) {
      assert.notDeepEqual(check.project(value), check.value);
    }
  });

  test("public jobs and metadata requests omit authorization", async () => {
    const responses = [
      Response.json({ status: "success" }),
      new Response("Not Found", { status: 404 }),
      Response.json([]),
      Response.json(emptyMetadata),
      new Response(null, { status: 204 }),
    ];
    const fetch = mockFetch(async () => responses.shift()!);
    await e2e.run!(["pings"]);
    assert.deepEqual(
      fetch.calls
        .filter(({ arguments: [url] }) =>
          /\/(jobs|metadata)$/.test(String(url)),
        )
        .map(({ arguments: [, opts] }) =>
          new Headers(opts?.headers).has("authorization"),
        ),
      [false, false],
    );
  });

  test("smokeExternal reuses all four external flows in order", () => {
    const { smokeExternal, interpretAndSearch, unknowns, companies, jobs } =
      flowsExternal;
    assert.equal(flows["companyJobLifecycle"], undefined);
    assert.deepEqual(smokeExternal, {
      requiredCompanies: ["ashby", "greenhouse", "lever"],
      steps: [
        ...interpretAndSearch.steps,
        ...unknowns.steps,
        ...companies.steps,
        ...jobs.steps,
      ],
    });
    for (const step of smokeExternal.steps) {
      assert.ok(!flowsLocal.smokeLocal.steps.includes(step));
    }
  });

  for (const [flow, missing] of [
    ["companies", "lever"],
    ["smokeExternal", "ashby"],
    ["smokeExternal", "greenhouse"],
    ["smokeExternal", "lever"],
  ] as const) {
    test(
      flow + " rejects missing " + missing + " before any requests",
      async (t) => {
        const { config } = await import("../../src/config.ts");
        const original = config.E2E_COMPANIES;
        t.after(() => {
          config.E2E_COMPANIES = original;
        });
        config.E2E_COMPANIES = { ...original, lever: ["lv-1"] };
        delete config.E2E_COMPANIES[missing];
        const fetch = mockFetch(
          async () => new Response(null, { status: 503 }),
        );
        await assert.rejects(
          e2e.run!([flow]),
          new RegExp("E2E_COMPANIES.*" + missing),
        );
        assert.equal(fetch.callCount(), 0);
      },
    );
  }

  test("pings requires an empty jobs array", async () => {
    const responses = [
      Response.json({ status: "success", extra: true }),
      new Response("Not Found", { status: 404 }),
      Response.json([1]),
      Response.json({}),
      new Response(null, { status: 204 }),
    ];
    mockFetch(async () => responses.shift()!);
    await assert.rejects(e2e.run!(["pings"]), {
      message: /Step \[3\/5\].*pings.*GET jobs.*Empty query/,
      expected: [],
      actual: [1],
    });
  });

  test("status and partial checks allow extra fields that exact rejects", async (t) => {
    const original = flows["pings"]!;
    t.after(() => {
      flows["pings"] = original;
    });
    const expected = { count: 1 };
    const actual = { ...expected, extra: true };
    flows["pings"] = [
      res.ok(),
      res.partial(200, expected),
      res.exact(200, expected),
    ].map((check) => formStep("Count", req.get("jobs"), check));
    mockFetch(async () => Response.json(actual));
    await assert.rejects(e2e.run!(["pings"]), {
      message: /Step \[3\/3\]/,
      expected,
      actual,
    });
  });

  test("exact null matches JSON null and rejects literal text", async (t) => {
    const original = flows["pings"]!;
    t.after(() => {
      flows["pings"] = original;
    });
    flows["pings"] = [formStep("Null", req.get("jobs"), res.exact(200, null))];
    const responses = [Response.json(null), new Response("null")];
    mockFetch(async () => responses.shift()!);
    await e2e.run!(["pings"]);
    await assert.rejects(e2e.run!(["pings"]), {
      expected: null,
      actual: "null",
    });
  });

  const data = {
    id: "seed-data-engineer",
    companyId: "seed-harbor",
    title: "Bjbquartz Data Engineer",
    isRemote: true,
  };
  const field = {
    id: "seed-field-engineer",
    companyId: "seed-harbor",
    title: "Field Engineer",
    isRemote: false,
  };
  for (const jobs of [[field, data], [data, field, data], []]) {
    test(`searchAndApply rejects Harbor results [${jobs.map((job) => job.id)}]`, async () => {
      const step = flowsLocal.searchAndApply.steps.find(({ req }) =>
        isDeepStrictEqual(req.query, { companyId: "seed-harbor" }),
      );
      assert.ok(step);
      mockFetch(async () => Response.json(jobs));
      await assert.rejects(runFlow({ name: "searchAndApply", steps: [step] }), {
        name: "AssertionError",
        message: /Wrong Response in searchAndApply GET jobs/,
        expected: [data, field],
        actual: jobs,
      });
    });
  }

  const platform = {
    id: "seed-platform-engineer",
    companyId: "seed-northstar",
    title: "Bjbquartz Platform Engineer",
    isRemote: true,
  };
  const link = "/job/apply?id=seed-platform-engineer&companyId=seed-northstar";

  test("salary search rejects chronological order", async () => {
    const step = flowsLocal.searchJobs.steps.find(
      ({ req }) => req.query?.["orderBy"] === "highest_salary",
    );
    assert.ok(step);
    mockFetch(async () => Response.json([platform, data]));
    await assert.rejects(runFlow({ name: "searchJobs", steps: [step] }), {
      expected: [data, platform],
      actual: [platform, data],
    });
  });

  test("Northstar requires the exact client link and preserves the referral", () => {
    const steps = flowsLocal.searchAndApply.steps;
    const point = steps.find(
      ({ req }) =>
        req.query?.["jobId"] === platform.id &&
        req.query["companyId"] === platform.companyId,
    )!;
    assert.equal(point.res.mode, "projected");
    assert.deepEqual(point.res.value, [{ ...platform, applyUrl: link }]);
    assert.notDeepEqual(
      point.res.project([{ ...platform, applyUrl: link + "x" }]),
      point.res.value,
    );
    const apply = steps.find(({ req }) => req.query?.["id"] === platform.id)!;
    assert.equal(
      "/" + apply.req.path + "?" + new URLSearchParams(apply.req.query),
      link,
    );
    assert.equal(apply.res.mode, "projected");
    const destination =
      "https://example.com/jobs/platform-engineer?utm_source=betterjobboard.net&utm_medium=apply";
    assert.deepEqual(
      apply.res.project(undefined, destination + "&ref=board"),
      apply.res.value,
    );
    assert.notDeepEqual(
      apply.res.project(undefined, destination + "&ref=wrong&ref=board"),
      apply.res.value,
    );
    assert.notDeepEqual(
      apply.res.project(undefined, destination),
      apply.res.value,
    );
  });

  test("rejects when a step assertion fails", async () => {
    const fetch = mockFetch(
      async () => new Response("Unavailable", { status: 503 }),
    );

    assert.ok(e2e.run);
    await assert.rejects(e2e.run(["pings"]), {
      name: "AssertionError",
      message: /^FAIL: Step \[1\/5\] Wrong Status/,
      expected: 200,
      actual: 503,
    });
    assert.equal(fetch.calls[0]?.arguments[1]?.redirect, "manual");
  });
});
