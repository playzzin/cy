import * as admin from 'firebase-admin';
import {newSeed,practiceDocuments} from './workerLab';
import {IntakeKind,reject} from './intakeFields';

export function intakeLab(){
  const env=process.env;
  return ['cy-erp-staging-9c1e4','demo-cy-agent-intake'].includes(env.GCLOUD_PROJECT||'')&&
    admin.app().options.projectId===env.GCLOUD_PROJECT&&
    [env.FIRESTORE_EMULATOR_HOST,env.FIREBASE_AUTH_EMULATOR_HOST,env.FIREBASE_STORAGE_EMULATOR_HOST]
      .every(h=>/^127\.0\.0\.1:\d+$/.test(h||''));
}

// Generate documents only. No field values or derived answers are sent to the form.
export async function practiceIntake(kind:IntakeKind){
  if(!intakeLab())reject('permission-denied','가상 자료는 로컬 실습 환경에서만 사용할 수 있습니다.');
  const seed=newSeed();
  if(kind==='worker'){
    const [file]=await practiceDocuments({scenario:'normal',bank:false,seed});
    return {file};
  }
  const {createCanvas,GlobalFonts}=await import('@napi-rs/canvas');
  if(!GlobalFonts.has('CY Practice'))GlobalFonts.registerFromPath(
    require.resolve('@fontsource/noto-sans-kr/files/noto-sans-kr-korean-500-normal.woff'),'CY Practice');
  const canvas=createCanvas(800,640),ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,800,640);
  ctx.fillStyle='#0a6559';
  ctx.fillRect(0,0,800,106);
  function line(text:string,y:number,size=32,x=50,color='#132f46'){
    ctx.fillStyle=color;
    ctx.font=size+'px "CY Practice", "Malgun Gothic", sans-serif';
    ctx.fillText(text,x,y);
  }
  line('영수증   /   가상 현장식당',68,40,48,'#fff');
  const day=new Date(Date.now()+32400000).toISOString().slice(0,10);
  line('거래일   '+day,173);
  line('거래 구분   정상 결제',233);
  line('점심 식사     1인분',323);
  line('13,500 원',323,32,530);
  ctx.fillStyle='#d2e5df';ctx.fillRect(50,363,700,3);
  line('최종 결제 금액',425,36);
  line('13,500 원',425,36,515);
  line('결제 수단   현금',495);
  line('연습용 가상 자료  ·  실제 사용 불가   #'+seed,590,26,48,'#48697e');
  return {file:{contentType:'image/png',base64:canvas.toBuffer('image/png').toString('base64')}};
}
