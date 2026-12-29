import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

// Keep the canvas mounted. Switching trees would discard the WebGL context,
// camera, current assembly step and pointer handlers.
export function useViewerFullscreen(viewer:RefObject<HTMLDivElement>, enabled:boolean) {
    const [mode,setMode]=useState<'inline'|'expanded'|'rotated'>('inline');
    const [clean,setClean]=useState(false);
    const button=useRef<HTMLButtonElement>(null);
    const full=enabled && mode!=='inline';
    const toggle=()=>{
        if (full) {setMode('inline');return;}
        if (!viewer.current || !enabled) return;
        setMode('expanded');
        // Request in the tap handler. Browsers without element fullscreen (or
        // without permission) still get the full visual viewport via CSS.
        if (document.fullscreenEnabled) void viewer.current.requestFullscreen?.().catch(()=>{ /* viewport fallback */ });
    };

    // Rotation is not a user activation for the Fullscreen API. Only expand an
    // inline model the user has actually touched, never a page being read.
    useLayoutEffect(()=>{
        const panel=viewer.current;
        if (!enabled || !panel || !window.matchMedia) return;
        const landscape=window.matchMedia('(orientation:landscape) and (pointer:coarse) and (max-height:540px)');
        let engaged=false;
        const track=(e:PointerEvent)=>{engaged=panel.contains(e.target as Node);};
        const rotate=()=>{
            if (!landscape.matches) {
                setMode(previous=>previous==='rotated' ? 'inline' : previous);
                return;
            }
            const rect=panel.getBoundingClientRect();
            if (engaged && rect.top<window.innerHeight && rect.bottom>0) {
                setMode(previous=>previous==='inline' ? 'rotated' : previous);
            }
        };
        document.addEventListener('pointerdown',track,true);
        landscape.addEventListener?.('change',rotate);
        return ()=>{
            document.removeEventListener('pointerdown',track,true);
            landscape.removeEventListener?.('change',rotate);
        };
    },[viewer,enabled]);

    useLayoutEffect(()=>{
        if (!full) {
            setMode('inline');
            setClean(false);
            return;
        }
        const panel=viewer.current!;
        const trigger=button.current;
        const siblings:Element[]=[];
        // Keep focus in the viewer even when the browser only supports the CSS mode.
        for (let node:Element=panel;node.parentElement && node!==document.body;node=node.parentElement) {
            for (const sibling of Array.from(node.parentElement.children)) {
                if (sibling===node || sibling.hasAttribute('inert')) continue;
                sibling.setAttribute('inert','');
                siblings.push(sibling);
            }
        }
        const closeOnEscape=(event:KeyboardEvent)=>{
            if (event.key==='Escape') setMode('inline');
        };
        const sync=()=>{
            if (document.fullscreenElement!==panel) setMode('inline');
        };
        document.addEventListener('fullscreenchange',sync);
        document.addEventListener('keydown',closeOnEscape);
        trigger?.focus({preventScroll:true});
        return ()=>{
            document.removeEventListener('fullscreenchange',sync);
            document.removeEventListener('keydown',closeOnEscape);
            if (document.fullscreenElement===panel) void document.exitFullscreen().catch(()=>{});
            siblings.forEach(el=>el.removeAttribute('inert'));
            trigger?.focus({preventScroll:true});
            requestAnimationFrame(()=>{
                if (!trigger?.isConnected || panel.dataset.full==='true') return;
                const bounds=panel.getBoundingClientRect();
                const inset=parseFloat(getComputedStyle(panel).scrollMarginTop)||0;
                if (bounds.top<inset-1 || bounds.bottom>window.innerHeight+1) {
                    panel.scrollIntoView?.({block:'start',behavior:'instant'});
                }
            });
        };
    },[full,viewer]);

    return {full,clean,button,toggle,toggleTools:()=>setClean(value=>!value)};
}
