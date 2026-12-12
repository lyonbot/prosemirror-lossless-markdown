# Agent guide

Read [`DEVELOPMENT.md`](DEVELOPMENT.md) first (commands, layout, conventions) and `docs/status-and-follow-ups.md`.

- Run `pnpm test` and `pnpm typecheck` before pushing; the playground and site have their own `typecheck`.
- A user-visible change to `packages/*` ships with a changeset (`pnpm changeset`).
- **PR assets** (screenshots, recordings, anything that only illustrates a pull request) go in `docs/pr-assets/`, nowhere else, and are linked from the PR description. The release workflow's "version packages" PR deletes that folder when a version is published, so never reference those files from docs, code or tests.
