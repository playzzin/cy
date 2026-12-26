import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Boxes, ClipboardList, HardHat, Handshake } from 'lucide-react';
import portrait from '../../assets/ceo_portrait.png';
import './PublicOrganization.css';

// Public responsibilities only. Team membership, assignments and contacts stay in the ERP.
const functions = [
    {
        title: '현장 시공', icon: HardHat, teams: ['자체팀', '협력사팀'],
        description: '자체팀과 협력사팀이 도면과 작업 순서를 공유합니다. 현장별로 작업 인원을 배치하고 설치 단계마다 안전과 품질을 확인합니다.',
        steps: ['시공 계획', '인력 배치', '설치·검측'],
        path: '/company/projects', link: '프로젝트 보기',
    },
    {
        title: '사무 관리', icon: ClipboardList, teams: ['공정 관리', '기록·정산'],
        description: '사무실과 현장이 일보를 함께 확인합니다. 공사 일정과 출역 기록을 대조하고 작업한 날짜와 공수를 정산에 반영합니다.',
        steps: ['공정 확인', '일보 대조', '정산'],
        path: '/company/business?module=erp-site-management', link: '현장관리 보기',
    },
    {
        title: '자재 관리', icon: Boxes, teams: ['자재 임대', '입출고'],
        description: '현장 공정에 맞춰 필요한 규격과 수량을 정리합니다. 반입부터 회수까지 자재의 이동을 기록하고 상태를 점검합니다.',
        steps: ['규격·수량 확인', '반입·출고', '회수·점검'],
        path: '/company/business?module=material-rental', link: '자재임대 보기',
    },
    {
        title: '협력사 운영', icon: Handshake, teams: ['작업 조율', '공정 협의'],
        description: '협력사와 공사 범위, 일정, 안전 기준을 함께 정합니다. 작업 순서가 바뀌면 담당 범위와 일정을 조정해 현장에 공유합니다.',
        steps: ['업무 협의', '일정 조율', '현장 공유'],
        path: '/company/business?module=partner-network', link: '협력사 사업 보기',
    },
];

export default function PublicOrganization() {
    const [selected, setSelected] = useState(0);
    const item = functions[selected];
    return (
        <div className="cy-structure">
            <section aria-labelledby="cy-structure-title">
                <header>
                    <h1 id="cy-structure-title">조직도</h1>
                    <p>청연이엔지의 업무별 역할을 살펴보세요.</p>
                </header>
                <div className="cy-structure-tree">
                    <Link to="/company/greeting" className="cy-structure-ceo">
                        <img src={portrait} alt="" />
                        <span><small>대표이사</small><strong>이재욱</strong></span>
                        <ArrowUpRight size={19} aria-label="대표 인사말" />
                    </Link>
                    <div className="cy-structure-branches" role="group" aria-label="업무별 역할">
                        {functions.map(({ title, icon: Icon, teams }, index) => (
                            <button type="button" key={title} aria-pressed={index === selected} aria-controls="cy-structure-detail"
                                onClick={() => setSelected(index)} style={{ '--order': index } as React.CSSProperties}>
                                <Icon size={24} aria-hidden />
                                <strong>{title}</strong>
                                <span>{teams.join(' · ')}</span>
                            </button>
                        ))}
                    </div>
                </div>
                <div id="cy-structure-detail" aria-live="polite" aria-atomic="true">
                    <div key={item.title} className="cy-structure-detail">
                        <div>
                            <h2>{item.title}</h2>
                            <p>{item.description}</p>
                            <Link to={item.path}>{item.link} <ArrowUpRight size={17} /></Link>
                        </div>
                        <ol>{item.steps.map(step => <li key={step}>{step}</li>)}</ol>
                    </div>
                </div>
            </section>
        </div>
    );
}
