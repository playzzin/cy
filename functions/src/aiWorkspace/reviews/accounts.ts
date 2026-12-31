import {digest} from '../intakeFields';
import {listTeamAccountRequests} from '../../teamAccountApprovals';
import {Data, Result, Source, text} from '../operations/common';

export async function pendingRequests(src:Source,uid:string,data:Data):Promise<Result & {nextCursor:string|null;selection:string}>{
  const page=await listTeamAccountRequests(src.tx,uid,text(data.cursor));
  const rows=page.rows.filter(r=>r.status==='pending');
  return {
    title:'작업자 계정 연결 신청',metrics:[['열람 팀',page.teams.map(t=>t.name||t.id).join(', ')],['이 페이지 검토 대기',rows.length+'건']],
    columns:['현재 소속','신청 작업자','검토 상태'],rows:rows.map(r=>[r.teamName||r.teamId,r.name,'승인 대기']),
    note:'실제 팀장으로 연결된 팀의 일반 작업자 신청만 표시합니다. 작업자 50명씩 조회하며 승인·권한 변경은 전용 화면에서 처리합니다.',
    selection:digest(JSON.stringify(rows.map(r=>[r.teamId,r.linkId,r.workerId]))),nextCursor:page.nextCursor
  };
}
