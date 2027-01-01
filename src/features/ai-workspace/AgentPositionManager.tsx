import React, { useEffect, useRef, useState } from 'react';
import { callAgent, Feature, featureLabels, invalidateAgentAccess, useAgentAccess } from './AgentAccess';
import './agentPermissions.css';

type Settings = {
  positions: { id: string; name: string }[];
  grants: { positionId: string; features: Feature[] }[];
  revision: number; devPositionId: string; runtimeMode: string; schedulerEnabled: boolean;
};
const fields = Object.keys(featureLabels) as Feature[];
const initialOpen = () => new URLSearchParams(window.location.search).get('agent') === 'positions';

export function AgentPositionManager() {
  const { access } = useAgentAccess();
  const [open, setOpen] = useState(initialOpen);
  if (!access?.manage) return null;
  return <>
    <button type="button" className="cy-agent-config" onClick={() => setOpen(true)}>AI 직책 권한</button>
    {open && <PermissionsDialog onClose={() => setOpen(false)} />}
  </>;
}

function PermissionsDialog({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState<Settings>();
  const [id, setId] = useState('');
  const [features, setFeatures] = useState<Feature[]>([]);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const select = (position: string, data?: Settings) => {
    setId(position); setFeatures(data?.grants.find(g => g.positionId === position)?.features || []);
    setReason(''); setReview(false); setStatus('');
  };
  const load = async () => {
    setBusy(true); setStatus('직책 확인 중…');
    try {
      const data = await callAgent<Settings>({ action: 'list' });
      setSettings(data);
      select(data.positions.find(x => x.id !== data.devPositionId)?.id || '', data);
    } catch { setSettings(undefined); setStatus('권한 설정을 불러오지 못했습니다. 사용자 권한과 서버 연결을 확인해 주세요.'); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    const dialog = box.current!;
    dialog.showModal(); void load();
    return () => dialog.close();
  }, []);
  const previous = settings?.grants.find(g => g.positionId === id)?.features || [];
  const changed = fields.some(field => previous.includes(field) !== features.includes(field));
  const name = settings?.positions.find(p => p.id === id)?.name || id;
  const inactive = settings?.grants.filter(g => !settings.positions.some(p => p.id === g.positionId)) || [];
  const toggle = (field: Feature) => {
    const next = new Set(features);
    if (next.has(field)) {
      next.delete(field);
      if (field === 'workHub') { next.delete('screenCheck'); next.delete('myRequests'); next.delete('myChecklist'); next.delete('menuActions'); }
      if (field === 'save') next.delete('schedule');
      if (['save','schedule','notice'].includes(field)) next.delete('dailyRoutine');
      if (field === 'save'||field === 'schedule') next.delete('preclose');
      if (['save','schedule','receivable'].includes(field)) next.delete('balanceWatch');
      if (['wageSource','declaration'].includes(field)) next.delete('payrollClose');
      if (field === 'dailyEdit'||field === 'save') next.delete('dailyCorrection');
      if (['save','lodging','cardCheck'].includes(field)) next.delete('billingTransfer');
      if (['save','lodging','cardCheck','billingTransfer'].includes(field)) next.delete('billingConsult');
      if (field === 'support') next.delete('monthlySupport');
      if (field === 'monthlySupport' || field === 'support') next.delete('supportVoice');
      if (field === 'memo' || field === 'save') next.delete('statementMemo');
      if (field === 'material') next.delete('materialSlip');
      if (field === 'read') next.clear();
    } else {
      next.add('read'); next.add(field);
      if (['screenCheck','myRequests','myChecklist','menuActions'].includes(field)) next.add('workHub');
      if (field === 'schedule') next.add('save');
      if (field === 'preclose') { next.add('schedule'); next.add('save'); }
      if (field === 'balanceWatch') { next.add('receivable'); next.add('schedule'); next.add('save'); }
      if (field === 'payrollClose') { next.add('wageSource'); next.add('declaration'); }
      if (field === 'dailyCorrection') { next.add('dailyEdit'); next.add('save'); }
      if (field === 'billingConsult') next.add('billingTransfer');
      if (field === 'supportVoice') next.add('monthlySupport');
      if (field === 'supportVoice' || field === 'monthlySupport') next.add('support');
      if (field === 'billingTransfer' || field === 'billingConsult') { next.add('lodging'); next.add('cardCheck'); next.add('save'); }
      if (field === 'statementMemo') { next.add('memo'); next.add('save'); }
      if (field === 'materialSlip') next.add('material');
      if (field === 'dailyRoutine') { next.add('notice'); next.add('schedule'); next.add('save'); }
    }
    setFeatures([...next]); setStatus('');
  };
  const save = async () => {
    if (!id || !reason.trim() || !changed || busy) return;
    if (!review) { setReview(true); return; }
    setBusy(true);
    try {
      const data = await callAgent<Settings>({ action: 'update', revision: settings?.revision, positionId: id, features, reason: reason.trim() });
      setSettings(data); select(id, data); setStatus(name + (features.length ? ' 직책 권한을 저장했습니다.' : ' 직책의 AI 권한을 회수했습니다.'));
      invalidateAgentAccess();
    } catch (error) {
      setReview(false);
      setStatus((error as { code?: string }).code === 'functions/aborted' ? '다른 창에서 변경됐습니다. 다시 불러와 주세요.' : '저장하지 못했습니다. 직책과 관리 권한을 확인해 주세요.');
    } finally { setBusy(false); }
  };
  return <dialog ref={box} className="cy-agent-dialog" aria-labelledby="cy-agent-title" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <header><div><small>통합메뉴관리 · AI 업무 도우미</small><h2 id="cy-agent-title">직책별 AI 권한</h2></div>
      <button type="button" disabled={busy} onClick={onClose}>닫기</button></header>
    {settings && <>
      <p>기본은 DEV 전용입니다. 경비·작업자 등록은 기존 사무실 직접 등록 권한, 가불·청구메모는 급여·재무 권한도 필요합니다. 이 설정은 메뉴 저장과 별도로 반영됩니다.</p>
      <div className="cy-agent-tags"><b>DEV · 기본 허용</b>
        {settings.grants.map(g => <button type="button" disabled={busy || review} key={g.positionId} onClick={() => select(g.positionId, settings)}>
          {settings.positions.find(p => p.id === g.positionId)?.name || '비활성 직책'} · {g.features.length}개</button>)}
      </div>
      {settings.runtimeMode !== 'on' && <p>현재 {settings.runtimeMode === 'pilot' ? '시범 계정으로 제한됩니다.' : '서비스가 꺼져 있습니다.'}</p>}
      <label>직책 선택<select value={id} disabled={busy || review} onChange={e => select(e.target.value, settings)}>
        <option value="">저장된 직책을 선택하세요</option>
        {settings.positions.filter(p => p.id !== settings.devPositionId).map(p => <option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}
        {inactive.map(g => <option key={g.positionId} value={g.positionId}>비활성 · {g.positionId} (회수만 가능)</option>)}
      </select></label>
      {id && <>
        <fieldset disabled={busy || review || inactive.some(g => g.positionId === id)}>
          <legend>허용할 업무</legend>
          {features.includes('statementMemo')&&<p>청구메모 추가 실습에는 기존 ‘월별 청구메모’ 편집 권한과 저장 권한이 함께 선택됩니다.</p>}
          {features.includes('billingConsult')&&<p>담당자 확인에는 가상 청구팀 변경, 숙소·카드 대조와 저장 권한이 함께 선택됩니다.</p>}
          {features.includes('monthlySupport')&&<p>월별 보고는 지원 조회 권한이 필요합니다. 파일 출력과 음성 입력은 각각 선택할 수 있습니다.</p>}
          {fields.map(field => <label key={field}><input type="checkbox" checked={features.includes(field)} onChange={() => toggle(field)} />{featureLabels[field]}</label>)}
        </fieldset>
        <p>정기 보고서는 분석 저장이 필요합니다. 일보 반복 점검에는 정기 보고·안내문과 전체 일보 조회 권한이 필요합니다. 파일 생성은 출력 권한도 필요합니다. {!settings.schedulerEnabled && '현재 예약 실행이 중지돼 있습니다.'}</p>
        <label>변경 사유<input value={reason} disabled={busy || review} onChange={e => setReason(e.target.value)} maxLength={200} placeholder="예) 월말 현장별 일보 검토" /></label>
      </>}
      {review && <p className="cy-agent-review"><strong>{name} 직책 전체에 적용</strong><br />{features.map(f => featureLabels[f]).join(' · ') || 'AI 권한 모두 회수'}</p>}
    </>}
    <div role="status">{status}</div>
    <footer><button type="button" disabled={busy} onClick={() => review ? setReview(false) : void load()}>{review ? '수정' : '다시 불러오기'}</button>
      {!review && previous.length > 0 && <button type="button" disabled={busy} onClick={() => setFeatures([])}>전체 회수</button>}
      <button className="cy-agent-config" type="button" disabled={busy || !changed || !reason.trim()} onClick={() => void save()}>{review ? '권한 적용' : '변경 확인'}</button></footer>
  </dialog>;
}
