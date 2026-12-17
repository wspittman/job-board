# CLI

General-purpose CLI for development and operational tasks.

## Prerequisites and configuration

- Copy `.env.example` to `.env` inside `packages/cli/` and supply required values.
- Commands that invoke backend code directly (e.g. `ats`, `evals`) require backend environment variables (see `packages/backend/src/config.ts`).

## Running commands

`npm run cli -- help` will print usage instructions.

## Logs and output

Artifacts are written under `packages/cli/logs/`:

- `app.log` - application log
- `cache/` - cached LLM responses and embeddings
- `eval/in/` - eval input scenarios (populate before running `evals`)
- `eval/out/` - model outcomes and summary reports
- `html/` - Markdown input and rendered HTML output
- `playground/` - clustering experiment data

## Portal

Some CLI operations make direct use of code from the `backend` package. For ease of maintenance, all backend references must be made through a file in the `packages/cli/src/portal` folder.

## Notes

- The `ats` command writes fetched data to `logs/eval/in/`, making it the entry point for building eval inputs.
- The `evals` command reads from `logs/eval/in/` and writes to `logs/eval/out/<LLM_ACTION>/<RUN_NAME>/`. Use distinct `RUN_NAME` values to separate experiments.
- `api` subcommands require a running local backend. Each has a `Prod` variant (e.g. `addCompanyProd`) that targets production. Do not ever run production commands.

### Emulator verification

Keep editing, unit tests, type checks and pre-checkin in the sandbox. For live checks, run `npm run verify:emulator` from the repository root outside the sandbox. If approval is needed, request the reusable prefix `["npm", "run", "verify:emulator"]`. Run it as a standalone command so the approval can be reused.

Assume the emulator is already running on the host. Leave it running. The verifier uses `packages/backend/.env` and the local certificate for both the CLI and a temporary backend on a free port. It requires dev mode. Configure the backend to use the local Cosmos emulator before running it. It stops its own backend on completion or failure. No separate backend launch or connectivity probe is needed. Avoid concurrent runs against the same emulator.
