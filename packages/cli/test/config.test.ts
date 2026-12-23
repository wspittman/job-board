import assert from "node:assert/strict";
import { after, suite, test } from "node:test";
import { afterReset, setEnv } from "./setup.ts";

after(afterReset);

suite("CLI configuration", () => {
  // Each URL needs a fresh evaluation of the module's environment settings.
  function loadConfig(API_URL: string) {
    setEnv({ API_URL, ADMIN_TOKEN: "test-admin-token-1" });
    return import(`../src/config.ts?api=${encodeURIComponent(API_URL)}`);
  }

  for (const url of [
    "https://localhost.example.com/api/",
    "https://localhost@remote.example/api/",
    "ftp://localhost/",
    "invalid",
  ]) {
    test("rejects API_URL " + url, async () => {
      await assert.rejects(loadConfig(url), /API_URL/);
    });
  }

  for (const url of [
    "http://localhost:3000/api",
    "https://127.0.0.1/api",
    "http://[::1]:3000/api",
  ]) {
    test("accepts API_URL " + url, async () => {
      const { config } = await loadConfig(url);
      assert.equal(config.API_URL, url + "/");
    });
  }
});
