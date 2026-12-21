import { coordinates, neighborhood, resolveArea, StreetLookup } from './geoIndex';

export type MatchSource = 'address' | 'paired' | 'estimate';
export type SiteLocation =
    | { area: string; source: MatchSource }
    | { area: null; source: 'missing' | 'ambiguous' | 'conflict'; candidates?: string[] };
export const matchLabel = {
    address: '등록 주소',
    paired: '현장명 대조',
    estimate: '지역 추정',
    missing: '주소 미등록',
    ambiguous: '지역 확인',
    conflict: '지명 불일치',
} as const;

const districts = Object.keys(coordinates).filter((id) => id.includes(' '));
const unique = (list: string[]) => Array.from(new Set(list));
const parts = (text: string) =>
    text
        .normalize('NFKC')
        .replace(/^\s*\d{5}\s+/, '')
        .split(/[\s,·/()[\]_-]+/)
        .filter(Boolean);
const cities = (word: string) => {
    if (!word) return [];
    // Never interpret a contractor's name containing a place name as a location.
    if (word === '광주' || word === '광주시')
        return ['경기 광주시', ...districts.filter((id) => id.startsWith('광주 '))];
    const metro = word.replace(/(?:광역시|특별시|특별자치시|시)$/, '');
    if (Array.isArray(coordinates[metro]) && metro !== '제주') {
        const within = districts.filter((id) => id.startsWith(metro + ' '));
        return within.length ? within : [metro];
    }
    return districts.filter((id) => {
        const city = id.split(' ')[1];
        return city === word || (word.length >= 2 && city.slice(0, -1) === word);
    });
};

function oneArea(ids: string[]) {
    const values = unique(ids);
    if (values.length === 1) return values[0];
    const metro = values[0]?.split(' ')[0];
    if (metro && coordinates[metro] && metro !== '제주' && values.every((id) => id.startsWith(metro + ' ')))
        return metro;
    return null;
}

function neighborhoodNames(word: string) {
    if (word.length < 2) return [];
    return unique(
        [word, word + '동', word + '읍', word + '면', word + '리'].flatMap((k) => neighborhood.candidates(k)),
    );
}

// Public place anchors, independent of ERP ids. Require the second field to agree.
// Campuses sharing a university name need their own locality. See SOURCES.md.
function landmark(lead: string, address: string) {
    if (/^삼성동\s+코엑스(?:\s|$)/.test(address) && lead === '코엑스') return '서울 강남구';
    if (/^한양대학교(?:\s+내)?$/.test(address) && lead === '서울') return '서울 성동구';
    if (/^부천대(?:학교)?\s*소사캠퍼스/.test(address) && /^부천대(?:학교)?$/.test(lead)) return '경기 부천시';
    if (/^용산\s+국립중앙박물관/.test(address) && lead === '용산') return '서울 용산구';
    if (/^롯데(?:월드)?타워/.test(address) && lead === '잠실') return '서울 송파구';
    return null;
}
const facility =
    /(?:초등학교|중학교|고등학교|대학교|캠퍼스|병원|구치소|아파트|운동장|성당|[가-힣]역|[가-힣]고|CC)(?:\s|\(|$)/i;
function addressCandidates(word: string, street?: StreetLookup) {
    const token = word.replace(/([가-힣])(?:산)?\d+(?:번지)?$/, '$1');
    if (/(?:로|길)$/.test(token)) {
        if (street?.candidates) return street.candidates(token);
        const single = street?.(token);
        return single ? [single] : [];
    }
    return neighborhood.candidates(token);
}

export function locateSite(name: string, address?: string | null, street?: StreetLookup): SiteLocation {
    const raw = String(address ?? '')
        .trim()
        .normalize('NFKC');
    if (!raw) return { area: null, source: 'missing' };
    const direct = resolveArea(raw, street);
    if (direct) return { area: direct, source: 'address' };
    const unknown = { area: null, source: 'ambiguous' } as const;
    const conflict = { area: null, source: 'conflict' } as const;
    if (/^(?:미정|주소|미등록|미입력|확인|미확인|없음|예정|현장|추후|불명|임시)(?:\s|$)/.test(raw)) return unknown;

    const words = parts(name || '');
    const lead = words[0] || '';
    const [first = '', second = ''] = parts(raw);
    const place = landmark(lead, raw);
    if (place) return { area: place, source: 'paired' };

    // An abbreviated city and a partial address (e.g. a duplicated dong name)
    // can each be ambiguous. Only their common geography may be used.
    const city = cities(lead);
    const byName = city.length ? city : neighborhoodNames(lead);
    let candidates = addressCandidates(first, street);
    // Sites sometimes omit the township prefix from an industrial road. Only
    // offer a labelled estimate when that prefix is a real local eup or myeon.
    if (city.length === 1 && /^(산단길|산단로|산업단지로)\s*\d/.test(raw) && street?.roadsIn) {
        const tail = first.replace(/\d+$/, '');
        const roads = street.roadsIn(city[0]).filter((road) => road !== tail && road.endsWith(tail));
        if (
            roads.length === 1 &&
            ['읍', '면'].some((suffix) =>
                neighborhood.candidates(roads[0].slice(0, -tail.length) + suffix).includes(city[0]),
            )
        ) {
            return { area: city[0], source: 'estimate' };
        }
    }
    if (/^[가-힣]+구$/.test(first) && second) {
        const group = cities(first);
        const sub = addressCandidates(second, street);
        candidates = sub.length
            ? sub.filter(
                  (id) => group.includes(id) || (first === '서구' && (id === '인천 검단구' || id === '인천 서해구')),
              )
            : group;
        if (sub.length && !candidates.length) return conflict;
    }
    if (candidates.length) {
        const shared = candidates.filter((id) => byName.includes(id));
        if (!shared.length && byName.length) return conflict;
        const area = oneArea(shared);
        if (area) return { area, source: 'paired' };
        const remaining = unique(shared.length ? shared : candidates);
        return remaining.length > 1 ? { ...unknown, candidates: remaining } : unknown;
    }

    // A facility-only address cannot validate a point. Use a single explicit
    // locality as an estimate, never a missing address or a contradictory road.
    if (!facility.test(raw)) return unknown;
    const region = oneArea(byName);
    const base = first.replace(/(?:구치소|초등학교|중학교|고등학교|대학교|운동장|역)$/, '');
    const nested = words.slice(1).filter((word) => word === base && word.length >= 2);
    const extra = nested.length ? oneArea(cities(base)) : null;
    if (region && extra && region !== extra && !extra.startsWith(region + ' ')) return conflict;
    if (!region && !extra) return unknown;
    // A public facility can contain an explicit, conflicting geographic prefix.
    const embedded = oneArea(cities(base));
    if (
        embedded &&
        region &&
        embedded !== region &&
        !embedded.startsWith(region + ' ') &&
        !region.startsWith(embedded + ' ')
    )
        return conflict;
    if (region && !region.includes(' ')) {
        const sub = oneArea(neighborhoodNames(base).filter((id) => id.startsWith(region + ' ')));
        if (sub) return { area: sub, source: 'paired' };
    }
    return { area: extra || region!, source: 'estimate' };
}
