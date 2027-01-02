import React,{useEffect,useRef,useState} from 'react';
import {hubRequest} from './workHubModel';
import {explainFailure} from './recovery';
import type {PlanRun} from './agentPlan';

const defaultStyle={key:'team',period:'지난달',format:'엑셀',sort:'name'};
type Saved={revision:string;enabled:boolean;style?:typeof defaultStyle;restricted?:boolean};
export function ReportStyle({run,play}:{run?:PlanRun;play:()=>void}){
  const [state,set]=useState<Saved>();
  const [draft,edit]=useState(defaultStyle);
  const [busy,wait]=useState(false);
  const [message,notify]=useState('');
  const turn=useRef(0);
  useEffect(()=>{
    const reset=()=>{++turn.current;set(undefined);edit(defaultStyle);notify('');wait(false);};
    document.addEventListener('visibilitychange',reset);
    window.addEventListener('cy-agent-menu-refresh',reset);
    return ()=>{++turn.current;document.removeEventListener('visibilitychange',reset);window.removeEventListener('cy-agent-menu-refresh',reset);};
  },[]);
  async function action(name:string){
    if(busy||document.hidden)return;
    const n=++turn.current;
    wait(true);notify('');
    try{
      if(name!=='Read'){
        await hubRequest('agentStyle'+name,{confirmed:true,revision:state?.revision,...(name==='Save'?{style:draft}:{})});
      }
      const saved=await hubRequest<Saved>('agentStyleRead');
      if(n!==turn.current||document.hidden)return;
      set(saved);edit(saved.style||defaultStyle);
      if(name!=='Read')notify(name==='Save'?'저장했습니다. 다음에 “지난번처럼”으로 조회하세요.':name==='Delete'?'삭제했습니다.':'사용을 중지했습니다.');
    }catch(e){if(n===turn.current){set(undefined);edit(defaultStyle);notify(explainFailure(e));}}finally{if(n===turn.current)wait(false);}
  }
  const options=(key:keyof typeof defaultStyle,label:string,choices:Record<string,string>)=>
    <label>{label}<select disabled={busy} value={draft[key]} onChange={e=>edit({...draft,[key]:e.target.value})}>
      {Object.entries(choices).map(([value,name])=><option key={value} value={value}>{name}</option>)}
    </select></label>;
  const keys={team:'팀별 공수',site:'현장별 공수',card:'카드 청구',daily:'확정 일보'};
  const first=run?.reports[0]?.key;
  return <details className="ap-examples" onToggle={e=>{if(e.currentTarget.open&&!state)void action('Read');}}>
    <summary>내 보고 방식 {state?.enabled?'· 사용 중':''}</summary>
    <p>전체 팀과 현장의 최신 원장을 조회합니다. 질문, 선택 행, 개인정보와 승인은 기억하지 않습니다.</p>
    {!state&&!busy&&<button className="ap-btn" type="button" onClick={()=>void action('Read')}>내 설정 다시 확인</button>}
    {state&&<div className="ap-prefs">
      {!state.restricted&&<>
      {first&&Object.hasOwn(keys,first)&&<button type="button" className="ap-btn" onClick={()=>edit({...draft,key:first,
        format:run?.files[0]==='pdf'?'PDF':run?.files[0]==='xlsx'?'엑셀':'화면'})}>현재 표와 형식 가져오기</button>}
      {options('key','자료',keys)}{options('period','기간',{지난달:'지난달',이번달:'이번달',지난주:'지난주'})}
      {options('format','결과',{화면:'화면',엑셀:'엑셀',PDF:'PDF'})}{options('sort','정렬',{name:'이름·일자순',amount:'큰 값부터'})}
      <button type="button" className="ap-btn ap-main" disabled={busy} onClick={()=>void action('Save')}>이 방식 확인·저장</button>
      </>}
      {state.restricted&&<p>이전 조건을 볼 수 있는 권한이 없습니다. 사용 중지와 삭제는 가능합니다.</p>}
      {state.enabled&&<>{!state.restricted&&<button type="button" className="ap-btn" disabled={busy||!state.style||Object.keys(draft).some(k=>state.style?.[k as keyof typeof draft]!==draft[k as keyof typeof draft])} onClick={play}>지난번처럼 조회</button>}
        <button type="button" className="ap-btn" disabled={busy} onClick={()=>void action('Off')}>끄기</button></>}
      {(state.style||state.restricted)&&<button type="button" className="ap-btn" disabled={busy} onClick={()=>void action('Delete')}>저장 조건 삭제</button>}
    </div>}
    <p role="status">{message}</p>
  </details>;
}
