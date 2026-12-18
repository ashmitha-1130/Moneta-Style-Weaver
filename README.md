# Style Weaver — Next.js dashboard

A presentation-friendly interface for the existing Style Weaver Python pipeline. It uses the actual model reports, not hard-coded predictions. The supplied model/style_weaver.py is byte-for-byte identical to the available original model. The Python adapter only sets input/output paths and runs it.

## Quickest presentation method (your existing Colab model)

1. Install Node.js 20 or newer (22 LTS recommended) on your computer.
2. Extract this ZIP and open the style-weaver-next folder in VS Code.
3. Open the VS Code terminal (Terminal → New Terminal) and run:
   ```sh
   npm ci
   npm run dev
   ```
4. Open http://localhost:3000 in your browser.
5. In your existing Colab notebook, run the following AFTER the model has finished.
   Use the actual OUTPUT_DIR variable from your notebook:
   ```python
   from google.colab import files
   import shutil
   output_zip = shutil.make_archive("/content/Style_Weaver_Model_Results", "zip", root_dir=str(OUTPUT_DIR))
   files.download(output_zip)
   ```
   If you already have your exported results ZIP, use that instead. It should contain predicted_palette.csv or predicted_palette.json, evaluation_report.csv, cluster_summary.csv, historical_trends.csv, compute_report.csv, constraint_audit.csv and other generated reports. Do not select the project code ZIP or raw catalogue ZIP.
6. In the dashboard, click **Load results**, select your results ZIP and explore Overview, Palettes, Trends and Model audit. Export results downloads the same archive. No GPU, Python install or retraining is needed for this method.

Optional seasonal reports are displayed when seasonal_palettes.csv (with season and the standard palette columns) or seasonal_forecasts.csv is present. Missing reports are explicitly shown as unavailable.

## Generate new output through the frontend

This mode runs the original Python pipeline on your local computer (not directly inside a separate Colab session). It requires Python 3.10+ and the model's dependencies; fresh CLIP inference requires a model download, sufficient RAM, and ideally a GPU.

```sh
python -m pip install -r requirements.txt
npm ci
npm run dev
```

- To use the original cached catalogue, place Style_Weaver_Final.zip (which contains cleaned_styles.csv, clip_features.npy and matching images) in inputs/. If missing, the unchanged pipeline tries the original KaggleHub fashion-product-images-small download. The adapter uses 1,500 target images by default, matching the user's benchmark. A cached catalogue retains the records available in the original archive.
- Optional: place a genuinely dated, authorized fashion_posts.zip containing posts.csv and its matching images in inputs/. The pipeline retains catalogue-only fallback if absent or unverified.
- Document real dataset rights and privacy review in the environment, if verified. Never set these to true merely to obtain a pass. Example PowerShell configuration:
  ```powershell
  $env:SW_CATALOGUE_RIGHTS="Your actual verified rights and source statement"
  $env:SW_CATALOGUE_PRIVACY_REVIEWED="true"
  $env:SW_SOCIAL_SOURCE="Actual social source"
  $env:SW_SOCIAL_RIGHTS="Actual verified social permissions"
  $env:SW_SOCIAL_PRIVACY_REVIEWED="true"
  npm run dev
  ```
  macOS/Linux: use `export SW_CATALOGUE_RIGHTS="..."` etc. before starting the server. Other supported variables: SW_CATALOGUE_ZIP, SW_SOCIAL_ZIP, SW_TARGET_SIZE, SW_USE_SOCIAL, SW_PYTHON (Python executable).
- Click Run model → Start Python pipeline. The backend runs a child process, shows logs, polls completion, and automatically imports the generated archive. A new run writes to a separate runs/ folder. Original unprocessed input directories are excluded from exported archives. This is a local single-user development app; do not expose the run API publicly.

## Build / tests

Run `npm test` with Node.js 22 to check archive imports and model API error handling without Python. The browser smoke test also requires Python Playwright and Chromium.

Keep each results ZIP to one model run, with the reports together in the same folder. The dashboard prefers a valid CSV palette and falls back to JSON. After a page refresh, open **Run model** to reconnect to an active run or choose **Load latest output**. The server remembers the latest job only until it restarts.

```sh
npm run build
npm start
```

The software test fixture is synthetic and is never a fashion forecast. The test generator is provided, but neither generated fixture nor its predictions are shipped as user results. To reproduce test:
```sh
python tests/make_fixture.py tests/synthetic-test.zip
# macOS/Linux:
SW_CATALOGUE_ZIP="$PWD/tests/synthetic-test.zip" SW_USE_SOCIAL=false npm start
# Windows PowerShell:
# $env:SW_CATALOGUE_ZIP="$PWD/tests/synthetic-test.zip"; $env:SW_USE_SOCIAL="false"; npm start
```
In another terminal use the browser test (requires Playwright and a compatible Chromium; install with `pip install playwright` then `python -m playwright install chromium`).
```sh
python tests/smoke.py
```

## Honest scope

The dashboard does not change algorithms, train new models, invent social posts or mark constraints as completed. It displays the audit exported by the model, including PARTIAL or REVIEW; catalogue-only runs do not satisfy constraints requiring genuine social posts and timestamps. The model copy is the available original code; changes made separately in your Colab after receiving it remain in your Colab notebook and can be shown through report import. This source package deliberately excludes datasets, model weights, node_modules and generated results.

If your browser blocks Export results after a local model run, open http://localhost:3000/api/model?download=1 to download the generated archive directly.
