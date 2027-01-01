import { AgentAccessNotice, useAgentAccess } from '../../features/ai-workspace/AgentAccess';
import React from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { AiWorkspace } from '../../features/ai-workspace/AiWorkspace';
import { workspaceClient } from '../../features/ai-workspace/service';

export default function AiWorkspacePage() {
  const { currentUser } = useAuth();
  const { access, loading, failed } = useAgentAccess(true);
  if (!currentUser) return <p>로그인이 필요합니다.</p>;
  if (!access?.enabled) return <AgentAccessNotice loading={loading} failed={failed} />;
  const key = [currentUser.uid, access.positionId, access.revision, access.runtimeRevision, access.scopeRevision].join(':');
  return <AiWorkspace key={key}
    client={workspaceClient} features={access.features} manage={access.manage} />;
}
