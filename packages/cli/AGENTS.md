# CLI

General-purpose CLI for development and operational tasks.

## Prerequisites and configuration

- Copy `.env.example` to `.env` inside `packages/cli/` and supply required values.
- CLI startup requires a local `API_URL`. Every `runFlow` call checks the CLI's Cosmos emulator endpoint before fixture setup or HTTP requests.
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

## E2E Work

The intent of e2e is to test API actions in a fully running system to ensure that user-facing behavior is as expected. Cases are split into `local` cases, fully definable and verifiable without external communication, and `external` cases, which require communication with a third-party ATS or LLM system. Validation should be performed through API responses or, in some external instances, through manual operator verification of logs. We should not inspect the database directly for validation.

Define scenarios in `src/e2e` and register them as CLI flows. Keep `scripts/verify-emulator.mjs` limited to environment setup, backend lifecycle and running CLI commands. Use the existing `jobboard` database and reseed disposable fixtures.

Keep editing, unit tests, type checks and pre-checkin in the sandbox. For live checks, run `npm run verify:emulator` from the repository root outside the sandbox. If approval is needed, request the reusable prefix `["npm", "run", "verify:emulator"]`. Run it as a standalone command so the approval can be reused.

Assume the emulator is already running on the host. Leave it running. The verifier uses `packages/backend/.env` and the local certificate for both the CLI and a temporary backend on a free port. It requires dev mode. Configure the backend to use the local Cosmos emulator before running it. It stops its own backend on completion or failure. No separate backend launch or connectivity probe is needed. Avoid concurrent runs against the same emulator.

For connection or TLS failures, check the running emulator, backend endpoint and exported certificate path. For unexpected results, check for extra jobs under reserved IDs and concurrent writers. Stop competing runs and rerun the verifier to reseed. Avoid clearing the database.

## Notes

- The `ats` command writes fetched data to `logs/eval/in/`, making it the entry point for building eval inputs.
- The `evals` command reads from `logs/eval/in/` and writes to `logs/eval/out/<LLM_ACTION>/<RUN_NAME>/`. Use distinct `RUN_NAME` values to separate experiments.
- `api` subcommands require a running local backend. Each has a `Prod` variant (e.g. `addCompanyProd`) that targets production. Do not ever run production commands.
