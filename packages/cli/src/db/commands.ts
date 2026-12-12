import { clearDatabase, seedDatabase } from "../portal/pDatabase.ts";
import { CommandError, type Command } from "../types.ts";
import { datasets } from "./datasets.ts";

export const dbCommands = {
  args: "<SUBCOMMAND> <ARGS>",
  usage: "Manage the database on the local Cosmos DB Emulator",
  subCommands: {
    clear: {
      args: "",
      usage: "Delete the local database",
      async run(args: string[]): Promise<void> {
        if (args.length) throw new CommandError("db clear takes no arguments.");
        await clearDatabase();
      },
    },
    seed: {
      args: "<DATA_NAME>",
      usage: [
        "Upsert a dataset into the local database",
        `Available datasets: ${[...datasets.keys()].join(", ")}`,
      ],
      async run([dataName, ...extra]: string[]): Promise<void> {
        if (!dataName || extra.length) {
          throw new CommandError("Expected one DATA_NAME.");
        }
        const seedGenerator = datasets.get(dataName);
        if (!seedGenerator) {
          throw new CommandError(`Unknown DATA_NAME ${dataName}`);
        }
        await seedDatabase(seedGenerator(Date.now()));
      },
    },
  },
} satisfies Command;
