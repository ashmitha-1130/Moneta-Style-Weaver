# Integration verification

## Current local evidence

Windows, Node 22.22.2, Next.js 15.5.31, CPython 3.12.16, Playwright 1.66.1 and installed Chrome in headless mode. The Windows Python launcher found no registered runtime. A project .venv used the bundled Python with inherited runtime libraries and isolated package additions. Its base path was refreshed after a runtime update. The host reported Intel64 family 6 model 140 stepping 1 with eight logical processors.

| Check | Result and scope |
| --- | --- |
| Baseline npm test | 7/7 passed before changes |
| npm test | 20/20 passed including legacy cases, multiline CSV, malformed reports, ambiguous roots, actual inflation bounds, invalid paths, link flags, CRC, missing versus zero, cleanup, service guard, lifecycle and archive tampering |
| python tests/test_adapter.py | 6/6 passed. Includes original model LF hash, path ownership, input/config rejection, pandas preflight and allowlisted output |
| npm run build | Optimized production build passed. Tested on 127.0.0.1 with the Next production server |
| npm audit --omit=dev --audit-level=high | Initial PostCSS advisory chain resolved using a targeted override to 8.5.35. Zero known vulnerabilities reported on recheck. No major framework upgrade |
| python tests/local.py | Passed offline worker import, malformed archive recovery, 128 MiB limit, JSON fallback format and CSV input, exact browser-saved ZIP, focus restoration, palette and cluster filters, range selection, audit search and console checks |
| python tests/local.py --full | Passed actual Python child, refresh reconnect, automatic import, sample images, six swatches, historical periods, two PARTIAL checks, browser save, hash and inventory verification, reload from history, mobile navigation and identical per-run download after restarting Node |
| python tests/lifecycle.py | Passed real missing interpreter, previous success recovery, duplicate POST rejection and confirmed cancellation. Simulated a temporary polling failure followed by completion during manual import. No stale download replaced that import |
| git diff --check | Passed. Git reported configured LF/CRLF conversion warnings |

### Evidence and interpretation

* The [baseline record](../docs/PLAN.md) gives raw and normalized SHA-256. The final working file has the same raw SHA-256 and the same Git blob as HEAD. The CRLF and LF digests are intentionally different.
* The generated catalogue ZIP was 4,369,453 bytes with 1,000 synthetic images and seeded vectors. One successful catalogue run produced a 134,572-byte output in 20.084 seconds between the service timestamps, including startup and verification. Its retained cutoff was 2014 and its annual target was 2015. These measure software behavior only. The cached run does not time fresh CLIP inference.
* The offline test used a nested 75,436-byte synthetic ZIP with 30,000 cleaned rows. One observed import took 273 ms from file selection to the visible synthetic label, including a screenshot. Chrome reported 9,667,933 bytes of JS heap at that point. This single snapshot excludes other processes, may exclude worker memory and is not a peak or a performance guarantee.
* The browser recorded empty, overview, palettes, trends and audit layouts at 360, 390, 768, 1024 and 1440 CSS pixels. Assertions found no page-width overflow. Representative screenshots including import progress, malformed, running, successful and failed states were inspected. Screenshots and the byte-comparison file stay in ignored tests/artifacts/.
* Initial checks caught a Windows hard-link permission problem, focus restoration failure, empty POST stream handling, blocking cancellation pipe, pandas 3.0.1 bootstrap reindexing failure and a missing site icon. The corrected implementation uses directory leases, explicit focus handling, body inspection, nonblocking pipe checks on Windows, pandas 2.3.3 and a local icon. A previous interrupted job was recovered without deleting files.

### Reproduce

Run in a disposable local checkout with a working cached Python environment from the [README](../README.md). The browser tests start and stop a server on 127.0.0.1 port 3197. They create synthetic and failed job history in runs/. Leave the port free and avoid concurrent local jobs. The fixture generator writes tests/synthetic-test.zip only when missing in the test launcher. Set CHROMIUM_PATH to an installed compatible browser or install Playwright Chromium separately.

```powershell
npm.cmd test
npm.cmd run build
.\.venv\Scripts\python.exe tests/test_adapter.py
.\.venv\Scripts\python.exe -m pip install playwright==1.66.1
$env:CHROMIUM_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
.\.venv\Scripts\python.exe tests/local.py
.\.venv\Scripts\python.exe tests/local.py --full
.\.venv\Scripts\python.exe tests/lifecycle.py
```

The existing installed JS packages were reused with a scoped lockfile update. A clean npm ci, standalone Python environment from scratch, other operating systems, screen-reader testing, genuine Colab exports, fresh inference, real social archives, data rights, scientific accuracy, public deployment and exhaustive security review were not verified. No real catalogue or ML weights were downloaded.

## Historical evidence before this roadmap

- Production Next.js optimized build: passed.
- Original Python model SHA-256: bba9e7dc2f11be2cc2fb219a9fa93d688f6f4adb09762a40c849c3096a210137 (identical to source).
- Real POST /api/model and child process on a synthetic, cached 1,000-record test catalogue: passed.
- Status polling, forecast generation, six palette records, cluster summary, evaluation, two honest PARTIAL constraint rows: passed.
- GET /api/model?download=1: valid ZIP; verified CSV contents and archive integrity; original raw source folders excluded.
- Chromium browser interaction: passed run dialog, automatic output import, KPI values, palette cards, example images, navigation, trend year and cluster filtering, constraint status, re-import, mobile menu and layout (390px), malformed ZIP rejection, and no page errors.
- Export button initiated browser download with a ZIP filename. Test Chromium canceled the local disk save; the API archive bytes were retrieved and verified instead. Normal desktop browser saving should be checked on the presentation machine.
- Desktop and mobile screenshots inspected; no overflow observed. 
- Dataset fixture consisted of synthetic images and vectors solely for software verification. Fresh CLIP inference and actual hybrid social posts were not tested here. Do not interpret any test numbers as genuine fashion trends.
