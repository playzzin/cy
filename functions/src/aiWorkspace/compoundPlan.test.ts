import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as admin from 'firebase-admin';
import type {Input} from './chatPlan';
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-plan-unit'});
const {getPart,issueSeries,unpackPlan}:typeof import('./compoundPlan')=require('./compoundPlan');
const {requestBody,askGemini}:typeof import('./chatPlan')=require('./chatPlan');
const a={text:'내 할 일 기한 확인하고',task:'A45',steps:['read','show'],follow:false,team:'',sites:[],flow:'',area:'',month:'',missing:''};
const b={...a,text:'내 스마트 메모 미완료 확인해줘',task:'A46'};
const base:Input={question:a.text+', '+b.text,ids:['A45','A46'],compound:true,anchor:'2027-01',canExport:false};
const output={jobs:[a,b]};
const id='aaaa1234-aaaa-aaaa-aaaa-123456abcdef';
test('Gemini receives a bounded schema and a single user utterance without hidden tools',async()=>{
  const model='gemini-3.8-flash';
  const schema=requestBody(base,model).generationConfig.responseJsonSchema.properties;
  assert.ok('jobs' in schema);
  assert.equal(schema.jobs.maxItems,5);
  assert.deepEqual(schema.jobs.items.properties.task.enum,['A45','A46','clarify','unsupported']);
  assert(!schema.jobs.items.properties.steps.items.enum.includes('excel'));
  const settings=Promise.resolve({apiKey:'fixture',model});
  const result=(value:unknown)=>askGemini(base,settings,async()=>Response.json({candidates:[
    {finishReason:'STOP',content:{parts:[{text:JSON.stringify(value)}]}}]}));
  const generated=await result(output);
  assert.equal(unpackPlan(base,generated.proposal).prepared.length,2);
  await assert.rejects(result(a),{code:'failed-precondition'});
  assert.deepEqual(unpackPlan({...base,question:a.text},{jobs:[a]}).single,
    {task:'A45',steps:['read','show'],follow:false,team:'',sites:[],flow:'',area:'',month:'',missing:''});
});
test('reject missing, added, repeated, swapped or forged instructions before any step',()=>{
  for(const jobs of [[a],[b,a],[a,a,b],[a,{...b,text:'다른 메모'}],[a,{...b,approve:true}],[a,{...b,steps:['read','save','show']}]])
    assert.throws(()=>unpackPlan(base,{jobs}),{code:'failed-precondition'});
  assert.throws(()=>unpackPlan({...base,ids:['A45']},output),{code:'permission-denied'});
  assert.equal(unpackPlan(base,{jobs:[{...a,text:base.question}]}).stop.status,'clarify');
  assert.equal(unpackPlan(base,{jobs:[...output.jobs,...output.jobs,...output.jobs]}).stop.status,'clarify');
  assert.equal(unpackPlan(base,{jobs:[a,{...b,task:'unsupported',steps:[]}]}).stop.status,'blocked');
  assert.equal(unpackPlan(base,{jobs:[a,{...b,follow:true}]}).stop.status,'clarify');
});
test('a conditional or external instruction does not become an unconditional action',()=>{
  for(const text of ['일정이 있으면 내 스마트 메모 확인','내 스마트 메모를 발송해줘']){
    const plan=unpackPlan({...base,question:a.text+' '+text},{jobs:[a,{...b,text}]});
    assert(plan.stop&&!plan.prepared);
  }
});
test('cursor only accepts original text, order, owner scope, time, month and memory settings',()=>{
  const {prepared}=unpackPlan(base,output);
  const queue=issueSeries(id,'scope',base.anchor,'model',100,prepared,false);
  assert(!JSON.stringify(queue).includes(a.text));
  const read=(part:any={id,index:0},scope='scope',now=100,month=base.anchor,q=a.text,keep=false)=>
    getPart([queue],part,scope,now,month,q,keep);
  assert.equal(read().proposal.task,'A45');
  for(const attempt of [()=>read({id,index:1}),()=>read({id,index:0,approved:true}),()=>read(undefined,'other'),
    ()=>read(undefined,'scope',600100),()=>read(undefined,'scope',100,'2027-02'),()=>read(undefined,'scope',100,base.anchor,b.text),
    ()=>read(undefined,'scope',100,base.anchor,a.text,true)])
    assert.throws(attempt,{code:'aborted'});
  queue.pending=true;
  assert.throws(()=>read(),{code:'aborted'});
});
test('an explicit follow-up inherits only the verified support scope and export permission',()=>{
  const support={...a,text:'지난달 외부지원간곳 엑셀로 만들고',task:'A44',steps:['read','sum','show','excel'],area:'external',flow:'out',month:'2026-12'};
  const next={...a,text:'그중 1팀만',task:'A44',follow:true,steps:['read','sum','show'],team:'1팀'};
  const args:Input={...base,question:support.text+' '+next.text,canExport:true,ids:['A44']};
  const jobs=[support,next];
  assert.equal(unpackPlan(args,{jobs}).prepared[1].info.follow,true);
  assert.throws(()=>unpackPlan({...args,canExport:false},{jobs}),{code:'permission-denied'});
  assert.equal(unpackPlan(args,{jobs:[support,{...next,team:'2팀'}]}).stop.status,'clarify');
  assert.equal(unpackPlan(args,{jobs:[support,{...next,follow:false}]}).stop.status,'clarify');
});
