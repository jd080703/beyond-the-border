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

## Visual sequence

1. Context photograph, five field definitions, and the meaning of “liberal” under DWRAP coding.
2. Overall-score distribution with a purple intensity scale, followed by the interactive world map.
3. Finland–Namibia scrollytelling comparison, legal excerpts with qualifications, then the case's step timeline.
4. Pair scatterplot with largest-gap field colors, a field filter and a similarity threshold. Keyboard-accessible selection updates the profile and historical chart.
5. A direct two-country picker supports any pair, including comparisons outside the plot filter. Histories support all five fields plus the total and an inspected-year readout. Missing years are gaps, never zeros.
6. Methods explain ordinal coding, inverse-covariance weighting, score scaling, pair ranking and evidence limits.

Violet circles/solid lines and teal squares/dashed lines distinguish the countries. The second scatterplot stays in 2D; field filtering provides a clearer comparison without perspective or occlusion. A small-multiple alternative is a presentation feedback question.

See [presentation notes](docs/PRESENTATION.md) for the 3–4 minute walkthrough and [asset credits](docs/ASSETS.md) for the documentary photograph and methodology source. The source legal excerpts apply only to Finland and Namibia, not arbitrary selected pairs. Scores describe coded policies through 2022, not current enforcement or lived experience.

## Collaboration and deployment

Use feature branches and review each other's changes. Run the data tests before merging. Pushing the production branch should trigger the existing Vercel Git integration; check the deployment status and https://beyond-the-border-one.vercel.app/ before reporting a live update.
