import * as admin from 'firebase-admin';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import PDFDocument = require('pdfkit');
import {inLab} from '../monthlySupport/access';
import {check,denied} from '../menuReports/table';

const digest=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
const owner='cy-agent-demo-dev';
export type Revision='V1'|'V2';
export function practiceOriginal(version:Revision='V1'){
  if(!inLab())return denied();
  return admin.firestore().doc('server_settings/ai_workspace/practice_files/D1_'+version);
}

// Called only by explicit fixture setup. Never reconstruct a missing original on download.
export async function seedIssuedDocument(){
  for(const version of ['V1','V2'] as const)await seedVersion(version);
}
async function seedVersion(version:Revision){
  const ref=practiceOriginal(version);
  if((await ref.get()).exists)return;
  const doc=new PDFDocument({autoFirstPage:false,info:{Title:'DEV D1 '+version}});
  doc.registerFont('kr',readFileSync(require.resolve('@fontsource/noto-sans-kr/files/noto-sans-kr-korean-400-normal.woff')));
  const chunks:Buffer[]=[];
  const buffer=new Promise<Buffer>((resolve,reject)=>{
    doc.on('data',chunk=>chunks.push(chunk)).on('end',()=>resolve(Buffer.concat(chunks))).on('error',reject);
  });
  const issued=version==='V1';
  for(const [i,label] of [issued?'P1-A  출입구 남측':'P1-A  출입구 동측','P1-B  보관실'].entries()){
    doc.addPage({size:'A4',margin:0});
    doc.rect(0,0,596,8).fill('#00786f').font('kr').fontSize(12).fillColor('#12665d').text('청연  /  가상 실습 자료',42,36);
    doc.fontSize(24).fillColor('#173650').text('구획도   D1   '+version,42,80);
    doc.fontSize(14).text((issued?'발행 원본   ':'수정 원본   ')+(i+1)+' / 2',412,90);
    doc.rect(44,160,508,424).lineWidth(2).stroke('#193348');
    for(const [n,title] of ['A','B'].entries()){
      const x=60+244*n;
      doc.rect(x,182,230,318).fillAndStroke(n===i?'#d3f4ee':'#f3f6f8','#395e6b');
      doc.fontSize(28).fillColor(n===i?'#006355':'#68818b').text(title,x+98,306);
    }
    if(issued)doc.lineWidth(5).moveTo(152,480).lineTo(152,562).stroke('#00786f');
    else doc.lineWidth(5).moveTo(274,370).lineTo(312,370).stroke('#00786f');
    doc.fontSize(18).fillColor('#173650').text(label,44,626);
    doc.fontSize(11).fillColor('#546777').text('가상 구획 예시입니다. 시공이나 실제 발행 업무에 사용할 수 없습니다.',44,758);
  }
  doc.end();
  const bytes=await buffer;
  await ref.create({file:'D1',version,uid:owner,company:'home',allowed:true,pages:2,digest:digest(bytes),bytes});
}
export function checkedOriginal(snapshot:FirebaseFirestore.DocumentSnapshot,uid:string,version:Revision='V1'){
  const r=snapshot.data();
  check(r,'발행 PDF 원본을 찾지 못했습니다. 파일을 확인하고 다시 요청하세요.');
  if(r.uid!==uid||uid!==owner||r.company!=='home'||r.allowed!==true)return denied();
  check(r.file==='D1'&&r.version===version&&r.pages===2&&Buffer.isBuffer(r.bytes)&&r.bytes.length<=512*1024&&
    digest(r.bytes)===r.digest,'발행 원본 판본이나 내용이 달라져 묶음을 만들 수 없습니다.');
  return {file:r.file as string,version:r.version as string,digest:r.digest as string,pages:2,bytes:r.bytes as Buffer};
}
