# Beyond the Border

By Jessica Ding and Yu Ding. A static visual essay about what an overall refugee-policy score hides, using the World Bank's DWRAP dataset through 2022.

## Run and validate

Serve this repository root with any static server:

```sh
python3 -m http.server 4173
```

Open http://localhost:4173. There is no JavaScript build step or runtime dependency. Vercel serves the repository root using the existing static-site configuration.

Run independent chart-data checks with Node 20+:

```sh
node --test tests/*.test.mjs
```

## Reproduce the data

Install openpyxl and provide the unchanged September 2024 `dwrap_index.xlsx` workbook:

```sh
python3 -m pip install -r requirements.txt
python3 scripts/build_data.py --source /path/to/dwrap_index.xlsx --check
```

Omit `--check` to regenerate after reviewing a deliberate data change. The script verifies the workbook SHA-256 before writing. It excludes only benchmark IDs 998 and 999, uses original unrounded ICW values, retains annual histories for all 198 current entities, and computes all 19,503 unordered pairs. At tolerance 0.005, 405 pairs qualify. Source values are never reconstructed from rounded chart labels.

A preserved copy of the supplied workbook is available at:
https://raw.githubusercontent.com/DY33006/beyond-the-border/f4001edea10c601ed899057ae0dd0df4e12d0b88/data/raw/dwrap_index.xlsx

`data/map-keys.json` retains the production site's reviewed country-to-shape mapping. `scripts/simplify_geo.py` and the existing Natural Earth geometry are unchanged. Historical map boundaries are present-day references, not historical territorial claims.


## Collaboration and deployment

Use feature branches and review each other's changes. Run the data tests before merging. Pushing the production branch should trigger the existing Vercel Git integration; check the deployment status and https://beyond-the-border-one.vercel.app/ before reporting a live update.
