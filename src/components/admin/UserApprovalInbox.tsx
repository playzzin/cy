import React from 'react';
import type { UserData } from '../../services/userService';
import type { ApprovalRequestView } from '../../utils/userManagementPresentation';

const VISIBLE_LIMIT = 6;

interface UserApprovalInboxProps {
    requests: ApprovalRequestView[];
    /** Pending accounts that signed up without choosing a person or company. */
    unrequestedUsers: UserData[];
    busyId: string;
    disabled: boolean;
    onApprove: (request: ApprovalRequestView) => void;
    onReject: (request: ApprovalRequestView) => void;
    onReview: (uid: string) => void;
    onAssign: (uid: string) => void;
    onShowAll: () => void;
}

const UserApprovalInbox: React.FC<UserApprovalInboxProps> = ({
    requests, unrequestedUsers, busyId, disabled, onApprove, onReject, onReview, onAssign, onShowAll,
}) => {
    const total = requests.length + unrequestedUsers.length;
    if (total === 0) return null;
    const visibleRequests = requests.slice(0, VISIBLE_LIMIT);
    const visibleUsers = unrequestedUsers.slice(0, Math.max(VISIBLE_LIMIT - visibleRequests.length, 0));
    const hidden = total - visibleRequests.length - visibleUsers.length;
    return (
        <section className="um-panel um-inbox" aria-labelledby="um-inbox-title">
            <div className="um-inbox-head">
                <h2 id="um-inbox-title">처리할 승인 요청</h2>
                <span className="um-badge um-warning">{total}건</span>
                <p className="um-muted">승인하면 요청한 인원·회사와 연결되고 계정을 바로 사용할 수 있습니다.</p>
                {hidden > 0 && <button type="button" className="um-text-button" onClick={onShowAll}>전체 {total}건 보기 →</button>}
            </div>
            <ul className="um-inbox-list">
                {visibleRequests.map((request) => {
                    const busy = busyId === request.link.id;
                    return (
                        <li key={request.link.id} className="um-inbox-item">
                            <span className="um-avatar" aria-hidden="true">{request.requesterName.slice(0, 1)}</span>
                            <div className="um-inbox-text">
                                <strong>{request.requesterName}</strong> <span className="um-muted">{request.requesterEmail}</span>
                                <p>{request.targetLabel} 연결 요청{request.targetDetail && <span className="um-muted"> · {request.targetDetail}</span>}</p>
                                {request.reviewReason && <small className="um-inbox-reason">{request.reviewReason} · 대상 확인 후 승인</small>}
                            </div>
                            <div className="um-inbox-actions">
                                {request.quickApprove ? <>
                                    <button type="button" className="um-button" disabled={disabled || busy} onClick={() => onReject(request)}>반려</button>
                                    <button type="button" className="um-button um-primary" disabled={disabled || busy} onClick={() => onApprove(request)} aria-label={`${request.requesterName} 승인`}>{busy ? '처리 중…' : '승인'}</button>
                                </> : <button type="button" className="um-button um-primary" disabled={disabled} onClick={() => onReview(request.uid)} aria-label={`${request.requesterName} 요청 검토`}>검토·승인 →</button>}
                            </div>
                        </li>
                    );
                })}
                {visibleUsers.map((user) => (
                    <li key={user.uid} className="um-inbox-item">
                        <span className="um-avatar" aria-hidden="true">{(user.displayName || user.email || '?').slice(0, 1)}</span>
                        <div className="um-inbox-text">
                            <strong>{user.displayName || '이름 없음'}</strong> <span className="um-muted">{user.email || '이메일 없음'}</span>
                            <p>연결 대상을 고르지 않고 가입했습니다</p>
                        </div>
                        <div className="um-inbox-actions">
                            <button type="button" className="um-button um-primary" disabled={disabled} onClick={() => onAssign(user.uid)} aria-label={`${user.displayName || user.email} 연결 대상 지정`}>연결 대상 지정 →</button>
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );
};

export default UserApprovalInbox;
