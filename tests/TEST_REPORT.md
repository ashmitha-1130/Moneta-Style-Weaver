# Integration verification

- Production Next.js optimized build: passed.
- Original Python model SHA-256: bba9e7dc2f11be2cc2fb219a9fa93d688f6f4adb09762a40c849c3096a210137 (identical to source).
- Real POST /api/model and child process on a synthetic, cached 1,000-record test catalogue: passed.
- Status polling, forecast generation, six palette records, cluster summary, evaluation, two honest PARTIAL constraint rows: passed.
- GET /api/model?download=1: valid ZIP; verified CSV contents and archive integrity; original raw source folders excluded.
- Chromium browser interaction: passed run dialog, automatic output import, KPI values, palette cards, example images, navigation, trend year and cluster filtering, constraint status, re-import, mobile menu and layout (390px), malformed ZIP rejection, and no page errors.
- Export button initiated browser download with a ZIP filename. Test Chromium canceled the local disk save; the API archive bytes were retrieved and verified instead. Normal desktop browser saving should be checked on the presentation machine.
- Desktop and mobile screenshots inspected; no overflow observed. 
- Dataset fixture consisted of synthetic images and vectors solely for software verification. Fresh CLIP inference and actual hybrid social posts were not tested here. Do not interpret any test numbers as genuine fashion trends.
