import * as admin from 'firebase-admin';
import {createHash} from 'node:crypto';
import {inLab} from '../monthlySupport/access';
import {check,denied} from '../menuReports/table';
import type {Data,Plan} from './model';
import type {EvidencePreview} from './drawingSources';

// Real source files for the isolated exercise. These drawings do not depict real projects.
const assets=[
  {id:'P1',version:1,site:'H1',origin:'실습 사진 1',phase:'반입'},
  {id:'P2',version:1,site:'H1',origin:'실습 사진 2',phase:'조립'},
  {id:'P3',version:1,site:'H1',origin:'실습 사진 3',phase:''},
  {id:'IMG2',version:3,site:'H1',origin:'가상 현장 A',phase:'준공'}
];
const fixtures=()=>{
  if(!inLab())return denied();
  return admin.firestore().collection('server_settings/ai_workspace/practice_files');
};
const digest=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
export async function seedPracticePhotos(){
  const dest=fixtures();
  const {createCanvas,GlobalFonts}=await import('@napi-rs/canvas');
  if(!GlobalFonts.has('CY Practice'))GlobalFonts.registerFromPath(require.resolve('@fontsource/noto-sans-kr/files/noto-sans-kr-korean-500-normal.woff'),'CY Practice');
  for(const item of assets){
    const ref=dest.doc(item.id+'_V'+item.version);
    if((await ref.get()).exists)continue;
    const canvas=createCanvas(640,360),ctx=canvas.getContext('2d');
    const block=(x:number,y:number,w:number,h:number,color:string)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
    block(0,0,640,360,'#e8f3f9');block(0,245,640,115,'#bfcdd1');
    for(let i=0;i<7;i++)block(20+90*i,124+25*(i%3),75,126-25*(i%3),'#d1e3ea');
    if(item.id==='P1'){
      block(90,210,447,40,'#223f5c');block(411,107,116,113,'#168278');block(452,119,63,46,'#f7feff');
      for(let i=0;i<3;i++)block(120,116+i*31,261,26,i===1?'#be7127':'#df9d3b');
      for(const x of [164,451]){
        ctx.beginPath();ctx.arc(x,251,37,0,2*Math.PI);ctx.fillStyle='#233a4a';ctx.fill();
        ctx.beginPath();ctx.arc(x,251,14,0,2*Math.PI);ctx.fillStyle='#e6eaea';ctx.fill();
      }
    }else if(item.id==='P2'||item.id==='IMG2'){
      const complete=item.id==='IMG2';
      block(135,78,370,194,complete?'#276575':'#edf3f4');
      for(let i=0;i<5;i++){
        if(!complete)block(135+i*90,65,9,224,'#22516a');
        for(let j=0;j<3;j++)block(149+i*70,96+j*58,55,37,complete?'#ceeaf5':'#9dc8cc');
      }
      if(!complete)for(let i=0;i<4;i++)block(107,80+62*i,410,8,'#ce792a');
    }else{
      for(let i=0;i<5;i++)block(78+62*i,104+18*i,235,32,i%2?'#618392':'#8d6c45');
    }
    block(0,0,640,52,'#18344b');block(0,310,640,50,'#14334a');
    ctx.font='bold 22px "CY Practice"';ctx.fillStyle='#fff';
    ctx.fillText('가상 실습 이미지  /  '+item.id+'  v'+item.version,20,34);
    ctx.fillText(item.origin+'    '+(item.phase||'공정 미확인'),20,343);
    const bytes=canvas.toBuffer('image/png');
    await ref.create({...item,uid:'cy-agent-demo-dev',company:'home',allowed:true,approved:item.id==='IMG2',bytes,digest:digest(bytes)});
  }
}
export async function photoSources(tx:FirebaseFirestore.Transaction,uid:string,job:string,d:Data){
  if(!['S078','S086','S088'].includes(job))return undefined;
  const dest=fixtures(),media:EvidencePreview[]=[];
  const works=job==='S078';
  for(const a of assets.filter(item=>(item.id!=='IMG2')===works)){
    const file=(await tx.get(dest.doc(a.id+'_V'+a.version))).data();
    check(file,'가상 이미지 원본이 없습니다. 대조와 반영을 중단했습니다.');
    if(file.uid!==uid||file.company!=='home'||file.allowed!==true)return denied();
    check(file.id===a.id&&file.version===a.version&&file.site===a.site&&file.origin===a.origin&&file.phase===a.phase&&
      Buffer.isBuffer(file.bytes)&&file.bytes.length<=128*1024&&file.digest===digest(file.bytes),
      '등록된 이미지와 판본 또는 내용이 다릅니다.');
    if(works){
      const rows=d.photos.filter(r=>r.id===a.id);
      check(rows.length===1&&rows[0].origin===a.origin&&rows[0].phase===file.phase&&
        (rows[0].version===undefined||rows[0].version===a.version)&&
        (rows[0].site===undefined||a.site===rows[0].site),'사진 원본과 목록의 공정·현장·판본이 다릅니다. 원본을 확인하세요.');
    }else if(file.approved!==true)return denied();
    media.push({id:a.id,caption:a.origin+' · '+a.id+' v'+a.version+' · '+a.site,
      png:file.bytes.toString('base64'),digest:file.digest});
  }
  return {visible:(plan:Plan)=>{
    const ids=new Set(plan.rows.filter(r=>job!=='S088'||r[4]==='검토 가능').map(r=>{
      if(works)return String(r[0]);
      const file=assets.find(a=>a.id==='IMG2')!;
      check(job==='S086'?r[2]===file.id&&r[3]===file.version&&String(r[4]).endsWith(' · '+file.site):
        r[3]===file.id+' v'+file.version&&r[5]===file.site,'승인된 현장과 사진 판본을 다시 확인하세요.');
      return file.id;
    }));
    const selected=media.filter(m=>ids.has(m.id));
    check(selected.length===ids.size,'선택한 사진 원본을 확인하세요.');
    return selected;
  },media};
}
