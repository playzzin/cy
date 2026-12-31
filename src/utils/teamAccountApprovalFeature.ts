// Enable only in a frontend build released after the callable and rules are verified.
export const teamAccountApprovalEnabled = () => process.env.REACT_APP_TEAM_ACCOUNT_APPROVALS_ENABLED === 'true'
    || (process.env.NODE_ENV==='development' && process.env.REACT_APP_USE_EMULATORS==='true' &&
        process.env.REACT_APP_AGENT_LAB==='true' && process.env.REACT_APP_FIREBASE_API_KEY==='localAgentTestKey' &&
        ['localhost','127.0.0.1'].includes(window.location.hostname));
