"""Build offline, municipal-level matches from public Korean data. No ERP records are inputs.

Usage: python scripts/build-organization-localities.py dong.zip areacd_rangeaddr_DB.zip HangJeongDong_ver20261001.geojson
See src/pages/cheongyeon/flow/SOURCES.md.
"""
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile
from io import TextIOWrapper
import sys
import json

folder = Path(__file__).resolve().parents[1] / 'src/pages/cheongyeon/flow'
centers = json.loads((folder / 'centers.json').read_text(encoding='utf8'))
provinces = {
    '강원특별자치도': '강원', '전북특별자치도': '전북', '경기도': '경기',
    '충청북도': '충북', '충청남도': '충남', '경상북도': '경북', '경상남도': '경남',
    '전라남도': '전남', '전라북도': '전북',
}
names = defaultdict(set)
roads = defaultdict(set)

def area(sido, municipality):
    if sido == '세종특별자치시':
        return '세종'
    p = provinces.get(sido, sido[:2])
    if sido == '전남광주통합특별시' and municipality.endswith('구'):
        p = '광주'
    city = municipality.split(' ')[0]
    if '시' in city[:-1] and city.endswith('구'):
        city = city[:city.index('시', 1)+1]
    result = f'{p} {city}'
    if result not in centers:
        raise ValueError(result)
    return result

# Combine administrative and legal names before deciding whether a token is unique.
with ZipFile(sys.argv[1]) as data:
    for row in data.read(data.namelist()[0]).decode('cp949').splitlines()[1:]:
        if not row.endswith('존재'):
            continue
        parts = row.split('\t')[1].split()
        if len(parts) < 2:
            continue
        key = area(parts[0], parts[1])
        for name in parts[2:] if key != '세종' else parts[1:]:
            names[key].add(name)
for f in json.loads(Path(sys.argv[3]).read_text(encoding='utf8'))['features']:
    props = f['properties']
    key = area(props['sidonm'], props['sggnm'])
    names[key].add(props['adm_nm'].split()[-1])

with ZipFile(sys.argv[2]) as data:
    for info in data.infolist():
        if not info.filename.lower().endswith('.txt'):
            continue
        with TextIOWrapper(data.open(info),encoding='utf-8-sig') as stream:
            if '도로명|' not in stream.readline():
                continue
            for row in stream:
                fields = row.split('|')
                if len(fields) > 8 and fields[7]:
                    roads[area(fields[1],fields[3])].add(fields[7].replace(' ', ''))

for filename, index in [('localities', names), ('streets', roads)]:
    if len(index) < 220:
        raise ValueError('Incomplete index')
    # One delimited string per municipality keeps TypeScript and Webpack ASTs small.
    rows = {key: ' '.join(sorted(tokens)) for key,tokens in sorted(index.items())}
    (folder / (filename+'.json')).write_text(json.dumps(rows, ensure_ascii=False, indent=2)+'\n',encoding='utf8')
    print(filename, len(index), sum(len(v) for v in index.values()))
