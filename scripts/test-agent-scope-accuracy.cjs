// Synthetic expectations for the full set of tools, scope and conditions. No ERP transactions.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const admin=require('../functions/node_modules/firebase-admin');
admin.initializeApp({projectId:'demo-cy-agent-scope'});
const {planGoal,reads}=require('../functions/lib/aiWorkspace/agentLoop/plan');
const {generatePlanJson}=require('../functions/lib/aiWorkspace/chatPlan');
const {scopeLabel}=require('../functions/lib/aiWorkspace/agentLoop/range');
const live=process.argv.includes('--live');
const now=Date.parse('2027-01-12T09:00:00+09:00');
const grant={routes:Object.fromEntries(reads.map(k=>[k,'/'+k])),scope:'fixture',output:true,convert:true,save:true};
const m='2026-12',w='2027-01-04 ~ 2027-01-10';
const workerMode=process.argv.includes('--workers');
const cases=workerMode?[
  ['지난달 작업자별 출역일보 보여줘','daily',m],
  ['지난달 근로자별 공수 알려줘','daily',m],
  ['지난달 작업자별 공수를 엑셀로','daily excel',m],
  ['지난달 1팀에 몇 명이 출역했어?','team',m+' / 1팀'],
  ['이번 달 현장별로 몇 명이 일했는지 보여줘','site','2027-01'],
  ['지난달 A현장에 몇 명이 일했어?','site',m+' / A현장'],
  ['지난달 팀별 공수 보여줘','team',m],
  ['그중 1팀만 작업자별로 보여줘','daily',m+' / 1팀',6],
  ['그중 작업자별로 엑셀로 뽑아줘','daily excel',m,6],
  ['지난달 1팀 출역일보를 엑셀로','daily excel',m+' / 1팀'],
  ['지난달 A현장 상세 출역일보 보여줘','daily',m+' / A현장'],
  ['지난달 1팀 확정 일보를 보여줘','daily',m+' / 1팀']
]:[
  ['지난달 팀별 공수를 보여줘','team',m],
  ['그중 1팀이랑 3팀만','team',m+' / 1팀·3팀',0],
  ['3팀은 빼줘','team',m+' / 1팀',1],
  ['2팀은 빼고 보여줘','team',m+' / 2팀 제외',0],
  ['2팀도 다시 포함해줘','team',m,3],
  ['지난주 팀별 공수를 엑셀로','team excel',w],
  ['저번 달 현장마다 투입공량 보여조','site',m],
  ['그중 A현장과 B현장만 엑셀로','site excel',m+' / A현장·B현장',6],
  ['B현장은 빼줘','site',m+' / A현장',7],
  ['B현장도 다시 포함해줘','site',m+' / A현장·B현장',8],
  ['지난주 현장 단위로 공슈 확인해줘','site',w],
  ['지난달 A현장만 확정 일보를 PDF로','daily pdf',m+' / A현장'],
  ['지난달 1팀과 3팀만 확정 배정 보여줘','calendar',m+' / 1팀·3팀'],
  ['지난달 A현장과 C현장만 확정 배정 보여줘','calendar',m+' / A현장·C현장'],
  ['지난달 카드 청구를 엑셀로','card excel',m],
  ['그중 식대만','card',m+' / 식대',14],
  ['지난달 1팀 차량 청구 내역을 엑셀로','vehicle excel',m+' / 1팀'],
  ['지난달 숙소와 차량 청구액을 합산해줘','room vehicle charges',m],
  ['지난달 자재 입출고 차액을 PDF로','trades net pdf',m],
  ['지난달 외부지원 간 곳과 온 곳을 팀별로 분리해줘','external incoming',m],
  ['지난달 외부지원 간 곳 엑셀로','external excel',m],
  ['지난달 내부지원 받은 곳 확인해줘','internalIn',m],
  ['이번 달 팀별 공수와 현장별 공수를 대조해줘','team site hours','2027-01'],
  ['지난달 팀별 공수랑 현장별 공수를 대조하고 맞으면 엑셀로','team site hours excel',m,undefined,'match']
];
async function run(){
  const settings=live?require('./ai-workspace-live-settings.cjs').readWorkspaceAiSettings():null;
  const results=[],prior=[];
  for(const [index,[q,sequence,label,previous,when='always']] of cases.entries()){
    const tools=sequence.split(' ');
    const generate=live?body=>generatePlanJson(body,settings):async body=>{
      const intent=JSON.parse(body('gemini-3.8-flash').contents[0].parts[0].text).limits;
      return {model:'fixture',proposal:{tools,intent}};
    };
    let row={index:index+1,pass:false};
    try{
      if(previous!==undefined&&!prior[previous])throw Error('missing prerequisite');
      const {goal,model}=await planGoal(q,grant,now,prior[previous],generate);
      row={...row,model,keys:goal.tools,scope:scopeLabel(goal),when:goal.when};
      assert.deepEqual([...goal.tools].sort(),[...tools].sort());
      assert.equal(goal.when,when);
      assert.equal(row.scope,label);
      assert.equal(goal.download,false);
      prior[index]=goal;row.pass=true;
    }catch(e){row.code=e.code||'held';}
    results.push(row);
    console.log(JSON.stringify(row));
    fs.mkdirSync('.firebase',{recursive:true});
    fs.writeFileSync('.firebase/agent-scopes-'+(workerMode?'workers-':'')+(live?'live':'fixture')+'.json',JSON.stringify(results,null,2));
    if(live)await new Promise(resolve=>setTimeout(resolve,4100));
  }
  const n=results.filter(r=>r.pass).length;
  console.log('scope and intent',n,'/',results.length);
  if(n<results.length*(live?0.95:1))process.exitCode=1;
}
run().catch(e=>{console.error(e.code||'error');process.exitCode=1;}).finally(()=>admin.app().delete());
