# Local release checklist

## Changes by phase

| Phase | Main files | What changed |
| --- | --- | --- |
| 0 | [PLAN.md](PLAN.md) | Original checksums, working-tree context, risks and validation plan |
| 1 | app/results.mjs, app/import.worker.js, lib/results/, tests/results.test.mjs | Stream-bounded ZIP reading, CSV/JSON validation, typed selectors and preview cleanup. The existing three-image fallback check now uses a valid JPEG. |
| 2 | app/api/model/, lib/server/, next.config.mjs, tests/model.test.mjs | Loopback checks, private child pipe, bounded logs, exclusive lease, durable status, cancellation, preflight and verified download streams |
| 3 | app/page.js, app/layout.js, app/workspace.css, app/icon.svg, components/, hooks/ | Editorial shell over existing responsive styles. Import generations, polling, focus handling, new explorer filters, chart and table controls. |
| 4 | model/run_model.py, model/safe_io.py, requirements*.txt, tests/make_fixture.py, tests/test_adapter.py | Validated inputs, image opt-in, synthetic labeling, manifest inventory, atomic output and tested dependency pins |
| 5 | package*.json, .env.example, .gitignore, README.md, docs/, tests/*.py, tests/TEST_REPORT.md | Scoped PostCSS override, reproducible tests, local setup, contracts, limitations and evidence |

## Before distributing a local build

- [ ] Compare model/style_weaver.py against the original Git blob and normalized hash. Review local changes and branch divergence before any merge.
- [ ] Install from the lockfile in a clean checkout. Run Node and adapter tests, build, and start the production server on loopback.
- [ ] Run the three [browser checks](../tests/TEST_REPORT.md). Review desktop and mobile screenshots, keyboard navigation, exact ZIP bytes, missing-data states and real interruption handling.
- [ ] Recheck dependency advisories and review Python dependencies for the intended operating system and optional hardware. The tested cached environment does not validate fresh inference.
- [ ] Use a genuine, authorized Colab export to confirm schema, source statements, dates, period coverage and audit rows. Review image licences and privacy independently.
- [ ] Exclude .env.local, raw inputs, .venv, node_modules, .next, runs, test artifacts, screenshots, caches, credentials and weights. Package source and lockfiles only. No raw-data bundle or deployment is included.
- [ ] Keep the model API private. No public endpoint, automated retention policy or destructive cleanup has been enabled.

## Deferred work

Phase 6 requires separate approval. Compare runs only with matched periods, data mode, metrics and model versions. For research, first inspect temporal leakage and label bias on authorized dated data, then evaluate separately versioned seasonal or alternative models against the same chronological holdouts. Capture actual hardware and separate cached and fresh timings. Shared deployment would require explicit ownership, authentication, access control, resource isolation, privacy review and operational support.
