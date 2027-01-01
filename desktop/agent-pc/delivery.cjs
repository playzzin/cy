'use strict';
const {randomUUID}=require('node:crypto');
const {ensure,hash}=require('./storage.cjs');

const recipient='office@cy.example.test';
const mime={xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pdf:'application/pdf'};
function mailBytes(to,subject,body,attachments){
  ensure(/^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9.-]{1,150}\.[A-Za-z]{2,24}$/.test(to));
  const b='CY-'+randomUUID(),encode=s=>Buffer.from(s).toString('base64').match(/.{1,76}/g).join('\r\n');
  const parts=['To: '+to,'Subject: =?UTF-8?B?'+Buffer.from(subject).toString('base64')+'?=',
    'MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="'+b+'"','',
    '--'+b,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',encode(body)];
  for(const {name,format,bytes} of attachments){
    ensure(mime[format]&&name.endsWith('.'+format)&&!/\r|\n/.test(name));
    // In extended MIME parameters, literal parentheses introduce a comment.
    const filename=encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
    parts.push('--'+b,'Content-Type: '+mime[format],"Content-Disposition: attachment; filename*=UTF-8''"+filename,
      'Content-Transfer-Encoding: base64','',encode(bytes));
  }
  return Buffer.from(parts.concat('--'+b+'--','').join('\r\n'));
}
function draft(channel,files){
  ensure(['kakao','email'].includes(channel)&&files.length>0);
  const message='[가상 자료] '+[...new Set(files.map(f=>f.label+'\n'+f.summary))].join('\n');
  ensure(message.length<=190,'전달할 문서가 많습니다. 한 달씩 선택하세요.');
  return {channel,recipient:channel==='email'?recipient:'나에게',subject:'[청연 실습] 외부지원 내역',message,
    attachments:channel==='email'?files.map(f=>f.name):[]};
}
function encodeDelivery(view,attachments,to=recipient){
  if(view.channel==='email'){
    ensure(JSON.stringify(view.attachments)===JSON.stringify(attachments.map(a=>a.name)));
    return mailBytes(to,view.subject,view.message,attachments);
  }
  ensure(view.channel==='kakao'&&!view.attachments.length);
  const url='https://cyerp.co.kr/reports/ai-workspace';
  return Buffer.from(JSON.stringify({object_type:'text',text:view.message,link:{web_url:url,mobile_web_url:url},button_title:'ERP 열기'}));
}
// A lab receipt means delivery to the isolated inbox, never acceptance by a provider.
// Store the exact MIME bytes / text template to allow independent inspection.
async function acceptLocal(store,view,attachments,now){
  const bytes=encodeDelivery(view,attachments);
  const receipt={...view,id:randomUUID(),time:now,bytes:bytes.length,
    parts:view.channel==='email'?attachments.map(a=>({name:a.name,hash:hash(a.bytes)})):[]};
  await store.record(receipt,bytes);
  return receipt;
}

// Optional operator-side adapter. Nothing in the lab calls the network.
// The recipient, scoped OAuth and UI confirmation must come from the trusted host.
async function dispatchProvider({channel,recipient:to,bytes,approvedDigest,token},request=fetch){
  ensure(token&&typeof token==='string'&&approvedDigest===hash(bytes));
  const mail=channel==='email';
  if(mail)ensure(to!==recipient&&!to.endsWith('.test')&&bytes.toString('utf8',0,4+to.length+2)==='To: '+to+'\r\n');
  else ensure(channel==='kakao'&&to==='나에게'&&JSON.parse(bytes.toString('utf8')).object_type==='text');
  const endpoint=mail?'https://gmail.googleapis.com/gmail/v1/users/me/messages/send':'https://kapi.kakao.com/v2/api/talk/memo/default/send';
  const response=await request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{Authorization:'Bearer '+token,'Content-Type':mail?'application/json':'application/x-www-form-urlencoded;charset=utf-8'},
    body:mail?JSON.stringify({raw:bytes.toString('base64url')}):new URLSearchParams({template_object:bytes.toString('utf8')})});
  const answer=await response.json();
  ensure(response.ok&&(mail?typeof answer.id==='string'&&answer.id:answer.result_code===0),
    '발송 결과가 확인되지 않았습니다. 다시 보내기 전에 발송함을 확인하세요.');
  return mail?{id:answer.id}:{result_code:0};
}
module.exports={draft,encodeDelivery,acceptLocal,dispatchProvider};
