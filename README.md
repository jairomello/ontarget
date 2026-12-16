# ontarget

**The project schedule that finally keeps up with the people who plan it.**

ontarget is a local-first project management app with a real scheduling engine —
Critical Path Method, constraints, baselines, resources — wrapped in a fast, modern
interface, and operable by AI agents through an OAuth-secured MCP server.

![Gantt view](docs/readme/gantt.png)

## Why ontarget

Project tooling has been stuck between two worlds: powerful schedulers (MS Project,
Primavera) that feel frozen in 2010, and modern apps that cannot compute a critical
path. ontarget sits exactly in that gap — full scheduling power, modern ergonomics,
and something neither has: **it can be operated by AI agents, under the same
permissions as the UI**.

## A real scheduling engine

Under every bar there is a complete CPM implementation: forward/backward passes,
total and free float, multiple critical paths, date constraints (ASAP/ALAP/SNET/SNLT
and friends), deadlines, manual vs. automatic tasks, splits, recurrence, milestones,
baselines with variance, status date control and resource overallocation — all
computed off the main thread.

The power is not hidden behind a dusty UI: spreadsheet-style grid with inline
editing, keyboard-first WBS (indent/outdent/reorder), real undo/redo, filters,
grouping, custom fields with formulas, a resizable Timeline, faithful print/PDF
output and shortcuts for everything.

## Teamwork without drama

Projects have an **owner**, **editors** and **viewers**. Share a project with other
accounts of the installation — no email dependency: invitations generate a
temporary password on screen. The rules are enforced by the server: viewers never
write, editors cannot delete or manage access, and projects that are not yours do
not exist for you. A full admin console manages users, roles and access.

![Portfolio](docs/readme/portfolio.png)

## AI-native — the category leap

ontarget exposes its full product surface to AI agents through an **MCP server with
real OAuth 2.1** (PKCE S256, dynamic client registration, consent screen, rotating
refresh tokens, revocation). Point Claude Code, OpenCode or Codex at it and approve
once in the browser:

- **Project-scoped connection** — the agent lives inside a single project,
  with a compact, locked tool catalog (`/mcp/projects/:id`);
- **Broad connection** — the whole portfolio: create projects, build tasks,
  compute schedules, share (`/mcp`).

**28 tools** cover reading and writing — from task creation to server-side schedule
computation — and the golden rule: **agent permissions are exactly the UI
permissions**. A viewer-connected agent never writes; an invited user never sees
what is not theirs.

![MCP connection guide](docs/readme/mcp.png)

## Team view

Per-person allocation strips on the same time scale as the Gantt, overallocation
highlighted with demand/capacity ratios, and drag-to-reassign.

![Team view](docs/readme/equipe.png)

## Built to be trusted

- **Local-first**: Bun + TypeScript + React + Hono + SQLite (Drizzle), everything
  on your machine.
- **Idempotent sync** across 14 entity types, recovery snapshots, field-level
  change log, transactional import with full rollback.
- **700+ automated tests** — unit, contract, end-to-end and visual snapshots —
  plus versioned OpenSpec specifications documenting every behavior.
- Themes (light/dark), palettes, bar styles (Flat, Relief, Layers, Cartoon) and
  accessible contrast throughout.

## About this project

ontarget is a project I created as an experiment: to test the limits of less-hyped
AI models on a real, full-stack product. Every line of it — the scheduling engine,
the interface, the tests and the specs — was written by **Xiaomi MiMo**, using
**OpenSpec**, **OpenCode** and **Hermes Agent** for development.

## Getting started

```bash
bun install
bun run build        # builds the web client
bun run dev          # starts the server on http://localhost:3000
```

On first access you create the local account — the first user becomes the
administrator.

```bash
bun test             # unit + contract tests
bun run test:e2e     # end-to-end suite (Playwright)
```

## Connecting an agent

Inside a project, open the **MCP** tab → **Connect agent**, and copy the
project-scoped URL (or the broad one from your profile page). The first tool call
opens the browser for OAuth approval — no API keys to manage.

```json
{
  "mcpServers": {
    "ontarget": { "type": "http", "url": "http://localhost:3000/mcp" }
  }
}
```

## Roadmap

Real-time presence and per-task edit locks, e-mail delivery for invitations, and
richer reporting. The concurrency contract today is honest: optimistic updates on
top of idempotent sync, with server-enforced roles.

## License

Business Source License 1.1 — free for non-commercial use, internal business
use and self-hosted deployments; commercial exploitation requires a separate
agreement. Converts to Apache 2.0 on 2032-04-26. See [LICENSE](LICENSE).
