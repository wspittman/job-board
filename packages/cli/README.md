# CLI package

This workspace is a general-purpose command-line tool for development and operational tasks. It
provides commands for interacting with the backend API, fetching data directly from external ATS
providers, running end-to-end tests, running LLM evaluations, and running playground experiments.

## Prerequisites

- Node.js 26 or newer (the repository root manages the toolchain).
- Project dependencies installed from the monorepo root with `npm install`.
- Copy `.env.example` to `.env` inside `packages/cli/` and supply the required environment variables.
  - The cli package has commands that directly use code from the backend package. For those commands, any environment variables documented for the backend also apply here.

## Available commands

Run all commands from the repository root:

```bash
npm run cli -- <COMMAND> <ARGS>

# To see usage information for all commands:
npm run cli -- help
```

### `api` - Interact with the backend API

Each subcommand has a `Prod` variant (e.g. `addCompanyProd`) that targets the production API
instead of the local server. Local subcommands require a running local backend. Prod subcommands
require `PROD_ADMIN_TOKEN` to be set.

| Subcommand        | Arguments                     | Description                                             |
| ----------------- | ----------------------------- | ------------------------------------------------------- |
| `addCompany`      | `<ATS> <COMPANY_ID[, ...]>`   | Imports one or more companies from a supported ATS.     |
| `deleteCompany`   | `<ATS> <COMPANY_ID>`          | Removes a company.                                      |
| `ignoreJob`       | `<ATS> <COMPANY_ID> <JOB_ID>` | Marks a job as ignored so future syncs skip it.         |
| `syncCompanyJobs` | `<ATS> <COMPANY_ID>`          | Syncs denormalized fields from a Company onto its Jobs. |

**Example:**

```bash
npm run cli -- api addCompany greenhouse my-company-slug
npm run cli -- api syncCompanyJobsProd greenhouse my-company-slug
```

### `ats` - Fetch data directly from an ATS

Requests information from external ATS providers using the backend integration code directly
(no running server needed). Fetched data is written to `logs/eval/in/` so it can serve as
evaluation input.

| Subcommand | Arguments                     | Description                                                |
| ---------- | ----------------------------- | ---------------------------------------------------------- |
| `counts`   | `<ATS> <COMPANY_ID[, ...]>`   | Prints the number of active job postings for each company. |
| `company`  | `<ATS> <COMPANY_ID[, ...]>`   | Fetches and saves company data for each company ID.        |
| `job`      | `<ATS> <COMPANY_ID[, ...]>`   | Fetches and saves a random job for each company ID.        |
| `exactJob` | `<ATS> <COMPANY_ID> <JOB_ID>` | Fetches and saves a specific job by ID.                    |

**Example:**

```bash
npm run cli -- ats company greenhouse my-company-slug
npm run cli -- ats exactJob lever my-company-slug abc-123
```

### `db` - Clear or seed the local database

Start the local Cosmos DB Emulator and export its certificate using the [emulator setup](../../README.md#local-cosmosdb-emulator). These commands read Cosmos settings from `packages/cli/.env` and use the emulator and certificate defaults when those settings are omitted.

From Command Prompt at the repository root, stop any running backend before clearing the database. For a clean search fixture, run:

```cmd
npm run cli -- db clear
npm run cli -- db seed search
npm run start:backend
```

`db clear` deletes the emulator's `jobboard` database, including local development data. An already absent database counts as success. `db seed search` creates the database and containers if needed and upserts two fictional companies and three jobs. You can seed without clearing to keep unrelated records. The `search` dataset leaves metadata alone. Future datasets can supply explicit metadata documents.

Use `npm run cli -- help` to see available datasets. You can run both DB commands without the backend. If you seed explicit metadata while the backend is running, restart it to reload its metadata cache. The backend starts on the usual port `3000`.

### `e2e` - Run end-to-end tests

Runs a predefined flow of API calls against the local backend and asserts expected responses.
Configure `E2E_COMPANIES` for flows that use live ATS companies.

```bash
npm run cli -- e2e <FLOW>
```

- `smokeLocal` runs `pings`, `validations` and `searchAndApply` without prompts or calls to external ATS or LLM services. The validation checks require a matching backend admin token.
- `searchAndApply` checks search results, remote filtering, the application redirect and a missing job. It uses public GET requests and stops at the redirect. Neither local flow requires `E2E_COMPANIES`.
- `smokeExternal` runs `unknowns`, `companies` and `jobs`. It deletes and re-adds configured companies, triggers live refreshes and pauses for verification. Configure `E2E_COMPANIES` before running it.
- `manual` runs separately from both smoke flows.

Start the local Cosmos DB Emulator and point both the CLI and backend at the same emulator. Run these commands from the repository root.

1. Run `npm run cli -- db seed search`. This upserts the fixtures, so you can skip `db clear`.
2. In a separate terminal, run `npm run start:backend` and wait for the server to start.
3. Run `npm run cli -- e2e smokeLocal` or just `npm run cli -- e2e searchAndApply`. You can repeat either command against the same data.

### `evals` - Run LLM evaluations

Loads eval input scenarios from `logs/eval/in/`, invokes the configured LLM action, and writes
outcomes and a summary report to `logs/eval/out/<LLM_ACTION>/<RUN_NAME>/`.

```bash
npm run cli -- evals <LLM_ACTION> [RUN_NAME]
```

- `LLM_ACTION` selects which backend LLM helper to evaluate.
- `RUN_NAME` is optional; a timestamped name is generated when omitted. Use it to differentiate
  concurrent experiments.

### `html` - Convert Markdown to HTML

| Subcommand | Arguments | Description                                                                      |
| ---------- | --------- | -------------------------------------------------------------------------------- |
| `file`     | `<NAME>`  | Converts a Markdown file in `logs/html/in/` and writes HTML to `logs/html/out/`. |

**`html file` example:**

```bash
npm run cli -- html file my-post
```

### `playground` - Run clustering experiments

Runs an embedding-based clustering experiment using data from `logs/playground/`. Useful for
exploring grouping of job interest signals.

```bash
npm run cli -- playground
```

## Logs and output

Run information is logged to the console. Detailed output is saved to `packages/cli/logs/app.log`.
Commands that invoke backend code directly also write backend telemetry summaries to this log.
Evaluation artifacts are organized under `logs/`:

```
packages/cli/logs/
  app.log        # Application log
  cache/         # Cached LLM responses and embeddings
  eval/
    in/          # Input scenarios and ground-truth labels
    out/         # Model outcomes and aggregate reports
  html/          # Markdown input and rendered HTML output
  playground/    # Clustering and experimental data
```
