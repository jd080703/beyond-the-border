# What a refugee-policy score hides

This folder is a data-grounded redesign of the “Beyond the Border” prototype. It is a static site built with HTML, CSS, and vanilla JavaScript.

## Run locally

From this folder, start any static web server. For example:

```sh
python3 -m http.server 4173
```

Then open `http://localhost:4173`.

## Rebuild the data

`scripts/build_data.py` reads the supplied `dwrap_index.xlsx` workbook and creates `data/dwrap.json`. It:

- removes the 144 rows belonging to the Convention/Protocol and theoretical-maximum benchmarks;
- keeps all 11,484 country-year observations;
- calculates all 19,503 unordered 2022 pairs among 198 entities;
- stores the Finland–Namibia histories and the five-field profiles used by the article.
- creates annual map inputs for the overall index and all five fields.

The source workbook is never modified.

## Visual structure

1. A point cloud introduces all 198 entities in the 2022 data.
2. A world map switches among the overall index, five policy fields, and all years from 1951 to 2022.
3. A guided comparison moves from one close-score pair to five fields and three movement provisions.
4. A scatterplot lets the reader change the definition of a “close” overall score and inspect other pairs.
5. A step-line timeline switches between the overall and movement indices.

Position on a common scale carries the quantitative comparisons. The map and selected marks share one restrained plum scale; circle-versus-square distinguishes the two-country comparison. The five fields are not stacked because they do not add to the overall score.

