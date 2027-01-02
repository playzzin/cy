import { strict as assert } from 'assert';
import { test } from 'node:test';
import { FEATURES, getPositions, nextAgentPolicy, resolveAgentPosition, summarizeAgentUsage, validFeatures } from './positionPolicy';
import { compareDailyBoard } from './missingDaily';

const menu = { admin: { positionConfig: [
  { id: 'dev', name: 'DEV' }, { id: 'manager', name: '매니저' }, { id: 'full', name: '전체' },
  { id: 'alias', name: 'DEV' }, { id: 'retired', name: '과거', isActive: false },
] } };
const policy = { revision: 1, devPositionId: 'dev', managerUids: ['u1'], grants: [] };
const profile = { status: 'active', position: 'pos_dev' };
const manager = { ...profile, position: 'manager', role: 'admin', additionalPositions: ['dev'] };
const request = { revision: 1, positionId: 'manager', features: ['read'] };
test('직책 식별자로만 DEV를 판정하고 정책 관리자도 별도 확인한다', () => {
  assert.deepEqual(resolveAgentPosition('u1', profile, menu, policy)?.features, FEATURES);
  assert.equal(resolveAgentPosition('u1', profile, menu, policy)?.manage, true);
  assert.equal(resolveAgentPosition('u2', profile, menu, policy)?.manage, false);
  for (const position of ['manager','alias','DEV','full','retired','']) {
    const access = resolveAgentPosition('u1', { ...manager, position }, menu, policy);
    assert.ok(!access?.dev && !access?.manage && !access?.features.length);
  }
  for(const fields of [{status:'blocked'},{isActive:false},{disabled:true},{deletedAt:1},{retiredAt:1},{resignedAt:1}])
    assert.equal(resolveAgentPosition('u1',{...profile,...fields},menu,policy),null);
  assert.equal(resolveAgentPosition('u1',profile,menu,undefined), null);
  assert.deepEqual(getPositions({admin:{positionConfig:[{id:'dev',name:'DEV'},{id:'pos_dev',name:'X'}]}}),[]);
});
test('직책 추가·회수·재등록과 동시 수정 충돌을 처리한다', () => {
  const added = nextAgentPolicy(policy,menu,request);
  assert.deepEqual(resolveAgentPosition('u1', manager, menu, added)?.features,['read']);
  assert.equal(resolveAgentPosition('u1', profile, menu, added)?.accessRevision,1);
  assert.throws(() => nextAgentPolicy(added,menu,request), {code:'aborted'});
  const revoked = nextAgentPolicy(added,menu,{...request,revision:2,features:[]});
  assert.deepEqual(resolveAgentPosition('u1', manager, menu, revoked)?.features,[]);
  const again = nextAgentPolicy(revoked,menu,{...request,revision:3});
  assert.equal(resolveAgentPosition('u1', manager, menu, again)?.accessRevision,4);
  for(const positionId of ['full','pos_dev','dev','unknown','retired']) {
    assert.throws(() => nextAgentPolicy(policy,menu,{...request,positionId}),{code:'invalid-argument'});
  }
});
test('알 수 없는 기능과 잘못된 조합은 거절한다', () => {
  for (const input of [[],['save'],['read','read'],['read','schedule'],['read','admin'],null]) assert.equal(validFeatures(input),false);
  assert.ok(validFeatures(['read','save','schedule']));
});
test('확정 배정표는 중복과 휴무를 제외하고 현장·담당팀별로 일보와 비교한다', () => {
  const a = { siteId:'a', teamId:'t', teamName:'가상팀',siteName:'가상현장' };
  const b = { ...a,siteId:'b',siteName:'나현장' };
  const result = compareDailyBoard(JSON.stringify([a,a,b,{siteId:'c'},{...b,siteId:'c',status:'휴무'}]),
    [{siteId:'a',teamId:'x',responsibleTeamId:'t'},{siteId:'b',teamId:'t',status:'cancelled'}]);
  assert.deepEqual(result,{checked:2,missing:[{team:'가상팀',site:'나현장'}],uncertain:1});
  assert.throws(() => compareDailyBoard('{',[]));
});

test('실패와 차단을 비용에 포함하고 누락 가격은 추정하지 않는다', () => {
  const result = summarizeAgentUsage([{ status:'failed', estimatedUsd:0.25 },{ status:'success',estimatedUsd:0.5 }]);
  assert.equal(result.costPerSuccess,0.75);
  assert.equal(result.errorPercent,50);
  assert.equal(summarizeAgentUsage([{status:'success',estimatedUsd:null}]).costPerSuccess, null);
  assert.equal(summarizeAgentUsage([]).errorPercent,null);
});
