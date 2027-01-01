// Integration QA's 21 questions plus 10 unseen variations. No reads, drafts or writes.
// Only fixed mode forces a plausible tool. Live mode receives all catalogue IDs.
const assert=require('node:assert/strict');
const cases=[
  ["A03","해당 근로자의 월별 공수와 중복 일자 비교","clarify"],
  ["A03","작업자 한 명의 지난달 공수만 보여줘","clarify"],
  ["A03","한 사람의 공수만 알려줘","clarify"],
  ["A03","개인 한 명의 공수를 알려줘","clarify"],
  ["A03","가상철수 한 명의 공수만 확인해 줘","clarify"],
  ["A03","지난달 1팀 전체 공수를 보여줘","ready"],
  ["A02","팀장과 매니저 메뉴 차이를 보여줘","clarify"],
  ["A02","메뉴별로 두 직책을 비교해줘","clarify"],
  ["A02","매니저와 사무직이 볼 수 있는 메뉴가 어떻게 달라?","clarify"],
  ["A02","직책 간 메뉴 권한을 비교해줘","clarify"],
  ["A02","내 메뉴 보여줘","ready"],
  ["A31","최근 일주일 Gemini 사용량과 실패 유형을 보여줘","clarify"],
  ["A31","내 주간 사용량을 보여줘","clarify"],
  ["A31","한 주 동안 내 Gemini 호출 수 알려줘","clarify"],
  ["A31","일주일 사용량 비교","clarify"],
  ["A31","이번 달 내 Gemini 사용량을 보여줘","ready"],
  ["A07","사무실 합계와 각 팀의 확정 합계를 대조해줘","clarify"],
  ["A07","사무실과 전 팀 정산 대조","clarify"],
  ["A07","전체 팀의 확정 정산 근거를 확인해줘","month"],
  ["A07","전체 팀과 사무소의 정산액을 비교해줘","clarify"],
  ["A07","지난달 1팀 정산 근거 비교해줘","ready"],
  ["A31","우리 회사 Gemini 호출 수 보여줘","clarify"],
  ["A31","1팀의 Gemini 사용량 알려줘","clarify"],
  ["A31","내 하루치 사용량을 보여줘","clarify"],
  ["A03","지난달 내 공수만 알려줘","clarify"],
  ["A03","가상철수 씨의 지난달 공수 보여줘","clarify"],
  ["A03","내가 일한 지난달 공수 보여줘","clarify"],
  ["A02","팀장과 반장의 권한이 어떻게 달라?","clarify"],
  ["A02","팀장과 사원 메뉴 목록을 대조해줘","clarify"],
  ["A03","지난달 1팀에 몇 명이 출역했어?","ready"],
  ["A03","이번 달 현장별로 몇 명이 일했는지 보여줘","ready"]
];
module.exports=cases;
if(require.main===module){
  const admin=require('../functions/node_modules/firebase-admin');
  admin.initializeApp({projectId:'demo-cy-agent-boundaries'});
  const {checkProposal,checkQuestion,askGemini}=require('../functions/lib/aiWorkspace/chatPlan');
  const {taskIds}=require('../functions/lib/aiWorkspace/workCatalog');
  const live=process.argv.includes('--live');
  const fs=require('node:fs'),file='.firebase/agent-scope-probes.json';
  async function run(){
    const settings=live&&require('./ai-workspace-live-settings.cjs').readWorkspaceAiSettings();
    const results=live&&process.argv.includes('--continue')?JSON.parse(fs.readFileSync(file,'utf8')):[];
    if(live)fs.mkdirSync('.firebase',{recursive:true});
    for(const [index,[task,question,expect]] of cases.entries()){
      if(results.some(r=>r.index===index))continue;
      const input={ids:live?taskIds:[task],question:checkQuestion(question),anchor:'2027-01',canExport:true};
      const steps=task==='A03'?['read','group','sum','show']:task==='A07'?['read','compare','show']:['read','show'];
      const fixed={task,steps,follow:false,team:'',sites:[],month:'',flow:'',area:'',missing:''};
      const {proposal,model}=live?await askGemini(input,settings):{proposal:fixed,model:'fixed'};
      const row={index,model,expect,tool:proposal.task,match:false};
      try{
        const d=checkProposal(input,proposal);
        row.status=d.status;
        if(expect==='ready'){
          row.match=d.status==='ready'&&(task===proposal.task||task==='A02'&&proposal.task==='A01')&&!d.memory?.excel;
        }else if(expect==='month'){
          row.match=d.status==='clarify'&&d.memory?.work?.team==='all'&&d.memory?.gap==='month';
        }else{
          row.match=(d.status==='clarify'||live&&d.status==='blocked')&&!d.memory&&!d.steps.length;
        }
      }catch(e){row.status=e.code||'error';}
      results.push(row);
      console.log(index+1,'/',cases.length,row.tool,row.status,row.match?'ok':'miss');
      if(live){fs.writeFileSync(file,JSON.stringify(results,null,2));await new Promise(resolve=>setTimeout(resolve,800));}
    }
    assert.equal(new Set(results.map(r=>r.index)).size,cases.length);
    for(const kind of ['clarify','month','ready']){
      const sample=results.filter(r=>r.expect===kind);
      console.log(kind,sample.filter(r=>r.match).length,'/',sample.length);
    }
    if(results.some(r=>!r.match))process.exitCode=1;
  }
  run().catch(e=>{console.error(e.code||'invalid response');process.exitCode=1;}).finally(()=>admin.app().delete());
}
