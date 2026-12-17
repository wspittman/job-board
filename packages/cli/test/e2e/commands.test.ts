import { Container } from "dry-utils-cosmosdb";
import assert from "node:assert/strict";
import { after, suite, test } from "node:test";
import { afterReset, mockFetch, setEnv } from "../setup.ts";

setEnv({
  DATABASE_MOCK_DATA_JSON: "{}",
  E2E_COMPANIES: "greenhouse:gh-1|ashby:ash-1",
});
const { e2e } = await import("../../src/e2e/commands.ts");
const { flowsExternal } = await import("../../src/e2e/flowsExternal.ts");
const { flowsLocal } = await import("../../src/e2e/flowsLocal.ts");
const { flows } = await import("../../src/e2e/flows.ts");
const { res, req, formStep } = await import("../../src/e2e/step.ts");
after(afterReset);

suite("e2e command", () => {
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
        /Step 1.*timed out after 15000 ms.*unknowns POST refresh\/jobs/,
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
      message: /Step 2.*Request failed.*pings GET unknown/,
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

  for (const flow of [
    "searchAndApply",
    "smokeLocal",
    "pings",
    "validations",
    "jobs",
  ]) {
    test(flow + " prepares fixtures only when required", async (t) => {
      const writes = t.mock.method(Container.prototype, "upsertItem");
      const expected = ["searchAndApply", "smokeLocal"].includes(flow)
        ? [
            "seed-northstar",
            "seed-harbor",
            "seed-platform-engineer",
            "seed-data-engineer",
            "seed-field-engineer",
          ]
        : [];
      mockFetch(async () => {
        assert.deepEqual(
          writes.mock.calls.map(({ arguments: [item] }) => item.id),
          expected,
        );
        return new Response(null, { status: 503 });
      });
      await assert.rejects(e2e.run!([flow]), /Wrong Status/);
      assert.equal(writes.mock.callCount(), expected.length);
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

  test("smokeLocal runs local checks once without prompts", () => {
    const steps = flowsLocal.smokeLocal.steps;
    assert.deepEqual(steps, [
      ...flowsLocal.pings,
      ...flowsLocal.validations,
      ...flowsLocal.searchAndApply.steps,
    ]);
    assert.ok(steps.every((step) => !step.confirm));
  });

  test("smokeExternal runs the live flows in order", () => {
    assert.deepEqual(flowsExternal.smokeExternal.steps, [
      ...flowsExternal.unknowns.steps,
      ...flowsExternal.companies.steps,
      ...flowsExternal.jobs.steps,
    ]);
  });

  for (const flow of ["companies", "smokeExternal"]) {
    test(
      flow + " rejects incomplete settings before any requests",
      async () => {
        const fetch = mockFetch(
          async () => new Response(null, { status: 503 }),
        );
        assert.ok(e2e.run);
        await assert.rejects(e2e.run([flow]), /E2E_COMPANIES.*lever/);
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
      message: /Step 3.*pings.*GET jobs.*Empty query/,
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
      message: /Step 3/,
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
    title: "Data Engineer",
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
      const responses = [{ status: "success" }, [], jobs];
      mockFetch(async () => Response.json(responses.shift()));
      assert.ok(e2e.run);
      await assert.rejects(e2e.run(["searchAndApply"]), {
        name: "AssertionError",
        message: /^FAIL: Step 3 Wrong Response.*seed-harbor/,
        expected: [data, field],
        actual: jobs,
      });
    });
  }

  test("rejects when a step assertion fails", async () => {
    const fetch = mockFetch(
      async () => new Response("Unavailable", { status: 503 }),
    );

    assert.ok(e2e.run);
    await assert.rejects(e2e.run(["pings"]), {
      name: "AssertionError",
      message: /^FAIL: Step 1 Wrong Status/,
      expected: 200,
      actual: 503,
    });
    assert.equal(fetch.calls[0]?.arguments[1]?.redirect, "manual");
  });
});
