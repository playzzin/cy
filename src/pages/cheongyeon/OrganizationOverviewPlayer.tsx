import React from 'react';
import { Player } from '@remotion/player';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { OrganizationOverviewDiagram, type OrganizationOverviewData } from './OrganizationOverviewDiagram';

const MotionDiagram = ({ overview }: { overview: OrganizationOverviewData }) => {
    const frame = useCurrentFrame();
    const { fps } = useVideoConfig();
    const reveal = (seconds: number) => {
        const progress = interpolate(frame, [seconds * fps, (seconds + .55) * fps], [0, 1], {
            easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
        });
        return { opacity: .08 + .92 * progress, translate: `0 ${(1 - progress) * 7}px` };
    };
    return <OrganizationOverviewDiagram overview={overview} reveal={reveal} />;
};

export default function OrganizationOverviewPlayer({ overview, width, height }: { overview: OrganizationOverviewData; width: number; height: number }) {
    return <div className="cy-org-overview-playback"><Player
        component={MotionDiagram}
        inputProps={{ overview }}
        compositionWidth={width}
        compositionHeight={height}
        durationInFrames={96}
        fps={30}
        autoPlay
        clickToPlay={false}
        controls
        showVolumeControls={false}
        allowFullscreen={false}
        style={{ width: '100%', height: '100%' }}
        errorFallback={() => <OrganizationOverviewDiagram overview={overview} />}
        overflowVisible={false}
    /></div>;
}
