# Style Weaver

A fashion trend-analysis and colour-palette forecasting prototype with a Next.js dashboard for merchandising managers and fashion trend forecasters.

![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-15.5.31-000000?logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React-19.1.1-61DAFB?logo=react&logoColor=black)
![Status](https://img.shields.io/badge/Status-Hackathon%20Prototype-amber)

<!-- TODO: Add license badge after adding a LICENSE file. -->

## Table of contents

- [Overview / Why](#overview--why)
- [Prerequisites](#prerequisites)
- [Installation / Setup](#installation--setup)
- [Project structure](#project-structure)
- [Usage / Quick start](#usage--quick-start)
- [Configuration](#configuration)
- [Data format](#data-format)
- [Screenshots / output samples](#screenshots--output-samples)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [License](#license)
- [Acknowledgements / Authors](#acknowledgements--authors)

## Overview / Why

Fashion brands must choose colours and styles before a season begins, but manually reviewing thousands of products or posts is slow, inconsistent, and often too late. Style Weaver turns fashion images and paired text into multimodal CLIP embeddings, compresses them with PCA, clusters looks with K-Means (silhouette-selected `K` in `2..12`), forecasts cluster shares linearly across time windows, and translates those forecasts into a ranked six-colour palette with plain-language explanations and an evaluation/constraint audit. The Next.js dashboard lets non-programmers inspect colours, example looks, trends, backtests, and audit statuses without reading Python.

> **Honest scope & limitations:** The demonstrated run is a **catalogue-only prototype** using annual product years (`year`) and product metadata as proxies—not genuine social-media timestamps, captions, or hashtags. Hybrid mode requires genuine, authorized, dated social posts (`posts.csv` + images) spanning at least four consecutive complete quarters. The 1,000-record synthetic fixture is for **software testing only**, never fashion evidence. Reported palette `confidence_pct` is **conditional bootstrap selection stability** (100 within-period resamples with forecast weights held fixed), not a calibrated probability.

Related docs:
- Presentation guide: [Style_Weaver_Team_Presentation_Guide (1).pdf](./Style_Weaver_Team_Presentation_Guide%20(1).pdf) <!-- TODO: Commit the PDF or move it under docs/ so links work on GitHub. -->
- Integration test report: [tests/TEST_REPORT.md](tests/TEST_REPORT.md)

## Prerequisites

| Requirement | Version / Notes | Source |
|---|---|---|
| **Node.js** | `20+` (`22 LTS` recommended; tested locally on `v22.12.0`). Required for the dashboard. | Existing `README.md` |
| **Python** | `3.10+` (tested locally on `3.12.10`). **Not required** for import-only Colab ZIP viewing. | Existing `README.md` |
| **OS** | Windows, macOS, or Linux (PowerShell and POSIX commands shown below). | `app/api/model/route.js`, existing `README.md` |
| **GPU / CPU** | CUDA GPU optional and strongly recommended for fresh CLIP inference (`torch.cuda.is_available()`). CPU runs work but are much slower. | `model/style_weaver.py` |
| **Disk space** | Several GB recommended for fresh runs (raw Kaggle dataset download, CLIP weights `openai/clip-vit-base-patch32`, Hugging Face/Kaggle caches, and `runs/`). Import-only mode needs minimal disk space. | Presentation guide |

### Python libraries (`requirements.txt`)

- `numpy`, `pandas`, `Pillow`, `scikit-learn`, `threadpoolctl`, `matplotlib`, `joblib`
- `imagehash`, `opencv-python-headless` (near-duplicate perceptual hashing & blur check)
- `kagglehub` (raw catalogue fallback download when no cached ZIP is provided)
- `torch`, `transformers>=4.45,<5` (pretrained CLIP inference)
- Optional (browser smoke test only): `playwright` + Chromium

### Node.js packages (`package.json`)

- `next@15.5.31`, `react@19.1.1`, `react-dom@19.1.1`, `jszip@3.10.1`, `lucide-react@0.468.0`

## Installation / Setup

```bash
git clone https://github.com/ashmitha-1130/Moneta-Style-Weaver.git
cd Moneta-Style-Weaver
```

Install dashboard dependencies:

```bash
npm ci
```

Install Python dependencies (only needed if running the model locally or running tests):

```bash
python -m pip install -r requirements.txt
```

Optional — prepare `inputs/` for local model runs (`.gitignore` excludes `inputs/*.zip`):

- Place your cached catalogue archive at `inputs/Style_Weaver_Final.zip` (containing `cleaned_styles.csv`, images, and optionally `clip_features.npy`—see [Data format](#data-format)).
  - If absent, `model/style_weaver.py` attempts to download `paramaggarwal/fashion-product-images-small` via `kagglehub`.
- Optional (hybrid mode): place a genuine, authorized, dated archive at `inputs/fashion_posts.zip` containing `posts.csv` and its matching images, and set the source/rights/privacy env vars in [Configuration](#configuration).

<!-- TODO: Confirm whether a Python venv/lockfile (e.g. pyproject.toml or pinned versions) is desired for reproducible installs. -->

## Project structure

```text
Moneta-Style-Weaver/
├── app/
│   ├── api/model/route.js   # Local API: POST starts run_model.py, GET polls status/logs, GET ?download=1 serves ZIP
│   ├── globals.css          # Responsive dashboard styling and tokens
│   ├── layout.js            # Root Next.js layout and metadata
│   └── page.js              # Dashboard UI (Overview, Palettes, Trends, Model audit, ZIP loader, Run dialog)
├── inputs/                  # Drop zone for Style_Weaver_Final.zip and optional fashion_posts.zip (gitignored)
├── model/
│   ├── run_model.py         # Adapter reading SW_* env vars, setting paths, running pipeline, zipping results
│   └── style_weaver.py      # Full ML pipeline: cleaning, CLIP, PCA, K-Means, forecasting, palette, backtest, audit
├── tests/
│   ├── make_fixture.py      # Generates 1,000-record synthetic ZIP for software testing only
│   ├── smoke.py             # Playwright end-to-end browser integration test
│   └── TEST_REPORT.md       # Recorded integration test results (synthetic fixture)
├── next.config.mjs          # Next.js config (poweredByHeader: false, experimental.cpus: 2)
├── package.json             # Node scripts (dev/build/start bound to 127.0.0.1) and JS dependencies
├── package-lock.json        # Locked npm dependency tree
├── requirements.txt         # Python ML pipeline dependencies
├── .gitignore               # Ignores node_modules/, .next/, runs/, inputs/*.zip, __pycache__/, .env*
└── README.md
```

Runtime-only directory (gitignored): `runs/<job-id>/` stores each local run's `results/` folder and `Style_Weaver_Results.zip`.

## Usage / Quick start

### a) Load pre-computed Colab results ZIP (import-only, no Python needed)

1. In Colab, after all model cells finish, export the model results directory (`OUTPUT_DIR`, **not** the raw dataset or code ZIP):

   ```python
   import shutil
   from google.colab import files

   output_zip = shutil.make_archive(
       "/content/Style_Weaver_Model_Results",
       "zip",
       root_dir=str(OUTPUT_DIR),
   )
   files.download(output_zip)
   ```

2. Start the dashboard:

   ```bash
   npm ci
   npm run dev
   ```

3. Open `http://localhost:3000` (binds to `127.0.0.1:3000`).
4. Click **Load results**, select your results ZIP, and inspect **Overview**, **Palettes**, **Trends**, and **Model audit**. Click **Export results** to download the loaded archive.

> Note: The UI renders actual exported report fields only; it never retrains or fabricates forecasts.

### b) Run the model locally from the dashboard ("Run model")

This is a **local single-user development app**. Do not expose `/api/model` publicly.

1. Ensure Python dependencies are installed (`python -m pip install -r requirements.txt`) and inputs are placed in `inputs/` (or allow KaggleHub download).
2. Set any required environment variables (see [Configuration](#configuration)), then start the server:

   ```bash
   npm run dev
   # or production build:
   npm run build
   npm start
   ```

3. Open `http://localhost:3000`, click **Run model → Start Python pipeline**.
4. The backend spawns `model/run_model.py <runs/<uuid>>`, streams logs via `GET /api/model`, zips results to `runs/<uuid>/Style_Weaver_Results.zip`, and auto-loads the archive when complete.
5. Direct archive download endpoint (useful if a browser blocks **Export results**): `http://localhost:3000/api/model?download=1`.

### c) Run the pipeline directly via Python

Recommended — use the adapter so paths match the repo layout and output is zipped:

```bash
python model/run_model.py runs/manual-run
```

Windows PowerShell example with explicit options:

```powershell
$env:SW_CATALOGUE_ZIP = "$PWD\inputs\Style_Weaver_Final.zip"
$env:SW_TARGET_SIZE = "1500"
$env:SW_USE_SOCIAL = "false"
python model/run_model.py runs/manual-run
```

Direct `python model/style_weaver.py` ignores `SW_*` environment variables and uses hard-coded Colab defaults (`ROOT = Path('/content')`, `TARGET_SIZE = 3000`, `OUTPUT_DIR = /content/style_weaver_results`).

### d) Software smoke test (synthetic fixture only)

```bash
python tests/make_fixture.py tests/synthetic-test.zip
```

Start the production server with the synthetic fixture:

```bash
# macOS / Linux
SW_CATALOGUE_ZIP="$PWD/tests/synthetic-test.zip" SW_USE_SOCIAL=false npm start
```

```powershell
# Windows PowerShell
$env:SW_CATALOGUE_ZIP = "$PWD\tests\synthetic-test.zip"
$env:SW_USE_SOCIAL = "false"
npm start
```

In a second terminal (requires `pip install playwright` and `python -m playwright install chromium`):

```bash
python tests/smoke.py
```

## Configuration

### Environment variables (`model/run_model.py` and `app/api/model/route.js`)

| Variable | Default | Used by | Purpose |
|---|---|---|---|
| `SW_PYTHON` | `python` | `app/api/model/route.js` | Python executable path used to spawn `model/run_model.py`. |
| `SW_CATALOGUE_ZIP` | `inputs/Style_Weaver_Final.zip` | `model/run_model.py` | Path to catalogue ZIP. If file does not exist, falls back to KaggleHub download. |
| `SW_SOCIAL_ZIP` | `inputs/fashion_posts.zip` | `model/run_model.py` | Path to optional genuine social-post ZIP. |
| `SW_TARGET_SIZE` | `1500` | `model/run_model.py` | Max retained images when running fresh cleaning (`clean_images`). `style_weaver.py` defaults to `3000` when invoked directly. |
| `SW_USE_SOCIAL` | `true` | `model/run_model.py` | Enables attempting to load `SW_SOCIAL_ZIP` (`true` / `false`, case-insensitive). Still falls back to catalogue-only if archive or attestations are missing. |
| `SW_CATALOGUE_RIGHTS` | `""` | `model/run_model.py` | Documented source licence/rights statement for catalogue data. |
| `SW_CATALOGUE_PRIVACY_REVIEWED` | `false` | `model/run_model.py` | Set `true` only after an actual human privacy review of catalogue data. |
| `SW_SOCIAL_SOURCE` | `""` | `model/run_model.py` | Documented source of the genuine social-post archive. |
| `SW_SOCIAL_RIGHTS` | `""` | `model/run_model.py` | Documented permissions/licence for social posts. |
| `SW_SOCIAL_PRIVACY_REVIEWED` | `false` | `model/run_model.py` | Set `true` only after an actual human privacy review of social posts. |

> **Rights & privacy attestation:** Never set `*_PRIVACY_REVIEWED=true` or fabricate `*_RIGHTS` strings just to turn Constraint 4 from `REVIEW` to `ATTESTED`. Automated regex stripping of emails, URLs, and `@mentions` does not guarantee all personal data is removed.

Example PowerShell configuration before starting the dashboard:

```powershell
$env:SW_CATALOGUE_RIGHTS = "Your verified source terms and licence"
$env:SW_CATALOGUE_PRIVACY_REVIEWED = "true"
$env:SW_SOCIAL_SOURCE = "Verified social source"
$env:SW_SOCIAL_RIGHTS = "Verified social permissions"
$env:SW_SOCIAL_PRIVACY_REVIEWED = "true"
npm run dev
```

Example bash/zsh configuration:

```bash
export SW_CATALOGUE_RIGHTS="Your verified source terms and licence"
export SW_CATALOGUE_PRIVACY_REVIEWED="true"
npm run dev
```

### Standard library cache variables (optional)

Style Weaver does not define custom cache env vars, but you can redirect third-party downloads off a full drive using standard upstream variables:

- `KAGGLEHUB_CACHE`: cache directory for `kagglehub` dataset downloads.
- `HF_HOME`: cache directory for Hugging Face / `transformers` CLIP model weights.

### Pipeline constants (`model/style_weaver.py`)

| Constant | Value | Notes |
|---|---|---|
| `MODEL` | `openai/clip-vit-base-patch32` | Pretrained CLIP checkpoint (512-d image + 512-d text concatenated and scaled by `1/sqrt(2)` → 1,024-d vector). |
| `MIN_WINDOW` | `30` | Minimum records per historical window (year or quarter). |
| `SEED` | `42` | Random seed for sampling, PCA, K-Means, and bootstrap. |
| `TARGET_SIZE` | `3000` | Default in `style_weaver.py` (overridden to `1500` by `run_model.py`). |
| `ROOT` / `OUTPUT_DIR` | `/content` / `/content/style_weaver_results` | Used only when running `model/style_weaver.py` directly. |
| `threadpool_limits` | `2` | Caps native BLAS/OpenMP threads during pipeline run. |
| `COLOURS` | 33 mapped names | Mapped to HEX (`Grey` and `Gray` both map to `#808080`). Records with unmapped `baseColour` are dropped before fitting. |
| `SPAM` | 12 tags | Excluded hashtags such as `#f4f`, `#l4l`, `#followme`, `#like4like`, `#sub4sub`, etc. |

### API endpoint security details (`app/api/model/route.js`)

- `POST /api/model`: rejects cross-origin requests (`403 Invalid origin.`), requires header `x-style-weaver: run` (`403 Missing run intent.`), and allows only one concurrent run (`409 A model run is already active.`).
- `GET /api/model`: returns `{ status, logs, error, hasResults }` (`logs` truncated to last 6,000 chars).
- `GET /api/model?download=1`: streams `Style_Weaver_Results.zip` once the run completes (`404` otherwise).

## Data format

### Inputs

| Input | Archive / File | Required columns & rules | Notes |
|---|---|---|---|
| **Raw catalogue** (fallback) | Kaggle `paramaggarwal/fashion-product-images-small` (`styles.csv` + `.jpg` files) | `id`, `year`, `baseColour`, `articleType`, `productDisplayName`, `masterCategory` (`Apparel`, `Footwear`, `Accessories`) | Runs full cleaning: EXIF transpose, RGB, min side `>= 40 px`, Laplacian blur variance `>= 15`, SHA-256 exact dedup, `phash` Hamming distance `> 3`, thumbnail `<= 384×384`. Needs `>= 1,000` valid records. |
| **Cached catalogue** | `inputs/Style_Weaver_Final.zip` (`cleaned_styles.csv`, images, optional `clip_features.npy`) | Unique `id`, `image_path`, `year`, `baseColour`, `articleType`, `productDisplayName`. If `clip_features.npy` is present: shape `(N, 1024)`, finite values, L2 norms `≈ 1.0 ± 0.02`. | Skips full blur/hash cleaning and validates readability + RGB JPEG save. If `clip_features.npy` is omitted, the current working copy of `model/style_weaver.py` runs fresh CLIP inference instead of failing. |
| **Real social posts** (hybrid mode) | `inputs/fashion_posts.zip` (`posts.csv` + relative image files) | `id`, `image_path`, `caption`, `hashtags`, `timestamp` (ISO `YYYY-MM-DD...`, converted to UTC) | Runs full cleaning. Needs `>= 1,000` cleaned posts with **both** usable caption and hashtags, plus `>= 4` consecutive complete quarters (all 3 months present, `>= 30` posts/quarter). Requires `SW_SOCIAL_SOURCE`, `SW_SOCIAL_RIGHTS`, and `SW_SOCIAL_PRIVACY_REVIEWED=true`. |
| **Synthetic test archive** | Generated by `tests/make_fixture.py` | 1,000 solid-colour `40×40` tiles + random L2-normalized `(1000, 1024)` vectors | **Software testing only.** Never cite as model accuracy or trend evidence. |

### Output reports

`model/run_model.py` archives all generated files under `runs/<uuid>/results/` (excluding internal `_`-prefixed extraction folders) into `Style_Weaver_Results.zip`.

| File | Key fields / contents | Shown in dashboard? |
|---|---|---|
| `predicted_palette.csv` / `.json` | `colour`, `hex_code`, `cluster`, `dominant_style`, `predicted_colour_share_pct`, `confidence_pct`, `trend_status`, `explanation` (required by ZIP loader) | Yes (Overview, Palettes) |
| `cluster_summary.csv` | `cluster`, `product_count`, `dominant_style`, `dominant_colour` | Yes (Palettes) |
| `catalogue_matches.csv` | `cluster`, `image_path`, `product_name`, `similarity` (top 3 nearest catalogue items per cluster) | Yes (Palettes photos) |
| `cluster_forecast.csv` | `cluster`, `current_share`, `predicted_share`, `historical_growth_pct`, `predicted_change_pp`, `status` (`Rising` > `+1 pp`, `Falling` < `-1 pp`, else `Steady`) | Yes (Palettes, Trends) |
| `historical_trends.csv` | Per-period cluster share (%) — annual in catalogue mode, quarterly in hybrid mode | Yes (Overview, Trends) |
| `monthly_trends.csv` | Per-month cluster share (%) — **hybrid mode only** | Yes (Overview, Trends toggle) |
| `monthly_growth_pp.csv` | Month-over-month percentage-point diff — **hybrid mode only** | Not rendered in UI |
| `evaluation_report.csv` | `palette_accuracy`, `baseline_accuracy`, `silhouette_score`, `selected_k`, `folds` | Yes (Overview, Model audit) |
| `backtest_folds.csv` | `test_period`, `palette_accuracy`, `baseline_accuracy`, `silhouette_score`, `predicted`, `actual` | Yes (Model audit) |
| `cluster_selection.csv` | Candidate `K` (`2..12`) and silhouette score | Yes (Model audit) |
| `cleaned_styles.csv` | Subset of `image_path`, `baseColour`, `articleType`, `pattern`, `texture`, `style`, `month`, `period_label`, `cluster`, `image_text_cosine` | Fallback image source |
| `constraint_audit.csv` | `constraint` (`1..10`), `status` (`PASS`, `PARTIAL`, `ATTESTED`, `REVIEW`), `evidence` | Yes (Overview donut, Model audit) |
| `compute_report.csv` | `runtime_minutes`, `catalogue_count`, `analysis_count`, `cached_catalogue`, `mode` (`catalogue` / `hybrid`) | Yes (Overview KPI, Model audit) |
| `data_quality_report.csv` | Retained analysis images, missing paths, duplicate retained paths, finite feature rows | Yes (Model audit) |
| `pipeline_execution_report.csv` | `stage`, `status` (`Completed` / `Failed`), `seconds`, optional `error` | Yes (Model audit) |
| `data_sources.txt` | Source URLs, rights strings, social source note, model URL | Yes (Model audit) |
| `catalogue_images_rejections.csv` / `social_images_rejections.csv` | `reason` per rejected image (only written during fresh `clean_images` runs) | Not rendered in UI |
| `pca_model.pkl`, `kmeans_model.pkl` | Fitted scikit-learn `PCA` and `KMeans` objects saved via `joblib` | Not rendered in UI |
| `trends.png`, `dashboard.html` | Static matplotlib chart and standalone HTML summary | Not rendered in UI |

Optional extra reports recognized by `app/page.js` if supplied in a Colab ZIP (not generated by the repo's `model/style_weaver.py`): `trend_summary.csv`, `final_benchmark_report.csv`, `seasonal_palettes.csv` (expects a `season` column + palette fields), `seasonal_forecasts.csv`, `seasonal_trends.csv`, `cluster_text_analysis.csv`.

## 🎥 Project Demo


https://github.com/user-attachments/assets/fd33a3b6-0584-4f64-ad75-9581fb5c93c4


## Reported benchmark & recorded run

- **Recorded dashboard run (`Style_Weaver_Results.zip` from `style_weaver_3000.zip`):** **2,912** images analysed, **6** style clusters (K-Means silhouette selection), **4.83 min** measured pipeline runtime, **6** forecast palette colours, and **7/10** constraints addressed.
- **Model performance (recorded run):** **66.7%** palette match (historical holdout), **66.7%** baseline match (previous period comparison), **0.1451** silhouette score (CLIP / PCA / K-Means).
- **Historical style trends (recorded run):** Cluster share tracked from **2010–2017** (2016 snapshot: Cluster 0 `37.9%`, Cluster 1 `39.7%`); evaluation table covers test periods **2013, 2015, 2016, and 2017**, with K-selection silhouette values logged for `K = 2..13`.
- **Presentation guide benchmark:** One user-reported fresh Colab catalogue run recorded **1,500** catalogue items, **4.24 min**, `K = 8`. Always verify fresh-run palette match, silhouette score, and constraint statuses from the exported `evaluation_report.csv` and audit table for the run you are presenting.

## Model & data audit notes (recorded run)

- **Catalogue caveat:** Catalogue-based historical forecast — real social timestamps were not supplied; selection stability uses conditional bootstrap frequency, not a calibrated probability of future trends.
- **Constraint verification highlights:**
  - `PASS`: Automated callable stages and logs; 4.83 min fresh inference run; K=6..8 max silhouette among K=2..12 with dense embeddings and efficient K-Means; annual catalogue proxy (no actual post dates); six or fewer mapped colours (3–6) with conditional bootstrap stability; chronological palette backtest vs baseline.
  - `PARTIAL`: Catalogue text and metadata-derived tags only; heuristic blur/hash/missing-text/spam checks with cached catalogue validation checks only where reused.
  - `REVIEW`: Verify source rights and personal details (operator attestation only).

## `predicted_palette.csv` format (illustrative only)

No genuine `predicted_palette.csv` is committed in the repository (`runs/` is gitignored). The snippet below illustrates the exact CSV schema emitted by `model/style_weaver.py` with placeholder values:

```csv
colour,hex_code,cluster,dominant_style,predicted_colour_share_pct,confidence_pct,trend_status,explanation
Blue,#2563EB,0,shirt,18.4,95,Rising,"shirt cluster 0: historical relative share change +40.0%; predicted..."```csv
colour,hex_code,cluster,dominant_style,predicted_colour_share_pct,confidence_pct,trend_status,explanation
Blue,#2563EB,0,shirt,18.4,95,Rising,"shirt cluster 0: historical relative share change +40.0%; predicted cluster share 10.0% to 14.0%."
```

## Troubleshooting

| Symptom / Error | Likely cause | Fix |
|---|---|---|
| `ModuleNotFoundError: kagglehub` | Python dependencies missing in the interpreter used by `/api/model`. | Install in that interpreter: `python -m pip install -r requirements.txt` (or set `SW_PYTHON` to your venv's Python). Verify with `python -c "import kagglehub"`. |
| `ENOSPC` / `Errno 28` | Low disk space during Kaggle download, CLIP weights, or Next.js build. | Free disk space or move the project to another drive; redirect `KAGGLEHUB_CACHE` and `HF_HOME`; stop the server and remove generated `.next/`. |
| `This ZIP has no predicted palette.` | Wrong ZIP uploaded (e.g. code archive or raw catalogue ZIP instead of results ZIP). | Upload the archive created from `OUTPUT_DIR` (or `runs/<uuid>/Style_Weaver_Results.zip`) containing `predicted_palette.csv` or `predicted_palette.json`. |
| `Only N valid ... records; at least 1000 required` / insufficient windows | Too many images rejected or fewer than 4 eligible years/quarters (`>= 30` records each; 3 months/quarter in hybrid). | Supply more valid records and complete consecutive historical windows; do not bypass validation. |
| `No social archive supplied; running catalogue-only.` | `inputs/fashion_posts.zip` missing or `SW_USE_SOCIAL=false`. | Expected fallback for catalogue-only mode. Add a genuine authorized archive and env vars for hybrid mode. |
| `Social archive present but source, permission or privacy review missing; not processed.` | `SW_SOCIAL_SOURCE`, `SW_SOCIAL_RIGHTS`, or `SW_SOCIAL_PRIVACY_REVIEWED=true` not set. | Provide genuine verified values only; never fabricate permissions to bypass the check. |
| `Export results` download blocked in browser | Browser sandbox or popup restriction blocked blob save. | Open `http://localhost:3000/api/model?download=1` directly after a local model run. |
| `403 Missing run intent.` / `409 A model run is already active.` | Direct `POST /api/model` call missing header or concurrent job running. | Include header `x-style-weaver: run` on same-origin requests; wait for the active run to finish before starting another. |



<!-- TODO: Confirm team branching, review, and formatting conventions. 
## Contributing
No formal contribution guide or CI pipeline is defined in the repository. Suggested workflow:

1. Branch from `main` (e.g. `feat/<topic>` or `fix/<topic>`).
2. Keep `model/style_weaver.py` algorithm changes honest and clearly documented—do not bypass data validation or hard-code audit statuses.
3. Run `npm run build` and the synthetic smoke test (`tests/make_fixture.py` + `tests/smoke.py`) before opening a pull request.
4. Keep datasets, model weights, generated `runs/`, and `inputs/*.zip` out of git.
-->
## License

<!-- TODO: Add a LICENSE file and confirm the project licence. -->

No `LICENSE` file currently exists in this repository. All rights remain unspecified until a licence is added. Verify third-party dataset and model licences separately before redistribution or commercial use.

## Acknowledgements / Authors

### Team

- Java.Lang.Us

### Data sources & model

- Hackathon catalogue repository: [PodarMoneta/CODECRUX-Round2](https://github.com/PodarMoneta/CODECRUX-Round2)
- Fashion catalogue dataset: [Fashion Product Images (Small) — Kaggle (`paramaggarwal/fashion-product-images-small`)](https://www.kaggle.com/datasets/paramaggarwal/fashion-product-images-small)
- Vision-language model checkpoint: [openai/clip-vit-base-patch32](https://huggingface.co/openai/clip-vit-base-patch32)
