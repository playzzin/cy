import React from 'react';

export function usePhotoSwipe<T extends HTMLElement>(move: (step: number) => void) {
    const ref = React.useRef<T>(null);
    const startTouch = React.useRef<React.Touch | null>(null);
    React.useEffect(() => {
        const viewer = ref.current!;
        // Chrome이 가로 넘김을 관성 스크롤로 처리하면 직후의 확대 탭을 무시한다.
        // 사진 영역의 가로 동작만 직접 처리하고 세로 스크롤과 두 손가락 확대는 유지한다.
        const handleMove = (event: TouchEvent) => {
            const start = startTouch.current;
            if (!start || event.touches.length !== 1 || !event.cancelable) return;
            const touch = event.touches[0];
            if (Math.abs(touch.clientX - start.clientX) > Math.abs(touch.clientY - start.clientY)) {
                event.preventDefault();
            }
        };
        viewer.addEventListener('touchmove', handleMove, { passive: false });
        return () => viewer.removeEventListener('touchmove', handleMove);
    }, []);
    return {
        ref,
        onTouchStart(e: React.TouchEvent) {
            startTouch.current = e.touches.length === 1 ? e.touches[0] : null;
        },
        onTouchCancel() { startTouch.current = null; },
        onTouchEnd(e: React.TouchEvent) {
            const start = startTouch.current;
            startTouch.current = null;
            if (!start || !e.changedTouches.length) return;
            const dx = e.changedTouches[0].clientX - start.clientX;
            const dy = e.changedTouches[0].clientY - start.clientY;
            if (Math.abs(dx) > Math.max(55, Math.abs(dy))) move(dx < 0 ? 1 : -1);
        },
    };
}
