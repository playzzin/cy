import * as admin from 'firebase-admin';
import {digest,reject} from './intakeFields';
import {Page} from './screenRoute';

type Doc=FirebaseFirestore.DocumentSnapshot;
type Fields=Record<string,string>;
export const store={todo:'tasks',memo:'smart_memos',company:'companies',team:'teams'};
export const version=(d:Doc)=>digest(JSON.stringify([d.ref.path,d.updateTime?.seconds,d.updateTime?.nanoseconds]));
export const validId=(s:unknown):s is string=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(s);
export const invalid=(message='입력 항목을 확인해 주세요.'):never=>reject('invalid-argument',message);
export function owns(doc:Doc,page:Page,uid:string){
  const d=doc.data();
  if(!d||d.deletedAt||d.isDeleted)return false;
  if(page==='todo')return d.createdById===uid&&d.status==='요청'&&!d.automation?.autoRun;
  if(page==='memo')return d.userId===uid&&d.scope==='private'&&!d.isLocked&&!d.sharedWith?.length&&!d.isShared&&['text','checklist'].includes(d.type);
  // Avoid renaming linked master data. Only edit records created by this demo.
  return d.screenDemoOwner===uid&&doc.id.startsWith('cy-screen-')&&(page!=='team'||d.type==='지원팀'&&d.companyName==='외부팀'&&!d.companyId);
}
export function selected(d:Doc,page:Page):Fields{
  const f=d.data()!;
  if(page==='company')return {title:f.name,category:f.type};
  if(page==='team')return {title:f.name};
  if(page==='todo')return {title:f.title,date:f.dueDate||'',priority:f.priority||'보통'};
  return {title:f.title,priority:({low:'낮음',medium:'보통',high:'높음'} as Fields)[f.priority]||'보통'};
}
function clean(value:unknown,detail:boolean){
  if(typeof value!=='string')return invalid();
  const s=value.normalize('NFKC').trim();
  const check=detail?s.replace(/\n/g,' '):s;
  if(s.length>(detail?240:80)||/^[=+@-]|[\p{Cc}\p{Cf}<>@]|(?:\d[\s.-]*){9}|계좌번호|주민번호|비밀번호|https?:|www\./iu.test(check))
    return invalid('연락처·인증 정보·수식·링크를 제외하고 가상 값만 입력하세요.');
  return s;
}
export function validateFields(page:Page,edit:boolean,input:unknown):Fields{
  const expected=page==='todo'?['title','date','priority']:page==='memo'?['title','priority']:page==='company'?['title','category']:['title'];
  if(!edit&&(page==='todo'||page==='memo'))expected.push('detail');
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join()!==expected.sort().join())return invalid();
  const data:Fields=Object.fromEntries(expected.map(key=>[key,clean((input as Fields)[key],key==='detail')]));
  if(!data.title)return invalid('제목 또는 이름을 확인해 주세요.');
  if(page==='todo'&&(data.date&&(!/^20\d\d-\d\d-\d\d$/.test(data.date)||!Number.isFinite(Date.parse(data.date))||
    new Date(data.date).toISOString().slice(0,10)!==data.date)||!['보통','긴급'].includes(data.priority)))return invalid('마감일과 우선순위를 확인해 주세요.');
  if(page==='memo'&&!['보통','높음','낮음'].includes(data.priority))return invalid();
  if(page==='company'&&!['미지정','시공사','협력사','건설사','임대사','기타'].includes(data.category))return invalid('올바른 회사 구분을 선택해 주세요.');
  return data;
}
export function changes(p:Page,values:Fields,edit:boolean){
  const {title,detail,priority,category,date}=values;
  if(p==='company')return {name:title,type:category};
  if(p==='team')return {name:title};
  if(p==='todo')return {title,priority,dueDate:date,...(edit?{}:{description:detail})};
  return {title,priority:({'낮음':'low',보통:'medium',높음:'high'} as Fields)[priority],...(edit?{}:{content:detail})};
}
export function creation(p:Page,uid:string,name:string,now:number,id:string){
  const stamp=admin.firestore.Timestamp.fromMillis(now);
  const common={createdAt:stamp,updatedAt:stamp};
  if(p==='todo')return {createdById:uid,createdBy:name,assignee:name,status:'요청',createdAt:new Date(now).toISOString(),
    comments:[],images:[],image:null,automation:{mode:'manual',autoRun:false}};
  if(p==='memo')return {...common,userId:uid,scope:'private',type:'text',color:'white',order:now,x:0,y:0,w:4,h:4,isPinned:false,checklistItems:[]};
  if(p==='company')return {...common,status:'active',code:'DEMO-'+id.slice(-12),screenDemoOwner:uid,color:'#4f46e5'};
  return {...common,status:'active',screenDemoOwner:uid,type:'지원팀',companyId:'',companyName:'외부팀',leaderName:'',memberIds:[],siteIds:[]};
}
export async function findTarget(tx:FirebaseFirestore.Transaction,p:Page,title:string,uid:string){
  const personal=p==='todo'||p==='memo';
  let query:FirebaseFirestore.Query=admin.firestore().collection(store[p]).where(personal?'title':'name','==',title);
  if(personal)query=query.where(p==='todo'?'createdById':'userId','==',uid);
  const rows=(await tx.get(query.limit(11))).docs;
  if(rows.length>10)return invalid('같은 이름의 자료가 여러 건입니다.');
  return rows.filter(d=>!d.get('isDeleted')&&!d.get('deletedAt'));
}
