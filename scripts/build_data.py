"""Build all charts from the unchanged DWRAP workbook, retaining full precision.

Usage: python3 scripts/build_data.py --source /path/to/dwrap_index.xlsx [--check]
The workbook fingerprint is verified before any output is written.
"""
from pathlib import Path
from itertools import combinations
from collections import defaultdict
import argparse
import hashlib
import json
import openpyxl

ROOT = Path(__file__).resolve().parents[1]
SOURCE_SHA256 = '87187d76e14346fda546b6e12a60727f0f0728060c03f9aca98681585a3f3b69'
FIELDS = [
    ('access', 'Access to protection'),
    ('services', 'Services'),
    ('livelihoods', 'Livelihoods'),
    ('movement', 'Movement'),
    ('participation', 'Citizenship & participation'),
]


def build(source):
    assert hashlib.sha256(source.read_bytes()).hexdigest() == SOURCE_SHA256, 'Unexpected source workbook version'
    workbook = openpyxl.load_workbook(source, read_only=True, data_only=True)
    iterator = workbook['Sheet1'].iter_rows(values_only=True)
    columns = next(iterator)
    raw = [dict(zip(columns, values)) for values in iterator]
    workbook.close()
    rows = [r for r in raw if r['ccode'] not in (998, 999)]
    latest = sorted((r for r in rows if r['year'] == 2022), key=lambda r: r['country'])
    crosswalk = json.loads((ROOT / 'data/map-keys.json').read_text())
    countries = [{
        'id': int(r['ccode']), 'name': r['country'], 'mapKey': crosswalk.get(r['country']),
        'policy': r['policy'], 'total': r['dwrap_icw'],
        'scores': {key: r[key + '_icw'] for key, _ in FIELDS},
        'movementCodes': {key: int(r[key]) for key in ['move', 'move_cond', 'camp', 'docs', 'docs_fee']},
    } for r in latest]
    pairs = []
    for a, b in combinations(countries, 2):
        gaps = {key: abs(a['scores'][key] - b['scores'][key]) for key, _ in FIELDS}
        largest = max(gaps, key=gaps.get)
        pairs.append({'a': a['id'], 'b': b['id'], 'overallGap': abs(a['total'] - b['total']),
                      'largestGap': gaps[largest], 'largestField': largest})
    histories = defaultdict(list)
    years = defaultdict(list)
    totals = defaultdict(int)
    current_ids = {c['id'] for c in countries}
    for r in rows:
        observation = {'year': r['year'], 'total': r['dwrap_icw'],
                       **{key: r[key + '_icw'] for key, _ in FIELDS}}
        if r['ccode'] in current_ids:
            histories[str(r['ccode'])].append(observation)
        year = str(r['year'])
        totals[year] += 1
        key = crosswalk.get(r['country'])
        if key:
            years[year].append([key, r['country'], r['dwrap_icw']] + [r[f + '_icw'] for f, _ in FIELDS])
    for series in histories.values():
        series.sort(key=lambda r: r['year'])
    for series in years.values():
        series.sort(key=lambda r: r[1])
    focus_ids = {c['id'] for c in countries if c['name'] in ('Finland', 'Namibia')}
    focus_pair = next(p for p in pairs if {p['a'], p['b']} == focus_ids)
    return {
        'summary': {'sourceSha256': SOURCE_SHA256, 'rawRows': len(raw),
                    'excludedBenchmarkRows': len(raw) - len(rows), 'countryYearRows': len(rows),
                    'historicalEntities': len({r['ccode'] for r in rows}), 'currentEntities': len(countries),
                    'firstYear': min(r['year'] for r in rows), 'lastYear': max(r['year'] for r in rows),
                    'possiblePairs': len(pairs), 'qualifyingPairs': sum(p['overallGap'] <= .005 for p in pairs),
                    'pairTolerance': .005},
        'fields': [{'key': key, 'label': label} for key, label in FIELDS],
        'countries': countries, 'pairs': pairs, 'histories': dict(histories),
        'map': {'columns': ['mapKey', 'country', 'total'] + [key for key, _ in FIELDS],
                'years': dict(years),
                'coverage': {y: {'mapped': len(years[y]), 'total': total} for y, total in totals.items()}},
        'focus': {'pair': focus_pair},
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    content = (json.dumps(build(args.source), ensure_ascii=False, separators=(',', ':')) + '\n').encode()
    target = ROOT / 'data/dwrap.json'
    if args.check:
        assert target.read_bytes() == content, 'Generated data differs; rebuild and review before publishing'
        print('PASS: every generated value matches the original workbook.')
    else:
        target.write_bytes(content)
        print(f'Wrote {target} ({len(content):,} bytes)')
