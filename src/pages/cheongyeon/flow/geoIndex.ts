import centers from './centers.json';
import localities from './localities.json';

export const HUB = '경기 안산시';
export const coordinates: Readonly<Record<string, number[]>> = centers;
export const inCapital = (id: string) => /^(서울|경기|인천)( |$)/.test(id);
export const shortLabel = (id: string) => {
    if (id === '제주') return '제주도';
    const city = id.split(' ')[1];
    if (!city) return id;
    if (/^(중구|북구|동구|서구|남구|강서구|고성군|광주시)$/.test(city)) return id;
    return city === '제주시' ? city : city.replace(/[시군]$/, '');
};
export const areaLabel = (id: string) => (id === HUB ? '안산시' : id === '제주' ? '제주도 (시 미확인)' : id);

const prefixes: Record<string, string[]> = {
    서울: ['서울특별시', '서울시', '서울'],
    경기: ['경기도', '경기'],
    세종: ['세종특별자치시', '세종시', '세종'],
    강원: ['강원특별자치도', '강원도', '강원'],
    충북: ['충청북도', '충북'],
    충남: ['충청남도', '충남'],
    경북: ['경상북도', '경북'],
    경남: ['경상남도', '경남'],
    전북: ['전북특별자치도', '전라북도', '전북'],
    전남: ['전라남도', '전남'],
    제주: ['제주특별자치도', '제주도', '제주'],
    광주: ['광주광역시'],
    전남광주: ['전남광주통합특별시', '전남광주'],
};
for (const name of ['대전', '대구', '부산', '울산', '인천']) prefixes[name] = [name + '광역시', name + '시', name];

const provinceNames = Object.entries(prefixes)
    .flatMap(([key, variants]) => variants.map((name) => ({ key, name })))
    .sort((a, b) => b.name.length - a.name.length);
const cityKeys = Object.keys(centers)
    .filter((id) => id.includes(' ') && id !== '세종 세종시')
    .map((id) => {
        const [province, city] = id.split(' ');
        return { province, city, id };
    })
    .sort((a, b) => b.city.length - a.city.length);

const inProvince = (p: string, province?: string) =>
    !province || province === p || (province === '전남광주' && (p === '전남' || p === '광주'));

function locateCity(rest: string, province?: string) {
    const full = cityKeys.filter(
        ({ province: p, city }) =>
            inProvince(p, province) &&
            rest.startsWith(city) &&
            !/^[가-힣\d]+(?:로|길)(?:\d|\s|$)/.test(rest) &&
            (!rest[city.length] || !/^[로길]$/.test(rest[city.length])),
    );
    const token = rest.split(' ')[0];
    const matches = full.length
        ? full
        : cityKeys.filter(
              ({ province: p, city }) => inProvince(p, province) && /[시군]$/.test(city) && city.slice(0, -1) === token,
          );
    if (matches.length === 1) return matches[0].id;
    return null;
}

// Index public place names only. A second city with the same name must never
// overwrite the first one. Keep the large street index out of the worker path.
export function createLookup(data: Record<string, string>) {
    const table = new Map<string, string[]>();
    const candidatesFor = (word: string, province?: string) => {
        if (!word) return [];
        if (!table.size) {
            for (const [id, tokens] of Object.entries(data)) {
                for (const token of tokens.split(' ')) {
                    const ids = table.get(token);
                    if (ids) ids.push(id);
                    else table.set(token, [id]);
                }
            }
        }
        return table.get(word)?.filter((id) => inProvince(id.split(' ')[0], province)) ?? [];
    };
    const find = (word: string, province?: string) => {
        const candidates = candidatesFor(word, province);
        if (!candidates?.length) return null;
        if (candidates.length === 1) return candidates[0];
        const city = candidates[0].split(' ')[0];
        // Several districts within the same metropolitan city still give a
        // reliable city-level match. Never cross city or provincial boundaries.
        return coordinates[city] && city !== '제주' && candidates.every((id) => id.startsWith(city + ' '))
            ? city
            : null;
    };
    const roadsIn = (area: string) => (data[area] || '').split(' ');
    return Object.assign(find, { candidates: candidatesFor, roadsIn });
}
export const neighborhood = createLookup(localities);
export type StreetLookup = ((word: string, province?: string) => string | null) & {
    candidates?: (word: string, province?: string) => string[];
    roadsIn?: (area: string) => string[];
};
const roadPattern =
    /^([가-힣\d.·-]{1,44}?(?:번길|길|로))(?=\s*(?:산\s*)?\d+(?:-\d+)?(?:$|[^\d가-힣]|번지|번\s|호\s)|$)/;
function fromFragment(value: string, province?: string, street?: StreetLookup) {
    const road = value.match(roadPattern);
    if (road) return street?.(road[1], province) ?? null;
    const locality = value.match(/^([가-힣\d]+?(?:동|읍|면|리|구|가))(?=\s|$|[(]|\d+(?:-\d+)?(?:$|번지|\s))/);
    return locality ? neighborhood(locality[1], province) : null;
}

// Match administrative prefixes or unique public address fragments, never the
// worker name. No postal address or building number leaves this function.
export function resolveArea(address?: string | null, street?: StreetLookup): string | null {
    const value = (address || '')
        .normalize('NFKC')
        .trim()
        .replace(/^\(?[a-z]\s*-\s*\d+\s*[^()]{0,16}[()]+\s*/i, '')
        .replace(/^[\s([]*(?:\d{3}-?\d{3}|\d{5})[)\]\s,]*/, '')
        .replace(/[,\s]+/g, ' ')
        .trim()
        .replace(/^대한민국\s*/, '');
    if (!value) return null;
    const region = provinceNames.find(
        (p) =>
            value.startsWith(p.name) &&
            (p.name !== p.key || value.length === p.name.length || value[p.name.length] === ' '),
    );
    if (!region) {
        if (/^광주(시)?(\s|$)/.test(value)) {
            const rest = value.replace(/^광주(시)?\s*/, '');
            return locateCity(rest, '광주');
        }
        if (/^(상록구|단원구)(\s|$)/.test(value)) return HUB;
        const id = locateCity(value) || fromFragment(value, undefined, street);
        if (id) return id;
        const district = value.match(/^([가-힣]+구) (.+)$/);
        if (district) {
            const area = fromFragment(district[2], undefined, street);
            if (area?.endsWith(' ' + district[1])) return area;
        }
        return null;
    }
    const rest = value.slice(region.name.length).trim();
    if (region.key === '경기' && /^(상록구|단원구)(\s|$)/.test(rest)) return HUB;
    if (region.key === '세종') return '세종';
    if (region.key === '경북' && rest.startsWith('군위군')) return '대구 군위군';
    const id = locateCity(rest, region.key) || fromFragment(rest, region.key, street);
    if (id) return id;
    // Legacy metropolitan names can lack a district or refer to a former one.
    return coordinates[region.key] ? region.key : null;
}
