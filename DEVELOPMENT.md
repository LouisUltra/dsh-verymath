# Development and validation

Requires Node.js `24.22.1+` (verified on 24.22.2). Development dependencies pin
DSH `0.2.2-rc.3`, the runtime bundled with EduWork 0.4.14; the peer range also
covers `0.2.1-rc.5`, `0.2.2-rc.1` and later `0.2.x`.

```sh
npm ci
npm run check
```

`lib/` and `node_modules/` are generated and not committed. Installation uses the
built `lib/` tree.

## What `npm run check` covers

The command runs type checking, a production build, **185 Vitest tests** in 14
files, and **16 runtime probe checks**. The probe mounts the real
`ctx.verymath` service, tool registry, skill registry and native executor. It
executes the tools against a synthetic workspace, including glossary alias
creation, correction by `term_id`, whole-batch rollback, path-alias cache
invalidation, concurrent writes, and batch paper-graph merging. It does not call
a remote model or require network access.

## Upstream glossary suite

When the sibling upstream clone exists, run its 19 Python tests with:

```sh
npm run test:upstream
```

This command expects `research/AI4Math-MathTool/` next to the plugin's parent
directory. The upstream tests load scripts relative to their own test file, so
this gate verifies upstream behaviour, not the bundled copies. The default
`npm run check` separately executes the bundled build script; the vendored
scripts are tracked against their upstream commit in `UPSTREAM.json`.

## Not covered

Python, SageMath, TeX Live, Lean/elan and MATLAB are installed by the user and
are not bundled. Tests prove probe and fallback behaviour, not arbitrary
execution inside those environments. Real-model task chains are outside
`npm run check` and are recorded in [`docs/capability-examples.md`](docs/capability-examples.md).
Windows is not exercised by CI.

## Package contents

`package.json` `files` controls the tarball: `lib`, `skills`,
`docs/capability-examples.md`, `docs/examples`, `cordis.patch.yml`, both
READMEs, this guide, `NOTICE.md`, `UPSTREAM.json`, and `CHANGELOG.md`. Source and
test files are excluded. Verify a release candidate with:

```sh
npm pack --dry-run --json
```

The dry run must still contain `lib/index.js`, `lib/client.js`,
`cordis.patch.yml`, all 16 `skills/*/SKILL.md` files, and the documentation
listed above. The current `0.7.2` candidate is 279 entries; both the production
and full development dependency trees audit clean with DSH `0.2.2-rc.3`.
