import { LeaderCharacterSchema } from '../../../types/zod/teamSchema';
import { makeOrganizationOverview } from '../OrganizationOverviewDiagram';
import { type OrganizationTeam } from '../organizationModel';
import { defaultStyle, identityPath, illustrate, savedCharacter } from './leaderStyle';

const sampleTeam = (): OrganizationTeam => {
    const leader = { id: 'worker-1', teamId: 'team-1', name: '가상 팀장', fileNameSaved: 'id_cards/tests/portrait.jpg' };
    return {
        id: 'team-1', name: '1팀', leader, members: [leader], leaderLabel: leader.name,
        source: { companyId: 'co', name: '1팀', type: '현장', leaderId: leader.id }, parentId: null, sites: [], issues: [],
    } as OrganizationTeam;
};
it('only opens private picture paths for a current ID-linked team member', () => {
    const team = sampleTeam();
    expect(identityPath(team)).toBe('id_cards/tests/portrait.jpg');
    expect(identityPath({ ...team, source: { ...team.source, leaderId: undefined, leaderName: team.leaderLabel } })).toBeNull();
    expect(identityPath({ ...team, source: { ...team.source, leaderId: 'other' } })).toBeNull();
    expect(identityPath({ ...team, source: { ...team.source, status: 'closed' } })).toBeNull();
    expect(identityPath({ ...team, members: [] })).toBeNull();
    expect(identityPath({ ...team, id: 'other' })).toBeNull();
    for (const path of ['https://example.org/test.jpg', 'profiles/1.jpg', 'id_cards/../1.jpg', 'id_cards/%2e%2e/1.jpg',
        'id_cards/1.jpg?key=1', 'id_cards/1.pdf', 'id_cards/a\\b.jpg', 'id_cards//photo.png']) {
        team.leader!.fileNameSaved = path;
        expect(identityPath(team)).toBeNull();
    }
});

it('stores only validated illustration choices and ignores stale leaders or company changes', () => {
    const team = sampleTeam();
    const style = defaultStyle('test');
    const draft = { companyId: 'co', leaderId: team.leader!.id, style };
    const parsed = LeaderCharacterSchema.parse({ ...draft, photo: 'forbidden', style: { ...style, landmarks: [] } });
    expect(parsed).toEqual(draft);
    team.source.leaderCharacter = parsed;
    expect(savedCharacter(team)).toEqual(draft);
    team.source.companyId = 'other';
    expect(savedCharacter(team)).toBeUndefined();
    team.source.companyId = 'co';
    team.source.leaderId = 'worker-2';
    expect(savedCharacter(team)).toBeUndefined();
    team.source.leaderId = 'worker-1';
    // Simulate a malformed value returned by a legacy document without narrowing the runtime schema.
    Reflect.set(parsed.style, 'shape', 'unexpected');
    expect(savedCharacter(team)).toBeUndefined();
});

it('varies the illustration with visible proportions without retaining geometry or samples', () => {
    const p = Array.from({ length: 68 }, () => ({ x: 50, y: 50 }));
    p[0].x = 0; p[16].x = 100; p[8].y = 130;
    p[36].x = 24; p[39].x = 34; p[42].x = 66; p[45].x = 76;
    p[48].x = 32; p[54].x = 68;
    const sample = () => ({ r: 146, g: 130, b: 119 });
    const base = illustrate(p, sample);
    expect(base).toMatchObject({ shape: 'oval', eyes: 'regular', smile: 'regular' });
    p[8].y = 140; p[48].x = 27; p[54].x = 73;
    expect(illustrate(p, sample)).toMatchObject({ shape: 'slim', smile: 'wide' });
    expect(illustrate(p.slice(0, 60), sample)).toBeNull();
    expect(illustrate(p.map(({ x, y }) => ({ x: x / 3, y: y / 3 })), sample)).toBeNull();
    expect(Object.values(base!).every(v => ['boolean', 'string'].includes(typeof v))).toBe(true);
});

it('follows the selected leader beyond the initial three branches, including nested teams', () => {
    const teams = Array.from({ length: 5 }, (_, i) => ({ ...sampleTeam(), id: 't' + i, name: i + '팀' }));
    teams.push({ ...sampleTeam(), id: 't5', name: '하위 조직', parentId: 't4' });
    const company = { id: 'co', name: '검증', type: '시공사', teams, unassigned: [] };
    expect(makeOrganizationOverview(company).branches.map(b => b.id)).toEqual(['t0', 't1', 't2']);
    expect(makeOrganizationOverview(company, 't5').branches[2]).toMatchObject({ id: 't4', firstChild: '하위 조직', active: true });
});
