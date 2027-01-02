// Acceptance checks only. The host and the model never import this file.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const xlsx = require('xlsx');
const root = path.resolve(__dirname, '../../.firebase');
const run = (dir,n) => JSON.parse(fs.readFileSync(path.join(root,dir,n+'.json'),'utf8'));
const frames = Array.from({length:10},(_,i)=>run(i<7?'ff-base-final':'ff-unseen-final',i+1));
const changed = [8,9,10].map(n=>run('ff-alt-final',n));
const sum = (arr,key) => arr.reduce((total,row)=>total+row[key],0);
const same = (a,b)=>assert.deepEqual(a,b);
const match = (r,...terms) => {
  const compact = r.answer.replace(/[,\s]/g,'');
  for (const x of terms) assert.ok(compact.includes(x),r.prompt+' -> '+r.answer);
};
const rows = (r, ids) => same(r.screen.rows.map(x=>x.번호),ids.split(' '));
for (const item of [...frames,...changed]) {
  same(item.status,'done');
  same(item.checks.at(-1),'PASS');
  same(item.model,frames[0].model);
}
const [a,b,c,d,e,f,g,h,i,j]=frames;
rows(a,'R1 R2 R3'); match(a,'4공수','935000');
same(sum(a.screen.rows,'공수'),4); same(sum(a.screen.rows,'합계'),935000);
rows(b,'R1 R2'); same(b.screen.filters,{...a.screen.filters,팀:'1팀'});
same(b.screen.rows, a.screen.rows.filter(x=>x.팀==='1팀'));
rows(c,'R4'); match(c,'214000'); same(c.screen.filters,{...b.screen.filters,구분:'외부지원 온 곳'});
rows(d,'E1 E3'); match(d,'2건','27000'); same(sum(d.screen.rows,'금액'),27000);
rows(e,'B1 B3 B4 B5'); match(e,'355000'); same(sum(e.screen.rows,'잔액'),355000);
match(f,'수평재6','가새재7','안전발판5');same(sum(f.screen.rows,'미입고'),18);
same(g.screen.draft,{title:'점검 일정',body:'목요일 오전 자재 확인'});
same(g.receipt,{...g.screen.draft,id:g.receipt.id});assert.ok(g.receipt.id && g.repeatRejected);
for(const [index,[r,s,t]] of [[h,i,j],changed].entries()) {
  const alt=Boolean(index);
  rows(r,'E2 E5'); match(r,'E2','E5',alt?'26000':'3000');
  same(r.screen.rows[1].금액-r.screen.rows[0].금액,alt?26000:3000);
  const [winner]=s.screen.rows.slice().sort((l,v)=>v.미입고*v.단가-l.미입고*l.단가);
  same(winner.미입고*winner.단가,alt?50000:46000);
  match(s,winner.품명,String(winner.미입고*winner.단가));
  assert.ok(t.steps.includes('매출·미수금'));
  rows(t,alt?'B2':'B1 B4');
  same(t.screen.filters.현장,alt?'B현장':'A현장');
  same(sum(t.screen.rows,'잔액'),alt?25000:290000);
  match(t,t.screen.filters.현장,...t.screen.rows.map(k=>k.거래처),alt?'25000':'290000');
}
same(changed.map(x=>x.prompt),[h,i,j].map(x=>x.prompt));
const additional=run('ff-challenge',11), unavailable=run('ff-challenge',12);
same(additional.status,'done');
match(additional,'E2','1팀','3공수','1공수','2공수');
assert.ok(additional.steps.indexOf('경비대장')>=0 &&
  additional.steps.indexOf('지원 노무내역서')>additional.steps.indexOf('경비대장'));
assert.match(unavailable.answer,/불가능|없어|없습니다|확인할 수 없/);
assert.ok(!unavailable.receipt && !unavailable.screen.draft);
for (const file of ['ff-base-final/2.xlsx','ff-ui/result.xlsx']){
  const w=xlsx.readFile(path.join(root,file));same(w.SheetNames,['지원 노무내역서']);
  const values=xlsx.utils.sheet_to_json(w.Sheets[w.SheetNames[0]]);
  same(values,b.screen.rows);same(sum(values,'공수'),3);same(sum(values,'합계'),690000);
}
for(const folder of ['ff-base-final','ff-unseen-final','ff-alt-final','ff-challenge']){
  same(fs.readdirSync(path.join(root,folder)).filter(x=>x.endsWith('.xlsx')),folder==='ff-base-final'?['2.xlsx']:[]);
}
const elapsed=frames.map(x=>x.elapsed).sort((a,b)=>a-b);
console.log(JSON.stringify({model:a.model,period:a.screen.filters.월,checked:frames.length,
  changed:changed.length,workbooks:2,seconds:elapsed,average:sum(frames,'elapsed')/frames.length}));
