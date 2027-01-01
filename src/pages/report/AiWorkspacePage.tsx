import { AgentAccessNotice, useAgentAccess } from '../../features/ai-workspace/AgentAccess';
import React from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AiWorkspace } from '../../features/ai-workspace/AiWorkspace';
import { ReportAccess } from '../../features/ai-workspace/menuCommands';
import { driveLab, enabled } from '../../features/ai-workspace/driveState';
import { workspaceClient } from '../../features/ai-workspace/service';
import type { ScreenContext } from '../../features/ai-workspace/menuWork';

export default function AiWorkspacePage({screen}: {screen?: ScreenContext}) {
  const { currentUser } = useAuth();
  const { access, loading, failed } = useAgentAccess(true);
  if (!currentUser) return <p>로그인이 필요합니다.</p>;
  if (!access?.enabled || (screen && !access.features.includes('workHub'))) return <AgentAccessNotice loading={loading} failed={failed} />;
  const key = [currentUser.uid, access.positionId, access.revision, access.runtimeRevision, access.scopeRevision].join(':');
  const dev=access.dev&&currentUser.uid==='cy-agent-demo-dev';
  return <ReportAccess.Provider value={driveLab&&dev&&enabled(access.features)}>
    <AiWorkspace key={key} screen={screen} pcDev={dev}
      client={workspaceClient} features={access.features} manage={access.manage} />
  </ReportAccess.Provider>;
}
