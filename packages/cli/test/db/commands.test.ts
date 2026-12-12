import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { dbCommands } from "../../src/db/commands.ts";

suite("db commands", () => {
  const invalidArgs = [
    ["clear", ["unexpected"], /takes no arguments/],
    ["seed", [], /DATA_NAME/],
    ["seed", ["search", "unexpected"], /DATA_NAME/],
    ["seed", ["constructor"], /Unknown DATA_NAME constructor/],
  ] as const;

  invalidArgs.forEach(([name, args, expected]) => {
    test(`rejects ${name} with ${JSON.stringify(args)}`, async () => {
      await assert.rejects(
        () => dbCommands.subCommands[name].run([...args]),
        expected,
      );
    });
  });
});
