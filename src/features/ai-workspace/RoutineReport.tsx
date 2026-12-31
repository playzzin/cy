import React,{useState} from 'react';
import {CheckCircle2, Clipboard, FileSearch, Sparkles} from 'lucide-react';
import {api,Assessment,Compare,kst,Report} from './routineModel';

type Run=(label:string,fn:()=>Promise<void>)=>Promise<void>;
export function BoardSummary({report}:{report:Report}){
  const s=report.summary;
  return <div className="dr-board">
    {s?<><dl className="dr-count">
      <div><dt>확정 배정</dt><dd>{s.checked}<small>건</small></dd></div>
      <div><dt>제출 확인</dt><dd>{s.received}<small>건</small></dd></div>
      <div data-warn={s.count>0}><dt>미제출 후보</dt><dd>{s.count}<small>건</small></dd></div>
    </dl>
    <p className="dr-dim">휴무·취소 {s.excluded.off}건 · 중복 {s.excluded.duplicate}건 · 현장 미확인 {s.excluded.uncertain}건</p>
    {s.missing.map(g=><p key={g.id} className="dr-site"><b>{g.team}</b>{g.sites.map(site=>site.name).join(' · ')}</p>)}
    {!s.count&&s.checked>0&&!s.excluded.uncertain&&<p className="dr-good"><CheckCircle2 size={16}/>모두 제출했습니다. 안내문은 만들지 않습니다.</p>}
    </>:null}
    {report.reason&&<p className="dr-caution">{report.reason} · {s?'제외 항목을 확인하세요.':'누락 건수를 계산할 수 없습니다.'}</p>}
  </div>;
}

export function ReportDetail({report,busy,run}:{report:Report;busy:boolean;run:Run}){
  const [diff,setDiff]=useState<Compare>();
  const [wording,setWording]=useState<Record<string,string>>({});
  const [copied,setCopied]=useState('');
  const compare=()=>run('두 날짜 원장 대조 중',async()=>{
    setDiff(await api<Compare>('compare',{id:report.id}));
  });
  return <div className="dr-detail">
    <p className="dr-dim">원본 대조 {kst(report.at)} · 결과 {report.id.slice(0,8)}</p>
    <BoardSummary report={report}/>
    <button type="button" disabled={busy} onClick={compare}><FileSearch size={16}/>지난주 같은 요일과 비교</button>
    {diff&&<section className="dr-change" aria-live="polite">
      <h4>원장 재조회 · {kst(diff.at)}</h4>
      {diff.changed&&<p className="dr-caution">저장 후 자료가 바뀌었습니다. 초안을 사용하기 전에 다시 실행하세요.</p>}
      {[diff.prior,diff.current].map(d=><p key={d.date}><b>{d.date}</b> {d.summary&&d.summary.checked?'미제출 후보 '+d.summary.count+'건':d.reason}</p>)}
      {diff.prior.summary?.checked&&diff.current.summary?.checked?
        <strong>전주 대비 {diff.current.summary.count-diff.prior.summary.count>0?'+':''}{diff.current.summary.count-diff.prior.summary.count}건</strong>:
        <span>확인 가능한 배정표가 두 날짜 모두 있어야 차이를 계산합니다.</span>}
    </section>}
    {report.messages.map(m=><section key={m.id} className="dr-message">
      <h4>{m.team} 안내문 초안</h4><small>초안 {m.id.slice(0,8)} · 미발송</small>
      <textarea aria-label={m.team+' 안내문 초안'} rows={4} value={wording[m.id]??m.text}
        onChange={e=>{setWording({...wording,[m.id]:e.target.value});setCopied('');}} disabled={busy||!!diff?.changed}/>
      <div className="dr-line">
        <button disabled={busy||!!diff?.changed} onClick={()=>run('문구 작성 중',async()=>{
          const result=await api<{text:string}>('rewrite',{id:report.id,draftId:m.id});
          setWording({...wording,[m.id]:result.text});setCopied('');
        })}><Sparkles size={15}/>Gemini로 다듬기</button>
        {wording[m.id]!==undefined&&<button disabled={busy} onClick={()=>{const next={...wording};delete next[m.id];setWording(next);setCopied('');}}>원래 문구</button>}
        <button disabled={busy||!!diff?.changed||!(wording[m.id]??m.text).trim()} onClick={()=>run('복사 전 원장 확인 중',async()=>{
          const current=await api<Compare>('compare',{id:report.id});
          if(current.changed){setDiff(current);return;}
          await navigator.clipboard.writeText(wording[m.id]??m.text);setCopied(m.id);
        })}><Clipboard size={15}/>{copied===m.id?'복사됨':'문구 복사'}</button>
      </div>
      <p className="dr-dim">마지막 요청 문장만 다듬습니다. 편집한 문구는 이 화면에서만 유지됩니다.</p>
    </section>)}
  </div>;
}

export function Scorecard({run,busy}:{run:Run;busy:boolean}){
  const [failed,setFailed]=useState(false);
  const [score,save]=useState<Assessment>();
  return <section className="dr-panel">
    <div className="dr-between"><h2>가상 사례로 규칙 평가</h2>
      <button className="dr-main" disabled={busy} onClick={()=>run('고정 사례 평가 중',async()=>{
        save(await api<Assessment>('evaluate'));setFailed(false);
      })}>{score?'다시 평가':'126개 사례 평가'}</button>
    </div>
    <p>한국어 요청 100개, 추가 확인이 필요한 요청 15개, 달력 6개, 원장 대조 5개를 같은 규칙으로 검사합니다.</p>
    <p className="dr-dim">실행이나 예약 저장 없이 검사합니다. Gemini 응답의 정확도와 실제 업무 시간은 측정하지 않습니다.</p>
    {score&&<>
      <dl className="dr-count" aria-live="polite"><div><dt>전체 통과</dt><dd>{score.passed}<small> / {score.total}</small></dd></div>
        <div><dt>명령 해석 일치</dt><dd>{score.score}%</dd></div><div data-warn={score.total>score.passed}><dt>불일치</dt><dd>{score.total-score.passed}<small>건</small></dd></div></dl>
      <p>규칙 v{score.version} · 한국어 해석 시간 중앙값 {score.median.toFixed(3)}ms · 95백분위 {score.p95.toFixed(3)}ms</p>
      <label className="dr-check"><input type="checkbox" checked={failed} onChange={e=>setFailed(e.target.checked)}/>불일치만 보기</label>
      {['요청 해석','추가 확인','달력','원장 대조'].map(group=>{
        const rows=score.rows.filter(r=>r.group===group);
        return <details key={group} className="dr-eval"><summary>{group} · {rows.filter(r=>r.pass).length}/{rows.length} 통과</summary>
          {rows.filter(r=>!failed||!r.pass).map((r,n)=><p key={n}><b>{r.pass?'통과':'확인 필요'}</b> {r.input}
            <small>예상 {r.expected} · 결과 {r.actual}</small></p>)}
          {failed&&rows.every(r=>r.pass)&&<p>불일치가 없습니다.</p>}
        </details>;
      })}
    </>}
  </section>;
}
