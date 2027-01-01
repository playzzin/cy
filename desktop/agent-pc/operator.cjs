'use strict';
// Deliberately separate from the ERP API. The lab process never reads OAuth grants.
// A trusted operator can review a single previously approved item locally.
const fs=require('node:fs/promises');
const path=require('node:path');
const readline=require('node:readline/promises');
const {safeBytes,ensure,hash}=require('./storage.cjs');
const {dispatchProvider,encodeDelivery}=require('./delivery.cjs');

async function review(root,id,email,now=Date.now()){
  ensure(/^[0-9a-f-]{36}$/.test(id),'수신함에 표시된 전체 확인 번호를 사용하세요.');
  const outbox=path.join(root,'.outbox');
  for(const dir of [root,outbox])ensure(await fs.realpath(dir)===dir);
  const db=JSON.parse((await safeBytes(path.join(root,'.catalog.json'))).toString('utf8'));
  const item=db.receipts.find(v=>v.id===id);
  ensure(item&&item.time<=now&&now-item.time<180000,'3분 내 승인한 가상 수신함 항목만 확인할 수 있습니다.');
  const mail=item.channel==='email';
  const stored=await safeBytes(path.join(outbox,id+(mail?'.eml':'.json')));
  ensure(hash(stored)===item.hash&&typeof item.message==='string'&&item.message.startsWith('[가상 자료] ')&&
    typeof item.subject==='string'&&item.subject==='[청연 실습] 외부지원 내역'&&
    !/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e]/.test(item.message),'승인 기록이 달라졌습니다.');
  const recipient=mail?email:'나에게';
  ensure(!mail||typeof email==='string'&&!email.toLowerCase().endsWith('.test'),'실제 수신자를 PC에서 별도로 지정하세요.');
  const parts=[];
  if(mail){
    ensure([1,2].includes(item.parts.length));
    for(const part of item.parts){
      const file=db.files.find(f=>f.name===part.name&&f.hash===part.hash);
      ensure(file&&/^[가-힣ㄱ-ㅎㅏ-ㅣa-z0-9 _()-]+$/i.test(file.folder)&&
        /^[가-힣ㄱ-ㅎㅏ-ㅣa-z0-9 _()-]+\.(xlsx|pdf)$/i.test(file.name)&&['xlsx','pdf'].includes(file.format));
      const dir=path.join(root,file.folder);
      ensure(await fs.realpath(dir)===dir);
      const bytes=await safeBytes(path.join(dir,file.name));
      ensure(hash(bytes)===part.hash&&stored.includes(bytes.toString('base64').match(/.{1,76}/g).join('\r\n')),'첨부 내용이 변경됐습니다.');
      parts.push({...file,bytes});
    }
    ensure(stored.includes(Buffer.from(item.message).toString('base64').match(/.{1,76}/g).join('\r\n')));
  }
  const bytes=encodeDelivery(item,parts,recipient);
  if(!mail)ensure(bytes.equals(stored));
  return {channel:item.channel,id,recipient,subject:item.subject,message:item.message,attachments:item.attachments,bytes,
    source:item.hash,approvedDigest:hash(bytes),until:item.time+180000};
}
async function sendReviewed(root,job,token,confirmation,request,clock=Date.now){
  ensure(token&&confirmation==='실제 발송 '+job.id&&job.until>clock()&&hash(job.bytes)===job.approvedDigest,'발송 조건을 확인하세요.');
  const dir=path.join(root,'.outbox');
  ensure(await fs.realpath(dir)===dir);
  const lock=path.join(dir,job.id+'.dispatch');
  // Reserve before calling the provider. Never repeat an ambiguous delivery.
  await fs.writeFile(lock,JSON.stringify({at:clock(),state:'pending',proof:job.approvedDigest}),{flag:'wx',mode:0o600});
  const result=await dispatchProvider({...job,token},request);
  await fs.writeFile(lock+'.result',JSON.stringify({at:clock(),state:'accepted',result}),{flag:'wx',mode:0o600});
  return result;
}

async function main(){
  const [mode,id]=process.argv.slice(2);
  ensure(process.stdin.isTTY&&process.stdout.isTTY&&['--preview','--live'].includes(mode),'이 작업은 검토용 PC 터미널에서만 사용할 수 있습니다.');
  const root=path.resolve(__dirname,'../../artifacts/agent-pc-lab');
  const first=await review(root,id,process.env.CY_PC_EMAIL_TO);
  console.log('실제 수신자',first.recipient,'\n',first.channel==='email'?first.subject:'카카오톡 · ERP 링크 https://cyerp.co.kr/reports/ai-workspace',
    '\n',first.message,'\n첨부',first.attachments.join(', ')||'없음');
  if(mode==='--preview')return;
  const rl=readline.createInterface({input:process.stdin,output:process.stdout});
  const answer=await rl.question('위 수신자에게 보내려면 실제 발송 '+id+' 입력 (그 외 취소) ').finally(()=>rl.close());
  if(answer!=='실제 발송 '+id){console.log('취소했습니다.');return;}
  const latest=await review(root,id,process.env.CY_PC_EMAIL_TO);
  for(const k of ['channel','recipient','subject','message','attachments','source','until'])
    ensure(JSON.stringify(latest[k])===JSON.stringify(first[k]));
  await sendReviewed(root,first,first.channel==='email'?process.env.CY_PC_GMAIL_ACCESS_TOKEN:process.env.CY_PC_KAKAO_ACCESS_TOKEN,answer);
  console.log('서비스 접수 확인 완료');
}
if(require.main===module)main().catch(e=>{
  console.error(e.name==='PCReviewError'?e.message:e.code==='EEXIST'?'이미 시도한 항목입니다. 전송 내역을 확인하세요.':'접수 미확인 · 재시도하기 전에 해당 채널을 확인하세요.');
  process.exitCode=1;
});
module.exports={review,sendReviewed};
