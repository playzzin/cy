// Produces a static atlas, never receives an ERP address.
const fs = require('node:fs');
const proj4 = require('proj4');
const { topology } = require('topojson-server');
const { mesh } = require('topojson-client');
const pathUtil = require('node:path');
const [, , html, boundaries] = process.argv;
if (!html || !boundaries) throw new Error('Expected map HTML and public GeoJSON paths. See flow/SOURCES.md.');
const raw = fs.readFileSync(html, 'utf8');
const { cities, regions } = JSON.parse(raw.match(/^const DATA=([^\r\n]+);/m)[1]);
const rawFeatures = JSON.parse(fs.readFileSync(boundaries)).features;
const proj = proj4(
    'EPSG:4326',
    '+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +units=m +no_defs',
);
function project(pt) {
    const [e, n] = proj.forward(pt);
    return [e / 1000 - 1000, 1764.16 - n / 1000];
}
function reducePoints(points, eps) {
    if (points.length <= 2) return points;
    let [x, y] = points[0],
        [x2, y2] = points.at(-1),
        dx = x2 - x,
        dy = y2 - y;
    let best = eps * eps,
        index = 0;
    for (let i = 1; i < points.length - 1; i++) {
        const ax = points[i][0] - x,
            ay = points[i][1] - y;
        const t = Math.max(0, Math.min(1, (ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
        const d = (ax - t * dx) ** 2 + (ay - t * dy) ** 2;
        if (d > best) {
            best = d;
            index = i;
        }
    }
    if (!index) return [points[0], points.at(-1)];
    return reducePoints(points.slice(0, index + 1), eps)
        .slice(0, -1)
        .concat(reducePoints(points.slice(index), eps));
}
const xy = (a) => a.map((x) => Math.round(x * 10) / 10);
const path = (a) => 'M' + a.map((p) => xy(p).join(',')).join(' ');
const land = (polys) =>
    polys
        .map((a) =>
            reducePoints(
                Array.from({ length: a.length / 2 }, (_, i) => [a[i * 2], a[i * 2 + 1]]),
                0.18,
            ),
        )
        .filter((a) => a.length > 2)
        .map((a) => path(a) + 'Z')
        .join('');
const map = regions.map((r) => ({ name: r.name, d: land(r.land) }));
const islands = land(regions.flatMap((r) => r.isles));
const areas = {};
const metro = rawFeatures.filter((f) => ['11', '28', '41'].includes(f.properties.sido));
const top = topology({ collection: { type: 'FeatureCollection', features: metro } });
const lines = mesh(
    top,
    top.objects.collection,
    (a, b) => a.properties.sido === b.properties.sido && a.properties.sgg !== b.properties.sgg,
);
const districts = lines.coordinates.map((line) => path(reducePoints(line.map(project), 0.14))).join('');
for (const {
    properties: { sido, sggnm },
    geometry: g,
} of rawFeatures) {
    let province = regions.find((r) => r.code === sido).name;
    if (province === '전남광주') province = sggnm.endsWith('구') ? '광주' : '전남';
    const locality = sggnm.replace(/시.+구$/, '시');
    const id = province + ' ' + locality;
    const ring = (g.type === 'MultiPolygon' ? g.coordinates.map((a) => a[0]) : [g.coordinates[0]]).sort(
        (a, b) => b.length - a.length,
    )[0];
    const p = project([0, 1].map((k) => ring.reduce((sum, q) => sum + q[k], 0) / ring.length));
    (areas[id] ??= []).push(p);
}
const targets = {};
for (const [id, points] of Object.entries(areas)) {
    const [prov, name] = id.split(' ');
    const place = cities.find((row) => row[0] === name.slice(0, -1) && !(prov === '경기' && name === '광주시'));
    const position = [0, 1]
        .map((k) =>
            points
                .map((q) => q[k])
                .sort((a, b) => a - b)
                .slice(Math.floor((points.length - 1) / 2), Math.floor(points.length / 2) + 1),
        )
        .map((a) => a.reduce((sum, t) => sum + t, 0) / a.length);
    targets[id] = xy(place ? place.slice(1, 3) : position);
}
for (const p of ['서울', '대전', '대구', '광주', '부산', '울산', '인천', '세종', '제주'])
    targets[p] = xy(cities.find((e) => e[0] === p).slice(1, 3));
targets['경기 안산시'] = xy(project([126.8309, 37.3219]));
// A province-only address should not coincide with the Jeju City marker.
targets['제주'] = [-89.3, 274.9];
const atlas = { map, districts, islands };
const dst = pathUtil.resolve(__dirname, '../src/pages/cheongyeon/flow') + pathUtil.sep;
fs.mkdirSync(dst, { recursive: true });
fs.writeFileSync(dst + 'korea.json', JSON.stringify(atlas, null, 2) + '\n');
fs.writeFileSync(
    dst + 'centers.json',
    '{\n' +
        Object.keys(targets)
            .sort((a, b) => a.localeCompare(b, 'ko'))
            .map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(targets[k]))
            .join(',\n') +
        '\n}\n',
);
console.log({
    areas: Object.keys(areas).length,
    districts: districts.length,
    ansan: targets['경기 안산시'],
    geoSize: JSON.stringify(atlas).length,
});
