import type { OrganizationTeam } from '../organizationModel';
import { LeaderCharacterSchema, type LeaderCharacter } from '../../../types/zod/teamSchema';

// Only discrete illustration choices leave the detector. No face templates or source images.
export type LeaderStyle = LeaderCharacter['style'];
export type LeaderAction = 'wave' | 'cheer' | 'turn';

export function defaultStyle(key: string): LeaderStyle {
    let seed = 7;
    for (const char of key) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
    return {
        shape: (['round', 'oval', 'slim'] as const)[seed % 3],
        eyes: 'regular',
        brow: seed & 4 ? 'soft' : 'straight',
        smile: seed & 2 ? 'wide' : 'regular',
        jaw: seed & 8 ? 'square' : 'soft',
        hair: seed & 16 ? 'espresso' : 'chestnut',
        fringe: seed & 1 ? 'short' : 'swept',
        glasses: seed % 4 === 0,
    };
}

export function savedCharacter(team: OrganizationTeam) {
    const parsed = LeaderCharacterSchema.safeParse(team.source.leaderCharacter);
    if (parsed.success && parsed.data.companyId === team.source.companyId
        && parsed.data.leaderId === team.source.leaderId && parsed.data.leaderId === team.leader?.id
        && team.leader.teamId === team.id && team.source.status !== 'closed') return parsed.data;
    return undefined;
}

export function identityPath(team: OrganizationTeam): string | null {
    const { leader, source } = team;
    if (!leader?.id || leader.id !== source.leaderId || leader.teamId !== team.id
        || !team.members.some(member => member.id === leader.id) || source.status === 'closed') return null;
    const path = typeof leader.fileNameSaved === 'string' ? leader.fileNameSaved.trim() : '';
    if (!path || !/^id_cards\/(?:[^/]+\/)*[^/]+\.(jpe?g|png|webp)$/i.test(path)
        || !path.startsWith('id_cards/') || /(?:^|\/)\.{1,2}(?:\/|$)|[\\?#:%\r\n]/.test(path)) return null;
    return path;
}

type Point = { x: number; y: number };
type Pixel = { r: number; g: number; b: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const blend = (a: Point, b: Point, t = .5) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const brightness = ({ r, g, b }: Pixel) => .3 * r + .59 * g + .11 * b;

export function illustrate(points: Point[], sample: (at: Point) => Pixel): LeaderStyle | null {
    if (points.length !== 68 || points.some(p => !Number.isFinite(p.x + p.y))) return null;
    const p = points;
    const width = distance(p[0], p[16]);
    const height = distance(p[27], p[8]);
    const left = blend(p[36], p[39]);
    const right = blend(p[42], p[45]);
    const eyes = distance(left, right) / width;
    // Reject tiny, heavily turned, or geometrically invalid detections.
    if (width < 45 || height < width * .42 || height > width * 1.35 || eyes < .26 || eyes > .66
        || Math.abs(distance(left, p[30]) - distance(right, p[30])) > width * .18) return null;
    const ratio = height / width;
    const mouth = distance(p[48], p[54]) / width;
    const arch = (distance(p[19], blend(p[17], p[21])) + distance(p[24], blend(p[22], p[26]))) / (2 * width);
    const hair = sample(blend(p[27], p[8], -.56));
    const forehead = brightness(sample(blend(p[27], p[8], -.27)));
    const nose = brightness(sample(p[30]));
    const bridge = brightness(sample(blend(p[27], p[28])));
    const temples = [blend(p[0], p[36], .52), blend(p[16], p[45], .52)];
    return {
        shape: ratio < .72 ? 'round' : ratio > .82 ? 'slim' : 'oval',
        eyes: eyes < .41 ? 'close' : eyes > .47 ? 'wide' : 'regular',
        smile: mouth < .34 ? 'small' : mouth > .405 ? 'wide' : 'regular',
        jaw: distance(p[4], p[12]) / width > .78 ? 'square' : 'soft',
        brow: arch < .025 ? 'straight' : arch > .05 ? 'arched' : 'soft',
        hair: brightness(hair) > 120 ? 'graphite' : hair.r > hair.b + 18 ? 'chestnut' : 'espresso',
        fringe: forehead < nose * .75 ? 'swept' : 'short',
        glasses: bridge < nose * .67 && temples.some(pt => brightness(sample(pt)) < nose * .7),
    };
}
