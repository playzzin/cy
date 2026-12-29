import React from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import cyeng from '../../assets/ceo-brands/cyeng.webp';
import dawon from '../../assets/ceo-brands/dawon.svg';
import jeonguk from '../../assets/ceo-brands/jeonguk.webp';
import workforce from '../../assets/ceo-brands/workforce.webp';
import geuttun from '../../assets/ceo-brands/geuttun.webp';
import { useContent, publicImage, useMotionPlan } from './showcase/content';
import { useActivityView } from './components/ActivityMotion';
import { usePhotoSwipe } from './usePhotoSwipe';
import { Construction, Rental, Network, Staffing, Platform } from './BrandScenes';
import './CeoBrands.css';

export const brands = [
    {
        name: '청연ENG', role: '시공사', logo: cyeng, color: '#73eee2', Scene: Construction,
        lead: '현재 12개 팀, 100여 명이 함께합니다.',
        description: '시스템 비계와 동바리를 시공하는 청연ENG는 200명 규모로 성장해 전국 1위 시공사가 되는 것을 목표로 합니다.',
    },
    {
        name: '다원가설', role: '임대사', logo: dawon, color: '#ffce83', Scene: Rental,
        lead: '현장 일정에 맞춰 가설자재를 빌려드립니다.',
        description: '시스템 비계와 동바리 등 공사에 필요한 자재를 임대합니다. 현장별 소요 물량을 확인하고 반입부터 회수까지 일정을 조율합니다.',
    },
    {
        name: '전국시스템', role: '협력사', logo: jeonguk, color: '#8bcaff', Scene: Network,
        lead: '안산에서 전국 100여 팀을 연결합니다.',
        description: '지역별 시공팀과 협력해 공사 규모와 일정에 맞는 팀을 연결합니다. 여러 현장에서 동시에 지원을 요청하면 각 현장의 공정에 맞춰 투입 시기를 조율합니다.',
    },
    {
        name: '전국시스템인력', role: '직업소개소', logo: workforce, color: '#ffac99', Scene: Staffing,
        lead: '시스템 시공 전문 근로자를 소개합니다.',
        description: '시스템 비계와 동바리 작업 경험이 있는 근로자와 인력이 필요한 현장을 연결합니다. 작업 내용과 경력, 출역 가능한 일정을 함께 확인합니다.',
    },
    {
        name: '그뚠엔터', role: '소프트웨어', logo: geuttun, color: '#c6b2ff', Scene: Platform,
        lead: '현장과 본사를 잇는 ERP를 개발합니다.',
        description: '웹과 앱에서 함께 쓰는 전사적 사무관리 플랫폼 청연 ERP를 구축하고 있습니다. 현장의 인력 배치와 출역 기록을 본사의 급여 계산과 정산에 연결합니다.',
    },
];

export function useBrands(){
    const {data,images}=useContent();
    return brands.map((brand,i)=>{
        const patch=data.brands[i];
        return patch ? {...brand,...patch,logo:patch.logo?(images?.[patch.logo] || publicImage(patch.logo)):brand.logo} : brand;
    });
}

export default function CeoBrands() {
    const plan=useMotionPlan('greeting');
    const duration=8500/plan.speed;
    const brands=useBrands();
    const { ref, active, canAnimate } = useActivityView<HTMLDivElement>();
    const [index, setIndex] = React.useState(0);
    const [paused, setPaused] = React.useState(false);
    React.useEffect(()=>{if(!plan.auto)setPaused(true);},[plan.auto]);
    const playing = active && !paused;
    const select = (next: number) => {
        setPaused(true);
        setIndex((next + brands.length) % brands.length);
    };
    const swipe = usePhotoSwipe<HTMLDivElement>(step => select(index + step));
    const { Scene, color } = brands[index];

    React.useEffect(() => {
        if (!playing) return;
        const timer = window.setTimeout(() => setIndex(i => (i + 1) % brands.length), duration);
        return () => window.clearTimeout(timer);
    }, [index, playing, duration, brands.length]);

    return (
        <section id="ceo-brands" className="cy-brands" tabIndex={-1} aria-labelledby="brands-title"
            onKeyDown={event => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                select(index + (event.key === 'ArrowRight' ? 1 : -1));
            }}>
            <h2 id="brands-title" data-reveal><small>04</small>브랜드</h2>
            <div className="cy-brand-choices" role="group" aria-label="브랜드 선택" data-reveal>
                {brands.map(({ name, role, logo }, i) => (
                    <button type="button" key={name} aria-pressed={index === i} aria-label={name + ' ' + role}
                        aria-controls="cy-brand-stage" onClick={() => select(i)}>
                        <img src={logo} alt="" loading="lazy" draggable={false} />
                        <span><strong>{name}</strong>{role}</span>
                    </button>
                ))}
            </div>
            <div className="cy-brand-bridge" aria-hidden="true"><i style={{left:(index*20+10)+'%'}}/></div>
            <div ref={ref} id="cy-brand-stage" className="cy-brand-stage" data-active={active}
                style={{ '--brand': color, '--tour': duration + 'ms' } as React.CSSProperties}>
                <div {...swipe} className="cy-brand-slide">
                    <div className="cy-brand-stories" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
                        {/* Overlap the copy so the longest story sets a stable height, including at larger text sizes. */}
                        {brands.map(({ name, role, lead, description }, i) => (
                            <div key={name} aria-hidden={i !== index}>
                                <span>{role}</span>
                                <h3>{name}</h3>
                                <strong>{lead}</strong>
                                <p>{description}</p>
                                {i===index && <a className="cy-brand-service" href={'/company/business?module='+['system-dongbari-scaffolding','material-rental','partner-network','manpower-supply','erp-site-management'][i]+'#business-detail'}>사업 과정 보기 ↗</a>}
                            </div>
                        ))}
                    </div>
                    <div className="cy-brand-art" key={index} aria-hidden="true">
                        <svg viewBox="0 0 420 300" fill="none" strokeLinecap="round" strokeLinejoin="round">
                            <Scene />
                        </svg>
                    </div>
                </div>
                <div className="cy-brand-tools">
                    <span aria-hidden="true">0{index + 1} / 0{brands.length}</span>
                    <div aria-hidden="true">{playing && <i key={index} />}</div>
                    <button type="button" aria-label="이전 브랜드" onClick={() => select(index - 1)}><ChevronLeft /></button>
                    {canAnimate && <button type="button" aria-label={paused ? '브랜드 자동 재생' : '브랜드 자동 재생 정지'}
                        onClick={() => setPaused(value => !value)}>{paused ? <Play /> : <Pause />}</button>}
                    <button type="button" aria-label="다음 브랜드" onClick={() => select(index + 1)}><ChevronRight /></button>
                </div>
            </div>
        </section>
    );
}
