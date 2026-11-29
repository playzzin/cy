import React from 'react';
import { Player } from '@remotion/player';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { OrganizationOverviewDiagram, type OrganizationOverviewData } from './OrganizationOverviewDiagram';

const MotionDiagram = ({ overview }: { overview: OrganizationOverviewData }) => {
    const frame = useCurrentFrame();
    const { fps, width } = useVideoConfig();
    const reveal = (seconds: number) => {
        const progress = interpolate(frame, [seconds * fps, (seconds + .55) * fps], [0, 1], {
            easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
        });
        return { opacity: .08 + .92 * progress, translate: `0 ${(1 - progress) * 7}px` };
    };
    return <div className={width === 360 ? 'cy-org-overview-frame is-compact' : 'cy-org-overview-frame'}>
        <OrganizationOverviewDiagram overview={overview} reveal={reveal} />
    </div>;
};

export default function OrganizationOverviewPlayer({ overview, compact }: { overview: OrganizationOverviewData; compact: boolean }) {
    return <Player
        component={MotionDiagram}
        inputProps={{ overview }}
        compositionWidth={compact ? 360 : 560}
        compositionHeight={compact ? 220 : 250}
        durationInFrames={96}
        fps={30}
        autoPlay
        clickToPlay={false}
        controls
        showVolumeControls={false}
        allowFullscreen={false}
        style={{ width: '100%' }}
        errorFallback={() => <OrganizationOverviewDiagram overview={overview} />}
        overflowVisible={false}
    />;
}
