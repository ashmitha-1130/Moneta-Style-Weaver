# Data contract

## Import and interpretation

Use a classic ZIP (stored or raw DEFLATE, UTF-8 names, one root or one nested folder). Browser and server result limits are 128 MiB compressed, 512 MiB declared expanded, 10,000 entries, 32 MiB per member, 200× expansion, depth 16 and 512 characters per path. No ZIP64, encryption, additional archives, duplicate normalized paths, traversal, absolute paths or symlinks. The reader checks local and central names, bounds, actual inflation and CRC of consumed members. Local publication checks every member. Unrecognized files are ignored, retained in the original byte export and never executed.

A report may occupy 8 MiB with 24 MiB total text. Use UTF-8, optional BOM, commas, standard double-quote escaping and LF or CRLF. Use unique headers, an optional blank first index header and uniform row widths. Limits include 50,000 rows, 128 columns, 500,000 cells and 65,536 characters per CSV field. Blank values remain unavailable and zero is preserved. Invalid optional schemas trigger warnings. Structural archive failures reject the import. An empty optional report is unavailable.

| File | Fields and meaning |
| --- | --- |
| predicted_palette.csv or .json | Required nonempty rows with colour. Valid CSV wins. JSON fallback is an array of flat records. Optional hex_code (#RRGGBB), cluster, dominant_style, predicted_colour_share_pct, confidence_pct, trend_status, explanation. At most 1,000 rows. Unknown HEX has no swatch. |
| cluster_summary.csv | cluster, optional product_count, dominant_style, dominant_colour. Up to 500 unique clusters. |
| catalogue_matches.csv and cleaned_styles.csv | cluster, image_path. Matches can include product_name and cosine similarity. Cleaned rows can include baseColour, articleType, style, pattern, texture, month, period_label and image_text_cosine. Fallback examples apply when a cluster has no match rows. |
| historical_trends.csv and monthly_trends.csv | First column is a unique period (YYYY, YYYYQ1 or YYYY-MM), then cluster shares in percent. One frequency per table, up to 2,400 periods. Gaps break chart lines. |
| monthly_growth_pp.csv | Same monthly shape with signed percentage-point changes. |
| cluster_forecast.csv | Unique cluster and predicted_share. Optional current_share, historical_growth_pct (relative, undefined at zero prior share), predicted_change_pp (difference of shares), status. |
| evaluation_report.csv and backtest_folds.csv | palette_accuracy and baseline_accuracy are percentages of held-out top colours recovered. Baseline uses the previous eligible period. selected_k, folds, silhouette_score, test_period, predicted and actual describe selection and evaluation. |
| cluster_selection.csv | K or an unnamed index and silhouette. Both silhouette and cosine are between −1 and 1. |
| compute_report.csv | mode, analysis_count, catalogue_count, cached_catalogue and runtime_minutes. Legacy processed_images, optimal_clusters in evaluation and Runtime Minutes in a supplied benchmark are recognized. |
| constraint_audit.csv | constraint, status, evidence. PASS, ATTESTED, REVIEW, PARTIAL, FAIL and unknown values remain separate. |
| data_quality_report.csv and pipeline_execution_report.csv | Metric and Value, or stage, status, optional seconds and error. |
| catalogue_images_rejections.csv and social_images_rejections.csv | Rejection reason per row where supplied. |
| seasonal_palettes.csv, seasonal_forecasts.csv, seasonal_trends.csv | Supplied season plus palette fields or external table columns. The baseline has no seasonal generator. |
| final_benchmark_report.csv, trend_summary.csv, cluster_text_analysis.csv | Optional external or legacy evidence. Preserve vendor columns. Check source and units before interpretation. |
| data_sources.txt and trends.png | Plain text and optional original chart. |
| manifest.json | Optional self-reported provenance. Local v1 contains UUID, UTC generation time, LF-normalized pipeline SHA-256, adapter and package versions, CPU/OS information, model identifier, input mode, retained cutoff, forecast target and frequency, synthetic marker, measured pipeline seconds, source flags, warnings and per-file inventory with SHA-256. No proof of authenticity. |

The original pipeline uses conditional bootstrap selection frequency (confidence_pct), never a calibrated probability. Shares and stability use 0–100. The model extrapolates one period beyond the last retained period, which may differ from the last eligible historical window. The UI leaves an unknown target unavailable for legacy exports. A dated social analysis can use CLIP-inferred labels. Treat results as historical estimates. Real-data evaluation, temporal leakage analysis, alternative models, and fresh benchmarks require separate authorized work.

Preview only PNG, JPEG and WebP paths under the report root. The app inspects signatures and dimensions (up to 4096 per side and 8 million pixels). Limit 5 MiB per image, 32 MiB total, three examples for each of the first 40 clusters. Missing or invalid images have placeholders.

## Local inputs and outputs

Use files owned or authorized by the operator. Cached catalogue ZIP needs a single cleaned_styles.csv with unique id, year, baseColour, articleType, image_path and optionally productDisplayName. Put clip_features.npy beside the CSV with one aligned finite normalized 1024-dimensional floating point vector per row and include the matching images. Provide at least 1,000 usable records with mapped colours and four adequately populated annual windows (30+ records each). Target defaults to 1,500 for new samples and must be 1,000–50,000. Cached records retain their original count.

Optional fashion_posts.zip contains one posts.csv with unique id, image_path, caption, hashtags, timestamp (actual ISO date/time) and matching images. At least 1,000 valid posts need both caption and hashtags. Four or more consecutive eligible quarters through the latest period, each with at least 30 observations and all three months, are required. No dates are reconstructed. Absent or unattested social input falls back to catalogue. Invalid submitted inputs can fail validation. No privacy, licence or accuracy claims follow from a manifest.

The adapter checks classic input ZIP directory limits before extraction. Defaults are 512 MiB compressed, 2 GiB expanded and 20,000 entries. SW_MAX_ARCHIVE_BYTES, SW_MAX_EXPANDED_BYTES and SW_MAX_ARCHIVE_ENTRIES can raise these to 2 GiB, 4 GiB and 60,000 respectively. Other caps include 8 MiB directory, 32 MiB ordinary entry, 256 MiB feature array and 200× expansion per entry. Use forward slash paths. Keep source archives unchanged during execution. The original model performs image, feature, label and chronology checks.

Local packages include report files and the generated chart. Matched catalogue JPEGs require SW_EXPORT_IMAGES=true plus documented catalogue rights and privacy review for real data. The synthetic fixture carries SYNTHETIC_TEST_DATA.txt for software checks. Never assign it to real data. HTML, raw inputs, social images, embeddings, weights, pickles and unrelated files are excluded. Review even sanitized reports for product labels and source statements before sharing. Do not put contact details, secrets or local paths in rights statements.
