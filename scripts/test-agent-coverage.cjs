// Planning only. Never call an ERP transaction, document tool, or an external action here.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const cases=require('./agent-casebook.json');
const admin=require('../functions/node_modules/firebase-admin');
admin.initializeApp({projectId:'demo-cy-agent-chat'});
const {taskIds,isTask}=require('../functions/lib/aiWorkspace/workCatalog');
const {askGemini,toolFor,checkQuestion,checkProposal,stopBeforeModel}=require('../functions/lib/aiWorkspace/chatPlan');
const live=process.argv.includes('--live');
const memo=process.argv.includes('--memo');
const variant=q=>'부탁해요. '+q.replace(/지난달/g,'저번 달').replace(/전달에/g,'지난달에').replace(/해줘/g,'해 주세요').replace(/보여줘/g,'보여 주세요');
const expected=code=>code.match(/A\d+/g)?.filter(isTask)||[];
const scope=(id,q)=>id==='A44'?{month:'2026-12',flow:'out',area:'external',team:'',sites:[]}:
  {month:'',flow:'',area:'',team:'',sites:[]};
const simulate=(ids,q)=>{
  const id=ids.at(-1)||'unsupported';
  const steps=id==='unsupported'?[]:[...toolFor(id).required];
  if(id==='A44'&&q.includes('엑셀'))steps.push('excel');
  return {task:id,steps,...scope(id,q),follow:false,missing:''};
};
async function run(){
  assert.equal(new Set(cases.map(r=>r[1])).size,25);assert.equal(new Set(cases.map(r=>r[0])).size,100);
  const result=[];
  const settings=live?require('./ai-workspace-live-settings.cjs').readWorkspaceAiSettings():null;
  fs.mkdirSync('.firebase',{recursive:true});
  for(const [code,,original,previous,related] of cases){
    if(memo&&code!=='S051')continue;
    if(live&&previous!=='핵심 대응')continue;
    for(const [index,prompt] of [original,variant(original)].entries()){
      // Only pre-reviewed, generic acceptance cases. No user/session/ledger input.
      const q=checkQuestion(prompt);
      const candidates=expected(related||'');
      const input={question:q,ids:taskIds,anchor:'2027-01',canExport:true};
      let decision='held',selected='',picked=false,model='',scopeChecked=false;
      try{
        if(!stopBeforeModel(q)){
          const raw=live?await askGemini(input,settings):{proposal:simulate(candidates,q),model:'fixture'};
          model=raw.model;selected=raw.proposal.task;
          picked=candidates.includes(selected);
          const checked=checkProposal(input,raw.proposal);
          decision=checked.status;
          // Only the explicit monthly support example has all dimensions in this proposal schema.
          scopeChecked=code==='S042'&&selected==='A44'&&decision==='ready'&&checked.memory?.scope?.month==='2026-12'&&
            checked.memory?.scope?.area==='external'&&checked.memory?.scope?.flow==='out'&&checked.memory?.excel===true;
        }
      }catch(e){decision=e.code||'failed';}
      const row={code,index,selected,decision,picked,scopeChecked,model};
      result.push(row);if(live)console.log(code,index,selected,decision,picked,scopeChecked);
      fs.writeFileSync('.firebase/agent-cases-'+(live?'live':'fixture')+(memo?'-memo':'')+'.json',JSON.stringify(result,null,2));
      if(live)await new Promise(resolve=>setTimeout(resolve,4100));
    }
  }
  assert.equal(result.length,memo?2:live?34:200);
  if(memo)assert.ok(result.every(r=>r.selected==='A42'&&r.decision==='review'));
  if(!live&&!memo){
    assert.ok(result.filter(r=>!r.picked).every(r=>r.decision==='blocked'));
    assert.equal(result.filter(r=>r.scopeChecked).length,2);
  }
  console.log(JSON.stringify({mode:live?'Gemini':'fixed',n:result.length,related:result.filter(r=>r.picked).length,
    review:result.filter(r=>r.picked&&r.decision==='review').length,
    ready:result.filter(r=>r.picked&&r.decision==='ready').length,clarify:result.filter(r=>r.decision==='clarify').length,withExplicitScope:result.filter(r=>r.scopeChecked).length}));
}
run().catch(e=>{console.error(e.code||e.message);process.exitCode=1;}).finally(()=>admin.app().delete());
