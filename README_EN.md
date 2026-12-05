# dsh-verymath

**English** | [简体中文](README.md)

<p align="center"><strong>Community plugin bringing VeryMath math-research capabilities to DSH / EduWork.</strong><br><sub>Bilingual math glossary · structured paper reading · skills + tools in one package</sub></p>

`@louisultra/dsh-verymath` packages the VeryMath AI4Math skills and tools as a [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) plugin for [EduWork](https://github.com/ECNU/EduWork) and other DSH 0.2.x hosts. It addresses the first-phase scenarios of [ECNU/EduWork#152](https://github.com/ECNU/EduWork/issues/152).

> **Migration notice (recommended: switch to [`@eduwork/dsh-verymath`](https://www.npmjs.com/package/@eduwork/dsh-verymath))**:
> The VeryMath math-research plugin has been officially adopted by [`ECNU/EduWork`](https://github.com/ECNU/EduWork) and published as **`@eduwork/dsh-verymath`** (preserving all 10 official VeryMath repositories with 30 top-level skills, the bundled Sage reference corpus, persistent selective skill loading, and host process sandboxing). It ships preinstalled (opt-in) in [EduWork 0.4.15+](https://github.com/ECNU/EduWork/releases/tag/v0.4.15) ([PR #301](https://github.com/ECNU/EduWork/pull/301) / [PR #395](https://github.com/ECNU/EduWork/pull/395)).
> - **EduWork 0.4.15+ users**: No manual install needed — enable VeryMath under **Plugins → EduWork extensions**. If you previously installed this community package, remove it first to avoid duplicate registration: `dsh plugin --profile <your-profile> remove @louisultra/dsh-verymath`.
> - **Standalone DSH 0.2.x users**: Switch to the official package:
>   ```sh
>   dsh plugin --profile <your-profile> remove @louisultra/dsh-verymath
>   dsh plugin --profile <your-profile> add @eduwork/dsh-verymath
>   ```
> - **Repository status**: Archived / maintenance-only. The lightweight, pure-MIT 16-skill package `@louisultra/dsh-verymath@0.7.2` remains available on npm; ongoing development lives in [`ECNU/EduWork/packages/dsh-verymath`](https://github.com/ECNU/EduWork/tree/main/packages/dsh-verymath).

## Quick start

Once installed, say either of these in EduWork or any DSH 0.2.x host to see the capabilities directly:

**1. Turn a CSV into a queryable bilingual glossary** (needs local `python3` + `PyYAML`. `verymath_python_check` only confirms that `python3` is available; without `PyYAML` the script fails with `No module named 'yaml'`, which `pip install PyYAML` fixes)

```text
从 source.csv 构建一份中英数学术语表，输出 glossary/glossary.json；
然后查「同调」对应的英文。
```

You get a contract-conforming `glossary/glossary.json` (sorted entries, unique `term_id`, contiguous `idx`) and the lookup `同调 → homology`.
Sample input: [`docs/examples/source.csv`](docs/examples/source.csv).

**2. Read a math preprint and see which lemmas the main theorem depends on** (pure file work — no Python, no network)

```text
帮我读 papers/maynard/fulltext.txt（arXiv 1311.4600）的第 1 节，
把里面的定义提取成结构 JSON 并用工具校验。
```

Then ask "draw the dependency graph of Theorem 1.2 and mark each node's source location" to get the theorem dependency graph.
The repo does not redistribute paper full texts (third-party license); follow [`docs/examples/README.md`](docs/examples/README.md) to download and convert one yourself.

Per-capability detail for the remaining 12 (OCR post-review, QP, MILP, Lean, Sage doc lookup, MATLAB, Beamer, ...) — who uses it, what to say, what input is needed, what you get, run conditions and recorded runs — is in [`docs/capability-examples.md`](docs/capability-examples.md).

## Interface

The plugin ships a browser half: a **「VeryMath 数学科研」 entry in the left sidebar** opening a four-tab interactive panel:
- **Environment** — concurrently probes the local toolchain (Python 3, PyYAML, `latexmk`, `xelatex`, OSQP, SageMath, Lean 4) with copyable install hints and a Markdown report export;
- **Glossary** — browses, searches, adds, edits (by `term_id`), and deletes terms atomically while sharing write locks and cache invalidation with chat tools, plus a coverage-gap checklist;
- **Paper graph** — renders interactive clickable SVG theorem dependency graphs from `*_structure.json` artifacts with node statements, in/out degrees, hubs, and immediate relations;
- **Skills** — lists the 16 bundled skills and their descriptions.

The entry registers on the host's `sidebar.panellist` list slot and the panel on the layout's `main` keyed slot under the same id, so both DSH web and the EduWork desktop show it. Hosts without the client-plugin mechanism simply skip this half; tools and skills are unaffected.

## What it provides

**Model-facing tools** (available right after install; the Agent calls them automatically):

| Tool | Purpose |
| --- | --- |
| `verymath_glossary_query` | Query a bilingual (English-Chinese) math glossary JSON: exact, prefix, substring, term_id, and subfield matching; returns examples and supports subfield disambiguation. |
| `verymath_glossary_build` | Run the upstream `math-glossary` Python scripts to build or extend a glossary from CSV/TSV/JSON/YAML. |
| `verymath_glossary_upsert` | Save terms while reading/translating: maintains contract invariants (term_id, ordering, contiguous idx) automatically — no hand-editing of glossary.json. A second translation of the same English term is stored as an `en__N` alias row (the existing translation is kept); pass `term_id` to correct one specific row. |
| `verymath_python_check` | Check local Python 3 availability and surface installation hints. |
| `verymath_paper_validate` | Validate `math-paper-reading` `<slug>_structure.json` artifacts (entity kinds, dependency integrity). |
| `verymath_paper_graph` | Paper dependency-graph engine: batch merging, `cited_by` reconstruction, `shared_node` hubs, cycle detection, both reading directions, `focus` transitive closure, Mermaid rendering (auto-degrades above 40 entities). |
| `verymath_ocr_scan` | OCR Markdown error-candidate locator (22 rule categories: glued operators, font misreads, dollar imbalance, environment mismatches; candidates only, for the after-ocr review protocol; needs Python). |
| `verymath_osqp_check` / `verymath_osqp_solve` | OSQP stack probe (major-version gate >=1,<2) / JSON-contract QP solving with 11-state status gates and independent KKT/certificate verification (needs the osqp Python stack). |
| `verymath_lean_detect_sorry` | Scans Lean files for sorry/admit/axiom — **no Lean toolchain needed** (requires local Python 3; the script ships with the package), a patch acceptance gate. |
| `verymath_research_gate` | Three-gate validation for research workspaces (goal approval / workstream completion / final render): mandatory report.md sections, independent-reviewer rule, blocking-review resolution — pure file-contract validation. |
| `verymath_sage_check` / `verymath_sage_search` | SageMath docs-corpus + binary probe / anti-hallucination API lookup across 3196 official docs. The corpus comes from the official SageMath Sphinx reference manual (10.9.beta9, CC BY-SA 3.0), defaults to `~/.verymath/sagemath-corpus` (override with `VERYMATH_SAGE_CORPUS`); documentation lookup only — **no Sage code execution**. The GPLv3 Sagemath-skill body is not bundled; lookup and scoring are a clean-room TypeScript re-implementation. |
| `verymath_beamer_check` | TeX toolchain probe for math-beamer compiles: latexmk, xelatex (needed by Chinese/bilingual templates), forest/ctex packages (located via kpsewhich); installs nothing, surfaces an install hint and deliver-.tex-only guidance when pieces are missing. |

**Bundled skills** (registered in the DSH skill catalog; model- and user-invocable):

| Skill | Purpose | Upstream |
| --- | --- | --- |
| `math-glossary` | Full workflow to build, maintain, and query bilingual glossaries from PDFs, dictionaries, and tables. | [AI4Math-MathTool](https://github.com/VeryMath/AI4Math-MathTool) `math-glossary` v0.1.0 |
| `math-paper-reading` | Structured extraction, theorem-dependency analysis, deep reading, literature search, reference management. | [AI4Math-Paper-Reading](https://github.com/VeryMath/AI4Math-Paper-Reading) v4.2 |
| `graph-theory-paper-reading` | Six-dimension deep reading of graph-theory papers with proof-tree LaTeX reports. | [AI4Math-Paper-Reading](https://github.com/VeryMath/AI4Math-Paper-Reading) |
| `after-ocr` | Whole-document review and repair discipline for formula-dense OCR Markdown. | [AI4Math-Paper-Reading](https://github.com/VeryMath/AI4Math-Paper-Reading) |
| `paper-writing` | Source-grounded mathematical paper writing: skeletons, claim-evidence ledgers, obligation audits, notation consistency. | [AI4Math-Writing](https://github.com/VeryMath/AI4Math-Writing) |
| `discover-math-problems` | Math-problem discovery: from vague background to problem menus, conjecture lattices, and work orders. | [AI4Math-Auto-Research](https://github.com/VeryMath/AI4Math-Auto-Research) |
| `proof-blueprint-review` | Proof blueprint generation with verifier-style review (generator/verifier role separation). | [AI4Math-Auto-Research](https://github.com/VeryMath/AI4Math-Auto-Research) |
| `open-problem-research-pipeline` | Open-problem workflow: literature search → method analysis → proof framework → report. | [AI4Math-Auto-Research](https://github.com/VeryMath/AI4Math-Auto-Research) |
| `least-squares` | Least-squares fitting and parameter estimation (OLS/WLS/regularized/nonlinear/Bayesian, 12-tier degradation). | [AI4Math-Computational-Mathematics](https://github.com/VeryMath/AI4Math-Computational-Mathematics) |
| `invariant-computation` | Routing and evidence reporting for algebraic/topological/geometric invariant computation (approval-gated installs). | [AI4Math-Computational-Mathematics](https://github.com/VeryMath/AI4Math-Computational-Mathematics) |
| `mixed-integer-programming` | MILP modeling and solving: tested knapsack/assignment examples (PuLP+CBC) + restored upstream LP examples. | [AI4Math-Optimization](https://github.com/VeryMath/AI4Math-Optimization) (broken examples repaired) |
| `osqp-solver` | Convex QP solving and verification: status gate, independent KKT check and infeasibility certificates (needs the osqp Python stack). | [AI4Math-Optimization](https://github.com/VeryMath/AI4Math-Optimization) |
| `matlab-runner` | MATLAB execution routing/safety/reporting layer — drives local MATLAB via the official MathWorks MCP server (requires user-installed MATLAB + license). | [AI4Math-MathTool](https://github.com/VeryMath/AI4Math-MathTool) |
| `math-beamer` | Mathematical Beamer slide decks: 23 template packs (bilingual, per-field), 4-gate guided workflow, slide-source-ledger provenance. | [AI4Math-Writing](https://github.com/VeryMath/AI4Math-Writing) |
| `lean-formalization` | Lean 4 formalization, proof repair, sorry completion, and patch review (coding-agent-first; the GB-scale toolchain stays on the user machine). | [AI4Math-Lean-Agents](https://github.com/VeryMath/AI4Math-Lean-Agents) |
| `lean-setup` | Lean/elan/lake/mathlib workspace detection, install guidance, and two-level readiness reporting. | [AI4Math-Lean-Agents](https://github.com/VeryMath/AI4Math-Lean-Agents) |

> Deferred (rationale and upgrade paths in [`docs/integration-matrix.md`](https://github.com/LouisUltra/dsh-verymath/blob/main/docs/integration-matrix.md), repository research material that is not shipped in the npm package): Sagemath-skill skill body (GPLv3; route-a
> clean-room TS lookup shipped, corpus distributed separately), paper-to-skill chain (MinerU cloud-API privacy; local mineru optional), agent-laboratory-workflow (external LLM API + heavy deploy),
> scientific-computing-reproduction (Codex ecosystem coupling; zero-dep scripts extractable on demand),
> co-mathematician (standalone app; concepts only), textbook-copilot (Apache-2.0 standalone app).

Skills carry the methodology; tools carry deterministic execution. The plugin cooperates naturally with DSH sessions, workspaces, sandboxing, and other plugins such as `literature` (e.g. fetch full text with `literature_fulltext`, then analyze it with `math-paper-reading`).

## Installation and usage

Requires Node.js `24.22.1+` and DSH `0.2.x`: development dependencies and the runtime probe pin `0.2.2-rc.3`, the version bundled with EduWork 0.4.14, while the peer range also covers `0.2.1-rc.5`, `0.2.2-rc.1` and later `0.2.x`. The runtime probe detects whether the host mounted a tool executor and adapts to the 0.2.1 single-call and 0.2.2 batch interfaces accordingly.

Python is resolved once per runtime through the plugin setting, `DSH_OFFICE_PYTHON`, PATH and the common conda/Homebrew directories. The tools and the panel receive the same absolute interpreter path, including when a desktop app starts without a login-shell PATH.

```sh
dsh plugin --profile <your-profile> add @louisultra/dsh-verymath
```

Or build from source:

```sh
git clone https://github.com/LouisUltra/dsh-verymath.git
cd dsh-verymath
npm install && npm run check && npm pack
dsh plugin --profile <your-profile> add ./louisultra-dsh-verymath-<version>.tgz
```

Then just ask in a session, e.g. "look up the Chinese term for manifold" or "read the structure of this paper". Artifacts (`glossary.json`, `<slug>_structure.json`, structure reports) are written into the current session workspace.

### Dependencies

- **Query and paper validation**: no external dependencies.
- **Glossary build/export** (`verymath_glossary_build`): requires a local Python 3 plus the upstream script dependencies (`PyYAML`; Excel export additionally needs `openpyxl`, the web UI needs `Flask`). `verymath_python_check` only confirms that `python3` is available; a missing upstream dependency surfaces as a script error (for example `No module named 'yaml'`), so install what you need with `pip install PyYAML openpyxl Flask`. The plugin does not bundle Python.
- **Platforms**: verified on macOS (Apple Silicon), including the DSH CLI sandbox, the EduWork 0.4.13 desktop app and the DSH `0.2.2-rc.3` toolchain. Windows is not yet tested: interpreters are resolved through PATH and the common conda directories, and external binaries through PATH and PATHEXT rather than a macOS-only path, but neither has been exercised on Windows. Feedback welcome.

## Continuous integration

`.github/workflows/check.yml` runs `typecheck → build → test → runtime probe` on every push and pull request (GitHub Actions, Node 24).

## Developing from source

```sh
npm run typecheck     # tsc --noEmit
npm run build         # tsc → lib/
npm test              # vitest synthetic tests (no network)
npm run test:runtime  # real DSH API probe (synthetic data, no model calls)
npm run check         # all of the above
npm run test:upstream # upstream math-glossary offline suite (requires sibling research/AI4Math-MathTool clone)
```

See [`DEVELOPMENT.md`](DEVELOPMENT.md) for the full build, probe, upstream-test
and packaging notes.

## License and provenance

This package is MIT licensed (`LICENSE`). Skill content and Python scripts are adapted from VeryMath's MIT projects; the adapted commits and paths are recorded in `UPSTREAM.json`, with attribution details in `NOTICE.md`. Thanks to the VeryMath team and upstream contributors.

## Differences from upstream VeryMath

- **Paper dependency graph as a tool**: upstream `skill_base`/`skill_pathway_proof` explicitly forbid model-side manual graph traversal but ship no merge/topology scripts (the model regenerates one each time). This plugin implements a deterministic TypeScript engine (`verymath_paper_graph`); the paper-reading critical path no longer requires Python.
- **Glossary read/write loop**: `verymath_glossary_upsert` maintains the upstream contract invariants (term_id derivation, `en__N` alias rows, ordering, contiguous idx) that upstream leaves to hand-edits. Multiple translations of one English term stay as separate rows; corrections name the row by `term_id`.
- **Disambiguation**: queries return examples and support subfield filtering, implementing the upstream usage-guide strategies that could not execute in DSH before.
- **Validation scope**: this plugin performs structural validation (dependency integrity, cycles, dangling/isolated nodes) and does not verify mathematical proof correctness — consistent with the upstream `skill_base` capability boundary.

## Known limitations

- MDX dictionaries, OCR scans, and the web management UI follow the skill workflow (shell) and are not exposed as plugin tools.
- Glossary build/export still requires Python (query, upsert, and the paper-graph engine do not).
- Upstream remains under active development; the adapted upstream versions are recorded in `UPSTREAM.json`.
