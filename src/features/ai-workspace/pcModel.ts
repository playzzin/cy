import {hubRequest} from './workHubModel';

export type Channel='kakao'|'email';
export type Viewer='explorer'|'aside'|'office'|'browser'|'verify';
export type Kind='folder'|'copy'|'move'|'rename'|'open'|'send';
export type LocalFile={id:string;format:'xlsx'|'pdf';name:string;folder:string;created:number;size:number;label:string;summary:string};
export type Dispatch={channel:Channel;recipient:string;subject:string;message:string;attachments:string[]};
export type Receipt=Dispatch&{id:string;time:number;bytes:number};
export type Review={ticket:string;expires:number;kind:Kind|'report';model:string;title:string;destination:string;names:string[];
  files:LocalFile[];views:Dispatch[];detail:string;targets:Channel[];folderNew:boolean;viewer:string};
export type Result={ids:string[];note:string;receipts:string[];next:Channel[];preview:Viewer|''};
export type PCState={root:string;folders:string[];files:LocalFile[];receipts:Receipt[];tools:string[];months:string[];
  review?:Review;result?:Result;match?:{query:string;ids:string[];folders:string[];model:string}};
export const channelName=(c:Channel)=>c==='email'?'이메일':'카카오톡';
export const examples=[
  ['저장하고 전달','지난달 외부지원간 노무내역서를 엑셀과 PDF로 만들어 “정산” 폴더에 저장하고 카카오톡 나에게와 이메일로 보내줘'],
  ['원장 대조 후 전달','지난달 외부지원 노무내역서를 엑셀과 PDF로 만들어 “검토” 폴더에 저장하고 Excel에서 원장과 대조한 뒤 이메일로 보내줘'],
  ['1팀 PDF','지난달 1팀 외부지원 노무내역서를 PDF로 만들어 “검토” 폴더에 저장해줘'],
  ['파일 찾기','PC에서 “외부지원” 파일 찾아줘'],
  ['새 폴더','“월말 확인” 폴더를 만들어줘'],
  ['선택 파일 이동','선택한 파일을 “보관” 폴더로 옮겨줘'],
  ['폴더 열기','“정산” 폴더를 열어줘']
];
export const pcQuestion=(value:string)=>{
  const command=value.normalize('NFKC').replace(/["“‘'「『][^"“”‘’'「」『』]+["”’'」』]/g,' ');
  return /(?:\bpc\b|폴더|파일\s*(?:찾|이동|복사|이름)|어사이드|브라우저로|엑셀로\s*열|(?:엑셀|excel)에서.{0,15}(?:대조|검증))/i.test(command)||
    (/카카오톡|카톡|이메일/.test(command)&&/보내|전송|발송|전달/.test(command));
};
export const pcCall=(action:string,data:object={})=>hubRequest<PCState>(action,data);
export async function submitOnce(ticket:string){
  try{return await pcCall('pcApprove',{ticket,confirmed:true});}
  catch(error){
    const code=String((error as {code?:string})?.code);
    if(!/unavailable|internal|deadline-exceeded|unknown|network-request-failed/.test(code))throw error;
    // A lost approval response is not permission to open another app or send again.
    const outcome=await hubRequest<PCState&{pending?:boolean}>('pcCheck',{ticket});
    if(!outcome.result||outcome.pending)throw Error('결과를 확인하지 못했습니다. 새로고침 후 파일과 수신함을 확인하세요.');
    return outcome;
  }
}
export async function readVerified(f:LocalFile){
  const {file,base64}=await hubRequest<{file:LocalFile;base64:string}>('pcRead',{id:f.id});
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  if(file.id!==f.id||file.name!==f.name||file.format!==f.format||file.size!==f.size||bytes.length!==file.size||
    !(f.format==='pdf'?base64.startsWith('JVBERi0'):base64.startsWith('UEsD')))throw Error('파일을 다시 확인해 주세요.');
  return new Blob([bytes],{type:f.format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
