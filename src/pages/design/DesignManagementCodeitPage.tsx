import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMotionPlan } from '../cheongyeon/showcase/content';
import { SiteTour } from '../cheongyeon/materials/SiteTour';
import BusinessMotionIntro from './BusinessMotionIntro';
import BusinessMotionStory from './BusinessMotionStory';
import { MODULES } from './businessContent';
import './DesignManagementPage.css';
import './BusinessCompactLayout.css';
import './BusinessFilm.css';
import './BusinessShowcase.css';
import { useOptionalSiteMode } from '../../contexts/SiteModeContext';

const scrollTo = (element: HTMLElement | null) => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    element?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
};

const DesignManagementCodeitPage: React.FC<{ publicView?: boolean }> = ({ publicView = false }) => {
    const dark = useOptionalSiteMode()?.isDarkMode;
    const [searchParams, setSearchParams] = useSearchParams();
    const selectedModule = MODULES.find(item => item.id === searchParams.get('module'));
    const activeModule = selectedModule || MODULES[0];
    const plan=useMotionPlan('business');
    const [speed, setSpeed] = useState<number>();
    const detailRef = useRef<HTMLElement>(null);
    const pendingFocus = useRef(false);

    useEffect(() => {
        document.body.classList.add('dashboard2-codeit-theme');
        return () => document.body.classList.remove('dashboard2-codeit-theme');
    }, []);

    const explore = () => {
        detailRef.current?.focus({ preventScroll: true });
        scrollTo(detailRef.current);
    };

    useEffect(() => {
        if (!pendingFocus.current) return;
        explore();
        pendingFocus.current = false;
    }, [activeModule.id]);

    const selectModule = (id: string) => {
        if (id === activeModule.id) { explore(); return; }
        pendingFocus.current = true;
        const next = new URLSearchParams(searchParams);
        next.set('module', id);
        setSearchParams(next, { preventScrollReset: true });
    };

    return <div className="business-page business-motion-page business-showcase" data-dark={dark}>
        <div className="business-container">
            <BusinessMotionIntro publicView={publicView}>
                {playback => <section ref={detailRef} tabIndex={-1} id="business-detail" aria-labelledby="business-detail-title">
                    <BusinessMotionStory key={selectedModule?.id ?? 'overview'} module={activeModule} sequence={!selectedModule}
                        playbackRate={speed ?? (selectedModule ? 1 : 2)*plan.speed} onSpeedChange={setSpeed}
                        {...playback} onSelect={selectModule} publicView={publicView} />
                </section>}
            </BusinessMotionIntro>
            {activeModule.id==='system-dongbari-scaffolding' && <aside className="cy-stage">
                <span className="cy-stage-kicker">CONSTRUCTION · 3D</span><h2>공정과 부재를 직접 살펴보세요</h2>
                <SiteTour page={9}/>
                <div className="cy-row" style={{marginTop:12}}>{[5,9].map(page=><a key={page} href={(publicView?'/company':'/cheongyeon')+'/materials?page='+page}>{page===5?'동바리':'비계'} 조립과 규격</a>)}</div>
            </aside>}
        </div>
    </div>;
};

export default DesignManagementCodeitPage;
