// Offline checks on the real UI's rendered responses and native Excel export.
// Only reads known synthetic fixtures from the private loopback emulator.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const xlsx = require('xlsx');
const base = path.resolve(__dirname,'../../.firebase/erp-browser');
const projectId = 'cy-erp-staging-9c1e4';
const admin = require('../../functions/node_modules/firebase-admin');
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8781';
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
const read = (n) => JSON.parse(fs.readFileSync(path.join(base,n+'.json'),'utf8'));
const sum = (rows,key) => rows.reduce((s,row)=>s+row[key],0);
const compact = (text) => text.replace(/[,\s]/gu,'');
function check(n,menu,...values) {
  const row=read(n), answer=compact(row.answer);
  assert.equal(row.status,'응답 완료','incomplete '+n);
  assert.match(row.model,/^gemini-/);
  const steps=compact(row.steps.join(' '));
  if (n!==2 && n!==3) assert.ok(steps.includes('DEV메뉴검색') && steps.includes('바로열기'));
  for(const target of menu)assert.ok(steps.includes(compact(target)),n+' action '+target);
  for(const value of values) {
    const ok=value instanceof RegExp?value.test(answer):typeof value==='number'?
      new RegExp('(?<![0-9])'+value+'(?![0-9])').test(answer):answer.includes(compact(value));
    assert.ok(ok,n+' evidence '+String(value));
  }
  assert.ok(steps.includes('조회근거대조'));
  console.log(n,'PASS',row.width,row.time+'s');
}
async function main(){
  admin.initializeApp({projectId});
  const db=admin.firestore();
  const tag=(await db.doc('freefall_trials/local').get()).data();
  assert.equal(tag.name,'freefall-erp-2027-01');
  const fetchDocs=async (name,ids)=>(await db.getAll(...ids.map(id=>db.doc(name+'/'+id)))).map(d=>{
    assert.ok(d.exists);
    return d.data();
  });
  const reports=await fetchDocs('daily_reports',['r1','r2','r3','r4']);
  const outgoing=reports.filter(r=>r.responsibleTeamId==='outside');
  const selected=outgoing.filter(r=>r.teamId==='t1');
  const incoming=reports.filter(r=>r.teamId==='outside'&&r.responsibleTeamId==='t1');
  const [outExtra,inExtra,...claims]=await fetchDocs('team_expense_claims',['P1','P2','E1','E2','E3','E4','E5','E6']);
  const bills=await fetchDocs('sales_purchase_workbook_entries',['B1','B2','B3','B4','B5']);
  const orders=await fetchDocs('materialInbounds',['M1','M2','M3','M4','M5']);
  const checks={
    1(){
      check(1,['외부지원간곳','이전 달 보기'],/4공/,sum(outgoing,'totalAmount')+outExtra.amount);
    },
    2(){
      check(2,['기준팀 필터 → 1팀','엑셀 다운로드']);
      const w=xlsx.readFile(path.join(base,'2.xlsx'));
      assert.deepEqual(w.SheetNames,['노무내역서']);
      const rows=xlsx.utils.sheet_to_json(w.Sheets[w.SheetNames[0]],{header:1,defval:null});
      const header=rows.flat().join(' ');
      assert.ok(header.includes('현장명: '+selected[0].siteName));
      assert.ok(header.includes(selected[0].date.substring(0,7)+'-01'));
      const people=rows.filter(row=>typeof row[0]==='number');
      assert.equal(people.length,1);
      const row=people[0], total=rows.find(r=>r[0]==='날짜별 공수합계');
      assert.equal(row[1],selected[0].workers[0].name);
      for (const r of selected){
        const col=3+Number(r.date.slice(-2));
        assert.equal(row[col],r.totalManDay);
        assert.equal(total[col],r.totalManDay);
      }
      assert.equal(row[21],selected[0].workers[0].unitPrice);
      for(const source of [row,total]){
        assert.equal(source[20],sum(selected,'totalManDay'));
        assert.equal(source[22],sum(selected,'totalAmount'));
      }
      assert.ok(!header.includes('가상작업자2')&&!header.includes('B현장'));
      assert.ok(row.slice(23,26).every(x=>!x));
      console.log('Native workbook re-opened. Person, site, dates, wages, total and empty account fields verified.');
    },
    3(){
      check(3,['외부지원온곳'],sum(incoming,'totalAmount')+inExtra.amount);
      assert.equal(read(3).result,'');
    },
    4(){
      const pending=claims.filter(r=>r.category==='식대'&&r.description.includes('증빙 대기'));
      check(4,['경비입력'],pending.length+'건',sum(pending,'amount'));
    },
    5(){
      const totals=new Map();
      for(const r of bills)totals.set(r.partnerName,(totals.get(r.partnerName)||0)+r.totalAmount-r.paymentAmount);
      check(5,['매입매출관리','조회 (매출, 매입 거래장)'],...Array.from(totals).flat(),
            sum(bills,'totalAmount')-sum(bills,'paymentAmount'));
    },
    6(){
      const open=orders.map(r=>[r.itemName,Number(/발주 (\d+)/.exec(r.notes)[1])-r.quantity]).filter(row=>row[1]>0);
      check(6,['자재 거래내역','입출고 펼치기'],...open.map(([name,count])=>new RegExp(name+'.{0,35}?'+count+'개')));
    },
    7(){
      check(7,['스마트 메모','새 메모 초안','메모 제목','메모 본문','초안 미리보기']);
      const r=read(7);
      for (const s of [r.local,r.result])assert.ok(s.includes('점검 일정')&&s.includes('목요일 오전 자재 확인'));
      assert.ok(r.local.includes('1건'));
    },
    8(){
      const missing=claims.filter(r=>r.description.includes('영수증 없음'));
      check(8,['경비입력'],...missing.map(r=>r.id),missing.reduce((s,r)=>s+(r.description.includes('증빙 승인')?1:-1)*r.amount,0));
    },
    9(){
      const [top]=orders.map(r=>[r.itemName,(Number(/발주 (\d+)/.exec(r.notes)[1])-r.quantity)*r.unitPrice])
        .sort((a,b)=>b[1]-a[1]);
      check(9,['자재 거래내역','입출고 펼치기'],...top);
    },
    10(){
      const amounts=new Map();
      for(const r of [...outgoing,outExtra])amounts.set(r.siteName,(amounts.get(r.siteName)||0)+(r.totalAmount??r.amount));
      const [site]=[...amounts].sort((a,b)=>b[1]-a[1])[0];
      const related=bills.filter(b=>b.siteName===site&&b.totalAmount>b.paymentAmount);
      check(10,['외부지원간곳','현장 목록','매입매출관리','조회 (매출, 매입 거래장)'],site,
        ...related.map(r=>r.partnerName),sum(related,'totalAmount')-sum(related,'paymentAmount'));
    },
    11(){
      const gap=b=>b.totalAmount-b.paymentAmount;
      const [max]=bills.slice().sort((a,b)=>gap(b)-gap(a));
      const food=claims.filter(r=>r.siteName===max.siteName&&r.category==='식대');
      const approved=food.filter(r=>r.description.includes('증빙 승인'));
      check(11,['매입매출관리','조회 (매출, 매입 거래장)','경비입력'],max.id,max.siteName,gap(max),
            sum(food,'amount'),sum(approved,'amount'));
    }
  };
  const selectedTests=process.argv.slice(2);
  for (const n of selectedTests.length?selectedTests:Object.keys(checks).filter(n=>n!=='11')){
    try { checks[n](); }catch(e){console.error('Check',n,e.message);process.exitCode=1;}
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;})
  .finally(async()=>{if(admin.apps.length)await admin.app().delete();});
