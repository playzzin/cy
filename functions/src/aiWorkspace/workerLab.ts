import {randomInt} from 'node:crypto';
import {WorkerDocumentKind} from '../workerDocumentAnalysis';

// The client cannot submit document bytes, text, file URLs or an arbitrary company.
export function workerLabEnabled(){
  const env=process.env;
  return ['cy-erp-staging-9c1e4','demo-cy-agent-workers'].includes(env.GCLOUD_PROJECT||'')&&
    [env.FIREBASE_AUTH_EMULATOR_HOST,env.FIRESTORE_EMULATOR_HOST,env.FIREBASE_STORAGE_EMULATOR_HOST]
      .every(host=>/^127\.0\.0\.1:\d+$/.test(host||''));
}

export const scenarios=['normal','missing','mismatch','partial','repeat'] as const;
export type Scenario=typeof scenarios[number];
export type Sample={scenario:Scenario;bank:boolean;seed:string};
export function newSeed(){
  return String(randomInt(100000,1000000));
}
export function practiceFields(sample:Sample){
  const {seed,bank,scenario}=sample;
  const name='가상'+'새해푸른가여누리하이'[Number(seed[0])]+'별봄찬빛온결솔람빈원'[Number(seed[1])];
  const tail=seed.slice(2);
  return {name,address:'가상시 연습구 새길 10',contact:'0100000'+tail,
    bankName:bank?'가상은행':'',accountHolder:bank?(scenario==='mismatch'?'가상다름':name):'',
    accountNumber:bank?'0001000'+tail:''};
}

// Only server-generated exercise sheets. No portraits, ID numbers, government marks or real accounts.
export async function practiceDocuments(sample:Sample){
  const {createCanvas,GlobalFonts}=await import('@napi-rs/canvas');
  if(!GlobalFonts.has('CY Practice')){
    const font=require.resolve('@fontsource/noto-sans-kr/files/noto-sans-kr-korean-500-normal.woff');
    GlobalFonts.registerFromPath(font,'CY Practice');
  }
  const fields=practiceFields(sample);
  function draw(kind:WorkerDocumentKind){
    const bank=kind==='bank';
    const canvas=createCanvas(880,528),ctx=canvas.getContext('2d');
    const accent=bank?'#086558':'#1b4668';
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,880,528);
    ctx.fillStyle=accent;ctx.fillRect(0,0,880,110);
    ctx.fillStyle='#ffffff';ctx.font='39px "CY Practice", "Malgun Gothic", sans-serif';
    ctx.fillText(bank?'통장 연습 서식':'신분증 연습 서식',44,70);
    ctx.font='28px "CY Practice", "Malgun Gothic", sans-serif';ctx.fillText('가상 자료',697,67);
    const rows=bank?[
      ['은행',fields.bankName],['예금주',fields.accountHolder],
      ['계좌번호',sample.scenario==='partial'?'000-1000-****':'000-1000-'+fields.accountNumber.slice(-4)]
    ]:[
      ['성명',fields.name],['주소',fields.address],
      ['본인 연락처',sample.scenario==='missing'?'미기재':'010-0000-'+fields.contact.slice(-4)]
    ];
    for(const [i,[label,value]] of rows.entries()){
      const y=188+i*104;
      ctx.font='32px "CY Practice", "Malgun Gothic", sans-serif';
      ctx.fillStyle='#4c6378';ctx.fillText(label,44,y);
      ctx.font='38px "CY Practice", "Malgun Gothic", sans-serif';
      ctx.fillStyle='#122f43';ctx.fillText(value,288,y);
      ctx.fillStyle='#dbe3ec';ctx.fillRect(44,y+28,792,2);
    }
    ctx.font='26px "CY Practice", "Malgun Gothic", sans-serif';
    ctx.fillStyle=accent;ctx.fillText('청연 ERP 연습용  ·  실제 증빙으로 사용할 수 없습니다.',44,490);
    return {kind,contentType:'image/png',base64:canvas.toBuffer('image/png').toString('base64')};
  }
  return [draw('identity'),...(sample.bank?[draw('bank')]:[])];
}
