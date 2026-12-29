import { DirectionalLight, HemisphereLight, MathUtils, OrthographicCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { makeMaterialRig, poseLid, type Member, type SystemPage } from './materialRig';
import { detailScale, measurementLayout, paintMeasurements } from './materialMeasurements';
import { cameraAngles, cameraFrame, nearestAngle, type Framing } from './materialCamera';
import { catalogDetail } from './catalogDetail';
import { snapshot } from './materialSnapshot';
import type { Preset } from './materialStudio';
import type { Access } from './catalog';
import type { Dimension, PartSpec } from './partSpecs';

type Options = {
    page:SystemPage;
    intro:boolean;
    pick:(part:number)=>void;
    stop:()=>void;
    toggleLid:()=>void;
    failure:()=>void;
};
// Button presets animate. A numeric position follows the range control directly (0–100).
export type ViewMode = 'assembled' | 'expanded' | 'joint' | number;
interface SceneView {
    mode:ViewMode;
    fullscreen:boolean;
    spinning:boolean;
    xray:boolean;
    hidden:readonly number[];
    stage?:number;
    part:number;
    solo:boolean;
    focusRequest:number;
    access:Access;
    hatchOpen:boolean;
    overlay:SVGSVGElement|null;
    spec?:PartSpec;
}

export function createMaterialScene(canvas:HTMLCanvasElement, {page, intro, pick, stop, failure,toggleLid}:Options) {
    const renderer = new WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'});
    const scene = new Scene();
    const rig=makeMaterialRig(page);
    const meshes=rig.pieces.map(({mesh})=>mesh);
    scene.add(...meshes,new HemisphereLight(0xf2fbff,0x89a2b5,2.24));
    for(const [color,strength,x,y,z] of [[0xfff6e5,2.8,-3,6,4],[0x9be8ff,3.65,3,3,-4],[0xdcf8ff,1.18,5,0,4],[0xffffff,1.15,-4,1,-2]]) {
        const lamp = new DirectionalLight(color,strength);
        lamp.position.set(x,y,z);
        scene.add(lamp);
    }
    const camera=new OrthographicCamera(-2,2,2,-2,.05,40);
    const ray=new Raycaster();
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    const target=new Vector3(0,1.46,0), destination=target.clone();
    const size = new Vector3();
    const scale = new Vector3(1,1,1);
    const shift = new Vector3();
    const anchor = new Vector3();
    let overlay:SVGSVGElement|null=null;
    let dimensions:Dimension[]=[];
    let selected: Member | undefined;
    let solo=false;
    let detail:ReturnType<typeof catalogDetail>;
    let detailSpec:PartSpec|undefined;
    let nearEnd:Member|undefined;
    const focused=()=>detail?.member ?? (framing==='joint' ? nearEnd : undefined) ?? selected;
    function clearDetail() {
        if(detail) {scene.remove(detail.group);detail.dispose();detail=undefined;}
    }
    let azimuth=.63, elevation=.29, zoom=1, mode:ViewMode='assembled';
    let desiredAzimuth=azimuth, desiredElevation=elevation, span=0, lastRequest=0;
    let framing:Framing='overview';
    let activeAccess:Access='deck';
    let initial=intro && !motion.matches ? 1 : 0;
    let separated=0, entrance=0;
    let stage:number|undefined;
    let xray=false;
    const pixelRatio=()=>Math.min(2,window.devicePixelRatio || 1);
    let movingUntil=0;
    function resolution(moving:boolean) {
        const ratio=moving && width<650 ? Math.min(1.15,pixelRatio()) : pixelRatio();
        if (renderer.getPixelRatio()!==ratio) renderer.setPixelRatio(ratio);
    }
    let lidPosition=0,lidTarget=0;
    let spinning=false, disposed=false, visible=true, fullscreen=false, frame=0, previous=0;
    // During a rotation the in-page intersection can lag behind the fixed
    // viewport. The framebuffer is cleared on resize and must be repainted.
    const canPaint=()=>!disposed && (visible || fullscreen) && !document.hidden;
    let width=1, height=1;
    const paint = (now:number) => {
        frame=0;
        if (!canPaint()) {previous=0;return;}
        const dt=previous ? Math.min(.35,(now-previous)/1000) : .016;
        previous=now;
        if (spinning) desiredAzimuth=azimuth+=Math.min(dt,.1)*.18;
        initial=motion.matches ? 0 : Math.max(0,initial-dt*.56);
        const approach = (from:number,to:number) => Math.abs(from-to)<.001 || motion.matches ? to : MathUtils.damp(from,to,8,dt);
        const explosion=typeof mode==='number' ? mode/100 : mode==='expanded' ? 1 : 0;
        const scrubbing=typeof mode==='number' && separated!==explosion;
        separated=typeof mode==='number' ? explosion : approach(separated,explosion);
        azimuth=approach(azimuth,desiredAzimuth);
        elevation=approach(elevation,desiredElevation);
        lidPosition=approach(lidPosition,lidTarget);
        entrance=motion.matches ? 0 : Math.max(0,entrance-dt*1.15);
        const subject=focused();
        if (subject) {
            subject.bounds.getCenter(anchor);
            shift.copy(anchor).multiply(scale).negate().add(anchor).addScaledVector(subject.offset,separated);
        }
        for (const {mesh,offset,part,lid,assemblyOnly} of rig.pieces) {
            if (!mesh.visible) continue;
            mesh.scale.copy(scale);
            if (solo) mesh.position.copy(shift);
            else {
                const lag=[.12,.24,.34,.43,.49,0,.49,.4,.45][part];
                const arrival=stage===part ? MathUtils.smoothstep(entrance,0,1) : 0;
                const offsetScale=arrival+MathUtils.smoothstep(initial+lag,.5,1);
                mesh.position.copy(offset).multiplyScalar(assemblyOnly && part===8 ? 0 : separated+offsetScale);
                if ((initial || arrival) && part===0) mesh.position.y+=offsetScale*.65;
            }
            if (lid) poseLid(mesh,lidPosition,mesh.position);
        }
        const aspect=width/height;
        const reference=framing==='overview' && activeAccess==='stairs' ? rig.primary[8] : subject;
        const fit=cameraFrame(reference,framing,aspect,azimuth,elevation,Math.max(separated,initial),scale,destination,size);
        const immediate=!span || scrubbing;
        span=immediate ? fit : approach(span,fit);
        for (const axis of ['x','y','z'] as const) target[axis]=immediate ? destination[axis] : approach(target[axis],destination[axis]);
        const half=span/2/zoom;
        camera.top=half; camera.bottom=-half; camera.left=-half*aspect; camera.right=half*aspect;
        camera.position.setFromSphericalCoords(9,Math.PI/2-elevation,azimuth).add(target);
        camera.lookAt(target);
        camera.updateProjectionMatrix();
        const moving=!!(initial || entrance || spinning || separated!==explosion || lidPosition!==lidTarget ||
            azimuth!==desiredAzimuth || elevation!==desiredElevation || span!==fit || !target.equals(destination) ||
            (movingUntil && now<movingUntil));
        try {
            resolution(moving);
            renderer.render(scene,camera);
            if (overlay && subject) {
                paintMeasurements(overlay,measurementLayout(subject, dimensions,camera,scale,shift,width,height));
            }
        } catch {
            failure();
            return;
        }
        if (moving) draw();
        else previous=0;
    };
    function draw() {
        if (!frame && canPaint()) frame=requestAnimationFrame(paint);
    }
    function resize() {
        width=Math.max(1,canvas.clientWidth);
        height=Math.max(1,canvas.clientHeight);
        renderer.setPixelRatio(pixelRatio());
        renderer.setSize(width,height,false);
        draw();
    }
    function halt() {
        initial=0;
        if (spinning) {spinning=false;stop();}
    }
    function aim(view:Framing) {
        framing=view;
        const angles=cameraAngles(focused(),view);
        desiredAzimuth=nearestAngle(azimuth,angles.azimuth);
        desiredElevation=angles.elevation;
        zoom=1;
        halt();
        draw();
    }
    function highlight() {
        const groupView=selected?.part===8 && framing==='overview';
        if(stage!==undefined) {rig.highlight(stage);return;}
        rig.highlight(solo ? -1 : selected?.part ?? -1,solo || groupView ? undefined : selected,xray);
    }
    function turn(dx:number,dy:number) {
        halt();
        movingUntil=performance.now()+130;
        desiredAzimuth=azimuth+=dx;
        desiredElevation=elevation=MathUtils.clamp(elevation+dy,-1.48,Math.PI/2);
        draw();
    }
    function magnify(factor:number) {
        halt();
        movingUntil=performance.now()+130;
        zoom=MathUtils.clamp(zoom*factor,.65,2.65);
        draw();
    }

    const pointers=new Map<number,Vector2>();
    let drag=false, travel=0;
    const onDown = (e:PointerEvent) => {
        if(e.button!==0) return;
        if (stage!==undefined) stop();
        if (!intro) canvas.focus({preventScroll:true});
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId,new Vector2(e.clientX,e.clientY));
        drag=pointers.size>1;
        travel=0;
        halt();
        draw();
    };
    const onMove = (e:PointerEvent) => {
        const last=pointers.get(e.pointerId);
        if (!last) return;
        const dx=e.clientX-last.x,dy=e.clientY-last.y;
        travel+=Math.hypot(dx,dy);
        const other=Array.from(pointers.values()).find(p=>p!==last);
        if (other) {
            const dist=last.distanceTo(other);
            if(dist>3) magnify(Math.hypot(other.x-e.clientX,other.y-e.clientY)/dist);
        } else if (travel>4) {
            drag=true;
            turn(-dx*.012,dy*.01);
        }
        last.set(e.clientX,e.clientY);
    };
    const onUp = (e:PointerEvent) => {
        if (!pointers.delete(e.pointerId) || drag || e.type!=='pointerup') return;
        const rect=canvas.getBoundingClientRect();
        ray.setFromCamera(new Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),camera);
        const hit=ray.intersectObjects(meshes.filter(m=>m.visible),false)[0];
        if (hit && hit.instanceId!==undefined) {
            if (hit.object.userData.lid && selected?.variant==='hatch' && selected.part===6) {toggleLid();return;}
            selected=rig.memberAt(hit.object,hit.instanceId);
            nearEnd=undefined;
            if (selected) {
                // Preserve which end of a two-ended member was touched, including
                // when picked while exploded. Its instance owner stays unchanged.
                if (selected.part===1 || selected.part===2 || (selected.part===4 && page===9)) {
                    const local=hit.point.clone().addScaledVector(selected.offset,-separated);
                    if (local.distanceToSquared(selected.start)<local.distanceToSquared(selected.end)) {
                        nearEnd={...selected,joint:selected.start};
                    }
                }
                aim(solo ? 'solo' : mode==='joint' ? 'joint' : 'member');
                highlight();
                pick(selected.part);
            }
        }
    };
    function wheel(event:WheelEvent) {
        if (intro || event.ctrlKey || document.activeElement!==canvas) return;
        event.preventDefault();
        magnify(Math.exp(-MathUtils.clamp(event.deltaY,-120,120)*.002));
    }
    function reduce() { if (motion.matches) halt(); draw(); }
    function pageVisibility() { previous=0;draw(); }
    const resizeObserver=new ResizeObserver(resize);
    const viewport=new IntersectionObserver(entries=>{visible=entries[entries.length-1].isIntersecting;pageVisibility();});
    function dispose() {
        if(disposed) return;
        disposed=true;
        cancelAnimationFrame(frame);
        resizeObserver.disconnect();
        viewport.disconnect();
        canvas.removeEventListener('wheel',wheel);
        canvas.removeEventListener('pointerdown',onDown);
        canvas.removeEventListener('pointermove',onMove);
        canvas.removeEventListener('pointerup',onUp);
        canvas.removeEventListener('pointercancel',onUp);
        canvas.removeEventListener('lostpointercapture',onUp);
        canvas.removeEventListener('webglcontextlost',failure);
        document.removeEventListener('visibilitychange',pageVisibility);
        motion.removeEventListener('change',reduce);
        clearDetail();
        rig.dispose();
        renderer.dispose();
    }
    try {
        viewport.observe(canvas);
        resizeObserver.observe(canvas);
        canvas.addEventListener('wheel',wheel,{passive:false});
        canvas.addEventListener('pointerdown',onDown);
        canvas.addEventListener('pointermove',onMove);
        canvas.addEventListener('pointerup',onUp);
        canvas.addEventListener('pointercancel',onUp);
        canvas.addEventListener('lostpointercapture',onUp);
        canvas.addEventListener('webglcontextlost',failure);
        document.addEventListener('visibilitychange',pageVisibility);
        motion.addEventListener('change',reduce);
        resize();
    } catch(error) { dispose(); throw error; }
    return {
        dispose,turn,magnify,
        preset(view:Preset) {
            aim(solo ? 'solo' : mode==='joint' ? 'joint' : 'overview');
            const a=view==='iso' ? cameraAngles(focused(),framing) :
                {azimuth:view==='side' ? Math.PI/2 : 0,elevation:view==='top' ? Math.PI/2 : 0};
            desiredAzimuth=nearestAngle(azimuth,a.azimuth);
            desiredElevation=a.elevation;
            highlight();
        },
        capture(title:string,subtitle:string) {
            // Export a fresh high-resolution frame even on 1x screens. Restore the
            // low-power interactive buffer immediately after copying its pixels.
            const before=renderer.getPixelRatio();
            try {
                renderer.setPixelRatio(2);
                renderer.render(scene,camera);
                return snapshot(canvas,overlay,title,subtitle);
            } finally {
                renderer.setPixelRatio(before);
                draw();
            }
        },
        setView({mode:next,spinning:rotate,part,solo:isolate,overlay:labels,spec,focusRequest,access,hatchOpen,
            stage:step,hidden,xray:transparent,fullscreen:full}:SceneView) {
            fullscreen=full;
            lidTarget=access==='hatch' && hatchOpen ? 1 : 0;
            const switching=access!==activeAccess;
            const nextDetail=isolate ? spec : undefined;
            if(nextDetail!==detailSpec) {
                clearDetail();
                detailSpec=nextDetail;
                detail=nextDetail && catalogDetail(nextDetail);
                if(detail) scene.add(detail.group);
                zoom=1;
            }
            const current = activeAccess===access && selected?.part===part &&
                lastRequest===focusRequest ? selected : rig.representative(part,access);
            activeAccess=access;
            const refocus=current!==selected || lastRequest!==focusRequest;
            const switchView=solo!==isolate || (mode==='joint')!==(next==='joint');
            lastRequest=focusRequest;
            if(refocus) nearEnd=undefined;
            selected=current;
            solo=isolate;
            rig.isolate(solo ? selected : undefined,access);
            for(const {mesh,part:id} of rig.pieces) mesh.visible=!detail && mesh.count>0 && !hidden.includes(id);
            const tourChanged=(step===undefined)!==(stage===undefined);
            if(step!==stage) entrance=step===undefined ? 0 : 1;
            stage=step;
            xray=transparent && next==='joint';
            overlay=labels;
            dimensions=labels && spec ? spec.dimensions(solo) : [];
            detailScale(spec,solo,scale,selected);
            if (mode!==next) {
                initial=0;
                if(typeof next==='number') movingUntil=performance.now()+130;
            }
            const reassemble=(typeof mode==='number' || mode==='expanded') && next==='assembled';
            mode=next;
            if (spinning && !rotate) initial=0;
            spinning=rotate;
            if(!intro && ((tourChanged && (stage!==undefined || !selected)) || switching || reassemble) && !isolate && next!=='joint') {
                aim('overview');
            } else if (!intro && (refocus || switchView)) {
                aim(solo ? 'solo' : mode==='joint' ? 'joint' : refocus && selected && part!==8 ? 'member' : 'overview');
            }
            highlight();
            draw();
        },
        reset() {aim(solo ? 'solo' : mode==='joint' ? 'joint' : 'overview');highlight();},
        replay() {initial=motion.matches ? 0 : 1;draw();},
    };
}
