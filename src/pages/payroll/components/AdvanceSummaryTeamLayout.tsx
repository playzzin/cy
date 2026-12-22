import React from 'react';

export type AdvanceSummaryLayout = 'compact' | 'wide';

export default function AdvanceSummaryTeamLayout({ mode, children }: { mode: AdvanceSummaryLayout; children: React.ReactNode }) {
    return <div className="as-team-viewport" role="region" aria-label="팀별 가불목록 보기" tabIndex={0}>
        <div className={`as-team-grid as-team-grid-${mode}`} role="group" aria-label="팀별 가불목록">
            {children}
        </div>
    </div>;
}
