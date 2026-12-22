import React from 'react';
import { Player } from '@remotion/player';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { OrganizationOverviewDiagram, type OrganizationOverviewData } from './OrganizationOverviewDiagram';

const MotionDiagram = ({ overview }: { overview: OrganizationOverviewData }) => {
    const frame = useCurrentFrame();
    const { fps } = useVideoConfig();
    const ease = (start: number, duration: number) => interpolate(
        frame, [start * fps, (start + duration) * fps], [0, 1],
        { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
    );
    const reveal = (seconds: number, part?: 'stem' | 'rail' | 'team'): React.CSSProperties => {
        const opacity = .12 + .88 * ease(seconds, .28);
        if (part === 'stem' || part === 'rail') {
            const axis = part === 'stem' ? 'Y' : 'X';
            return { opacity, transformOrigin: 'center top', transform: 'scale' + axis + '(' + ease(seconds, .36) + ')' };
        }
        const rise = 1 - ease(seconds, .5);
        const signal = ease(seconds + .72, .36) - ease(seconds + 1.12, .58);
        return {
            opacity, transform: 'translateY(' + (rise * -7) + 'px) scale(' + (1 - rise * .045) + ')',
            '--org-pulse': signal,
            '--org-sweep': (ease(seconds + .65, .98) * 160 - 55) + '%',
        } as React.CSSProperties;
    };
    return <OrganizationOverviewDiagram overview={overview} reveal={reveal} />;
};

export default function OrganizationOverviewPlayer({ overview, width, height }: { overview: OrganizationOverviewData; width: number; height: number }) {
    return <div className="cy-org-overview-playback"><Player
        component={MotionDiagram}
        inputProps={{ overview }}
        compositionWidth={width}
        compositionHeight={height}
        durationInFrames={108}
        fps={30}
        autoPlay
        moveToBeginningWhenEnded={false}
        clickToPlay={false}
        controls
        showVolumeControls={false}
        allowFullscreen={false}
        style={{ width: '100%', height: '100%' }}
        errorFallback={() => <OrganizationOverviewDiagram overview={overview} />}
        overflowVisible={false}
    /></div>;
}
