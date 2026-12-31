import { AgentAccessNotice, useAgentAccess } from '../../features/ai-workspace/AgentAccess';
import React from 'react';
import { WorkHub } from '../../features/ai-workspace/WorkHubPage';
import { useAuth } from '../../contexts/AuthContext';
import { AiWorkspace } from '../../features/ai-workspace/AiWorkspace';
import { workspaceClient } from '../../features/ai-workspace/service';

export default function AiWorkspacePage() {
  const { currentUser } = useAuth();
  const { access, loading, failed } = useAgentAccess(true);
  if (!currentUser) return <p>로그인이 필요합니다.</p>;
  if (!access?.enabled) return <AgentAccessNotice loading={loading} failed={failed} />;
  const key = [currentUser.uid, access.positionId, access.revision, access.runtimeRevision].join(':');
  if (new URLSearchParams(window.location.search).has('hub')) {
    if (!access.features.includes('workHub')) return <AgentAccessNotice loading={false} failed={false}/>;
    return <WorkHub key={key} client={workspaceClient} features={access.features} manage={access.manage}/>;
  }
  return <AiWorkspace key={key}
    client={workspaceClient} features={access.features} manage={access.manage} />;
}
