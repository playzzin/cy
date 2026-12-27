import React, { useId } from 'react';
import type { BusinessModule } from './businessContent';
import ConstructionScene from './BusinessSiteScene';
import { StageBackdrop } from './BusinessSceneLayers';
import RentalScene from './BusinessRentalScene';
import WorkforceMotionScene from './WorkforceMotionScene';
import PartnerNetworkScene from './PartnerNetworkScene';
import ErpManagementScene from './ErpManagementScene';
import BusinessConstructionFilm from './BusinessConstructionFilm';
import './BusinessCinematic.css';

type SceneProps = { step: number; id: string; documentIndex?: number };
type Props = { module: BusinessModule; step: number; replay: number; documentIndex?: number; paused?: boolean; playbackRate?: number; reducedMotion?: boolean };

const SCENES: Record<BusinessModule['id'], React.FC<SceneProps>> = { 'system-dongbari-scaffolding': ConstructionScene, 'material-rental': RentalScene, 'manpower-supply': WorkforceMotionScene, 'erp-site-management': ErpManagementScene, 'partner-network': PartnerNetworkScene };
const BusinessActionScene: React.FC<Props> = ({ module, step, replay, documentIndex, playbackRate, paused = false, reducedMotion = false }) => {
    const id = useId().replace(/:/g, '');
    const Scene = SCENES[module.id];
    const scene = <svg key={`${module.id}-${step}-${replay}`} className="cy-action-scene cy-cinematic-scene" viewBox="0 0 960 540" role="img" aria-label={`${module.title} · ${module.workflow[step].title} 모션 그래픽`} data-scene={module.id} data-step={step} fill="none">
        <StageBackdrop id={id} field={module.id !== 'erp-site-management' && module.id !== 'manpower-supply'} />
        <g className="cy-film-camera">
            <Scene step={step} id={id} documentIndex={documentIndex} />
        </g>
    </svg>;
    return module.id === 'system-dongbari-scaffolding' && step === 2
        ? <BusinessConstructionFilm key={`${module.id}-${step}-${replay}`} paused={paused} playbackRate={playbackRate} reducedMotion={reducedMotion} fallback={scene} />
        : scene;
};
export default BusinessActionScene;
