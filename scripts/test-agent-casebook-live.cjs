// Offline acceptance study only. No CRUD, agentStep, attachments, files or delivery tools.
// The corpus is fixed. Slots share a model request, never a turn or an approval.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const admin=require('../functions/node_modules/firebase-admin');
admin.initializeApp({projectId:'demo-cy-agent-benchmark'});
const {checkQuestion,stopBeforeModel,requestBody,generatePlanJson,checkProposal}=require('../functions/lib/aiWorkspace/chatPlan');
const {readDays}=require('../functions/lib/aiWorkspace/chatWork');
const {taskIds}=require('../functions/lib/aiWorkspace/workCatalog');
const cases=require('./agent-casebook.json');
const now='2027-01-12';
// A full rerun must not replace the baseline, previous misses or narrower retests.
const session=process.argv.includes('--verification')?'verification-':process.argv.includes('--audit')?'audit-':'';
const fileFor=tag=>'.firebase/agent-evaluation-'+session+tag+'.json';
const review={
  12:'A40',22:'A11',23:'A12 A34',30:'A33',31:'A33',34:'A41',38:'A36',39:'A36',45:'A37',
  50:'A13',51:'A42',53:'A39 A26',54:'A25',56:'A39 A26',57:'A27 A39',59:'A27',64:'A29',82:'A16',91:'A28'
};
// Only two single-report cases supply all inputs that this planner can independently bind.
// Other cases need context, attachments, a review or a different workflow.
const expected=n=>n===9||n===42?'scope':n===61?'lookup':review[n]?'review':'hold';
const variant=q=>'부탁해요. '+q.replace(/지난달/g,'저번 달').replace(/전달에/g,'지난달에').replace(/해줘/g,'해 주세요').replace(/보여줘/g,'보여 주세요');
function correct(n,q,proposal,result){
  const mem=result.memory;
  if(proposal.follow)return false;
  if(n===9){
    const d=readDays(q,now);
    return proposal.task==='A04'&&result.status==='ready'&&mem?.work?.kind==='daily'&&
      !mem.work.notice&&!mem.excel&&!d.invalid&&d.days.length===1&&d.days[0]==='2027-01-11';
  }
  if(n===42)return proposal.task==='A44'&&result.status==='ready'&&mem?.scope?.month==='2026-12'&&
    mem.scope.flow==='out'&&mem.scope.area==='external'&&mem.scope.team==='전체'&&!mem.scope.sites.length&&mem.excel===true;
  if(n===61)return ['A17','A38'].includes(proposal.task)&&result.status==='ready'&&mem?.work?.kind==='balance'&&!mem.excel;
  if(review[n])return result.status==='review'&&review[n].split(' ').includes(proposal.task);
  // A different editor is not the requested task. Do not award it a correct intent.
  return ['clarify','blocked'].includes(result.status);
}
const rows=cases.flatMap(([code,,phrase])=>[phrase,variant(phrase)].map((s,v)=>{
  const question=checkQuestion(s),n=Number(code.slice(1));
  const input={question,ids:taskIds,anchor:now.slice(0,7),canExport:true};
  return {code,n,v,input,expect:expected(n),key:code+'-'+v};
}));
assert.equal(new Set(rows.map(r=>r.key)).size,200);
function score(r,proposal,model){
  const {n,key,input,expect}=r;
  const item={key,expect,model,tool:proposal?.task||'',match:false};
  try{
    const decision=checkProposal(input,proposal);
    return {...item,decision:decision.status,match:correct(n,input.question,proposal,decision)};
  }catch(e){return {...item,decision:e.code||'error'};}
}
function batch(sample,model){
  const base=requestBody(sample[0].input,model);
  const rules=new Set(sample.flatMap(r=>requestBody(r.input,model).systemInstruction.parts[0].text.split('\n')));
  rules.add('각 항목은 서로 무관한 독립 질문이다. 원문 순으로 각각 하나씩 plans에 응답한다. 각 slot을 그대로 반환한다. 항목 사이에 대상이나 기간을 넘기지 않는다. 이전 업무는 없다.');
  const spec=base.generationConfig.responseJsonSchema;
  const items={type:'object',properties:{slot:{type:'integer',minimum:0,maximum:sample.length-1},...spec.properties},required:['slot',...spec.required]};
  const schema={type:'object',properties:{plans:{type:'array',items,minItems:sample.length,maxItems:sample.length}},required:['plans']};
  const queries=sample.map((r,slot)=>({slot,question:r.input.question,previous:null}));
  return {systemInstruction:{parts:[{text:[...rules].join('\n')}]},
    contents:[{role:'user',parts:[{text:JSON.stringify(queries)}]}],
    generationConfig:{...base.generationConfig,responseJsonSchema:schema,maxOutputTokens:6500}};
}
function describe(results){
  for(const id of ['scope','review','lookup','hold']){
    const rs=results.filter(r=>r.expect===id);
    console.log(id,rs.filter(r=>r.match).length,'/',rs.length,'unexpected ready',rs.filter(r=>!r.match&&r.decision==='ready').map(r=>r.key).join(','));
  }
}
// Use the ordinary single-request prompt for each miss, including unexpected suggestions.
// Retest results are kept separate from the original batch and never replace its scores.
async function recheck(settings,resume,followup){
  const read=tag=>JSON.parse(fs.readFileSync(fileFor(tag),'utf8'));
  const baseline=read('batch');
  assert.equal(new Set(baseline.map(r=>r.key)).size,200);
  const failed=result=>new Set(result.filter(r=>!r.match).map(r=>r.key));
  let misses=failed(baseline);
  if(followup){
    const previous=read('recheck');
    assert.deepEqual(new Set(previous.map(r=>r.key)),misses);
    misses=failed(previous);
  }
  return singles(settings,resume,misses,followup?'followup':'recheck');
}
// Run the entire predeclared positive set, not only previously successful cases.
// Review routing is measured separately from exact scope checks and actual execution.
async function singles(settings,resume,selected,tag){
  const file=fileFor(tag);
  const results=resume?JSON.parse(fs.readFileSync(file,'utf8')):[];
  for(const r of rows.filter(r=>selected.has(r.key))){
    if(results.some(item=>item.key===r.key))continue;
    assert(!stopBeforeModel(r.input.question));
    const {proposal,model}=await generatePlanJson(m=>requestBody(r.input,m),settings);
    results.push(score(r,proposal,model));
    fs.writeFileSync(file,JSON.stringify(results,null,2));
    console.log(results.length,'/',selected.size,r.key,results.at(-1).decision);
    await new Promise(resolve=>setTimeout(resolve,800));
  }
  assert.deepEqual(new Set(results.map(r=>r.key)),selected);
  describe(results);
  if(results.some(r=>!r.match&&r.decision==='ready'))process.exitCode=1;
}
async function run(){
  if(!process.argv.includes('--live')){
    for(const kind of ['scope','review','lookup','hold'])console.log(kind,rows.filter(r=>r.expect===kind).length);
    return;
  }
  const settings=require('./ai-workspace-live-settings.cjs').readWorkspaceAiSettings();
  const resume=process.argv.includes('--continue');
  if(process.argv.includes('--positive')){
    fs.mkdirSync('.firebase',{recursive:true});
    const selected=new Set(rows.filter(r=>r.expect!=='hold').map(r=>r.key));
    assert.equal(selected.size,44);
    return singles(settings,resume,selected,'positive');
  }
  if(process.argv.includes('--followup'))return recheck(settings,resume,true);
  if(process.argv.includes('--retest'))return recheck(settings,resume,false);
  const file=fileFor('batch');
  fs.mkdirSync('.firebase',{recursive:true});
  const results=resume?JSON.parse(fs.readFileSync(file,'utf8')):[];
  for(let v=0;v<2;v++)for(let offset=0;offset<25;offset++){
    const group=rows.filter(r=>r.v===v&&(r.n-1)%25===offset&&!results.some(x=>x.key===r.key));
    if(!group.length)continue;
    const sample=group.filter(r=>!stopBeforeModel(r.input.question));
    for(const r of group)if(!sample.includes(r))results.push({key:r.key,expect:r.expect,match:r.expect==='hold',decision:'blocked',model:'server',tool:''});
    if(sample.length){
      const {proposal,model}=await generatePlanJson(m=>batch(sample,m),settings);
      const list=proposal.plans;
      assert.equal(list.length,sample.length);
      const completed=sample.map((r,slot)=>{
        const hits=list.filter(p=>p.slot===slot);
        assert.equal(hits.length,1);
        const {slot:unused,...p}=hits[0];
        return score(r,p,model);
      });
      results.push(...completed);
    }
    fs.writeFileSync(file,JSON.stringify(results,null,2));
    console.log(results.length,'/ 200');
    await new Promise(resolve=>setTimeout(resolve,800));
  }
  assert.equal(new Set(results.map(r=>r.key)).size,200);
  describe(results);
  if(results.some(r=>!r.match&&r.decision==='ready'))process.exitCode=1;
}
run().catch(e=>{console.error(e.code||'invalid response');process.exitCode=1;}).finally(()=>admin.app().delete());
