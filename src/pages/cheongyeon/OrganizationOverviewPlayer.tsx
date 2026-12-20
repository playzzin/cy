import React from 'react';
import { Player } from '@remotion/player';
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { OrganizationOverviewDiagram, type MotionPart, type OrganizationOverviewData } from './OrganizationOverviewDiagram';

const cues = { root: 0, connector: 10, bus: 17, branch: 22, child: 35, caption: 54 };

const MotionDiagram = ({ overview }: { overview: OrganizationOverviewData }) => {
    const frame = useCurrentFrame();
    const { fps } = useVideoConfig();
    const reveal = (part: MotionPart, index = 0): React.CSSProperties => {
        const age = frame - cues[part] - index * 7;
        const ease = (at: number, length: number) => interpolate(at, [0, length], [0, 1], {
            easing: Easing.inOut(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
        });
        const opacity = ease(age, 11);
        if (part === 'connector' || part === 'bus') {
            const vertical = part === 'connector';
            return { opacity, transformOrigin: vertical ? 'top' : 'center',
                transform: (vertical ? 'scaleY(' : 'scaleX(') + ease(age, 12) + ')',
                borderColor: '#94f4e3', boxShadow: '0 0 6px #5af0e5' };
        }
        const enter = 1 - spring({ frame: age, fps, config: { damping: 15, stiffness: 152, mass: .94 } });
        const pulse = frame - 63 - index * 14;
        const glow = ease(pulse, 10) - ease(pulse - 10, 18);
        if (part === 'branch') {
            return {
                opacity,
                transformOrigin: 'center top',
                transform: 'perspective(580px) translateY(' + (enter * -14) + 'px) rotateX(' + (enter * -52) + 'deg)',
                '--branch-glow': glow,
                '--branch-sweep': (ease(pulse, 23) * 165 - 60) + '%',
            } as React.CSSProperties;
        }
        if (part === 'root') return { opacity, transform: 'scale(' + (1 - .21 * enter) + ')' };
        return { opacity, transform: 'translateY(' + (enter * -10) + 'px)' };
    };
    return <OrganizationOverviewDiagram overview={overview} reveal={reveal} />;
};

export default function OrganizationOverviewPlayer({ overview, width, height }: { overview: OrganizationOverviewData; width: number; height: number }) {
    return <div className="cy-org-overview-playback"><Player
        component={MotionDiagram}
        inputProps={{ overview }}
        compositionWidth={width}
        compositionHeight={height}
        durationInFrames={144}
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
