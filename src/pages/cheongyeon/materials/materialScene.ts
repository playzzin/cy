import { DirectionalLight, HemisphereLight, MathUtils, OrthographicCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { makeMaterialRig, poseLid, type Member, type SystemPage } from './materialRig';
import { detailScale, measurementLayout, paintMeasurements } from './materialMeasurements';
import { cameraAngles, cameraFrame, nearestAngle, type Framing } from './materialCamera';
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
    spinning:boolean;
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
    scene.add(...meshes,new HemisphereLight(0xf2fbff,0x68819a,1.55));
    for(const [color,strength,x,y,z] of [[0xfff6e5,1.92,-3,6,4],[0x9be8ff,2.68,3,3,-4],[0xdcf8ff,.78,5,0,4]]) {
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
    let azimuth=.63, elevation=.29, zoom=1, mode:ViewMode='assembled';
    let desiredAzimuth=azimuth, desiredElevation=elevation, span=0, lastRequest=0;
    let framing:Framing='overview';
    let activeAccess:Access='deck';
    let initial=intro && !motion.matches ? 1 : 0;
    let separated=0;
    let lidPosition=0,lidTarget=0;
    let spinning=false, disposed=false, visible=true, frame=0, previous=0;
    let width=1, height=1;
    const paint = (now:number) => {
        frame=0;
        if (disposed || !visible || document.hidden) {previous=0;return;}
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
        if (selected) {
            selected.bounds.getCenter(anchor);
            shift.copy(anchor).multiply(scale).negate().add(anchor).addScaledVector(selected.offset,separated);
        }
        for (const {mesh,offset,part,lid,assemblyOnly} of rig.pieces) {
            if (!mesh.visible) continue;
            mesh.scale.copy(scale);
            if (solo) mesh.position.copy(shift);
            else {
                const lag=[.12,.24,.34,.43,.49,0,.49,.4,.45][part];
                const offsetScale=MathUtils.smoothstep(initial+lag,.5,1);
                mesh.position.copy(offset).multiplyScalar(assemblyOnly && part===8 ? 0 : separated+offsetScale);
                if (initial && part===0) mesh.position.y+=offsetScale*.65;
            }
            if (lid) poseLid(mesh,lidPosition,mesh.position);
        }
        const aspect=width/height;
        const fit=cameraFrame(selected,framing,aspect,azimuth,elevation,Math.max(separated,initial),scale,destination,size);
        const immediate=!span || scrubbing;
        span=immediate ? fit : approach(span,fit);
        for (const axis of ['x','y','z'] as const) target[axis]=immediate ? destination[axis] : approach(target[axis],destination[axis]);
        const half=span/2/zoom;
        camera.top=half; camera.bottom=-half; camera.left=-half*aspect; camera.right=half*aspect;
        camera.position.setFromSphericalCoords(9,Math.PI/2-elevation,azimuth).add(target);
        camera.lookAt(target);
        camera.updateProjectionMatrix();
        try {
            renderer.render(scene,camera);
            if (overlay && selected) {
                paintMeasurements(overlay,measurementLayout(selected, dimensions,camera,scale,shift,width,height));
            }
        } catch {
            failure();
            return;
        }
        if (initial || spinning || separated!==explosion || lidPosition!==lidTarget || azimuth!==desiredAzimuth ||
            elevation!==desiredElevation || span!==fit || !target.equals(destination)) draw();
        else previous=0;
    };
    function draw() {
        if (!frame && !disposed && visible && !document.hidden) frame=requestAnimationFrame(paint);
    }
    function resize() {
        width=Math.max(1,canvas.clientWidth);
        height=Math.max(1,canvas.clientHeight);
        renderer.setPixelRatio(Math.min(1.75,window.devicePixelRatio || 1));
        renderer.setSize(width,height,false);
        draw();
    }
    function halt() {
        initial=0;
        if (spinning) {spinning=false;stop();}
    }
    function aim(view:Framing) {
        framing=view;
        const angles=cameraAngles(selected,view);
        desiredAzimuth=nearestAngle(azimuth,angles.azimuth);
        desiredElevation=angles.elevation;
        zoom=1;
        halt();
        draw();
    }
    function highlight() {
        const groupView=selected?.part===8 && framing==='overview';
        rig.highlight(solo ? -1 : selected?.part ?? -1,solo || groupView ? undefined : selected);
    }
    function turn(dx:number,dy:number) {
        halt();
        desiredAzimuth=azimuth+=dx;
        desiredElevation=elevation=MathUtils.clamp(elevation+dy,-1.13,1.16);
        draw();
    }
    function magnify(factor:number) {
        halt();
        zoom=MathUtils.clamp(zoom*factor,.65,2.65);
        draw();
    }

    const pointers=new Map<number,Vector2>();
    let drag=false, travel=0;
    const onDown = (e:PointerEvent) => {
        if(e.button!==0) return;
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
            if (selected) {
                aim(solo ? 'solo' : mode==='joint' ? 'joint' : 'member');
                highlight();
                pick(selected.part);
            }
        }
    };
    function reduce() { if (motion.matches) halt(); draw(); }
    function pageVisibility() { previous=0;draw(); }
    const resizeObserver=new ResizeObserver(resize);
    const viewport=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;pageVisibility();});
    function dispose() {
        if(disposed) return;
        disposed=true;
        cancelAnimationFrame(frame);
        resizeObserver.disconnect();
        viewport.disconnect();
        canvas.removeEventListener('pointerdown',onDown);
        canvas.removeEventListener('pointermove',onMove);
        canvas.removeEventListener('pointerup',onUp);
        canvas.removeEventListener('pointercancel',onUp);
        canvas.removeEventListener('lostpointercapture',onUp);
        canvas.removeEventListener('webglcontextlost',failure);
        document.removeEventListener('visibilitychange',pageVisibility);
        motion.removeEventListener('change',reduce);
        rig.dispose();
        renderer.dispose();
    }
    try {
        viewport.observe(canvas);
        resizeObserver.observe(canvas);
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
        setView({mode:next,spinning:rotate,part,solo:isolate,overlay:labels,spec,focusRequest,access,hatchOpen}:SceneView) {
            lidTarget=access==='hatch' && hatchOpen ? 1 : 0;
            const current = activeAccess===access && selected?.part===part &&
                lastRequest===focusRequest ? selected : rig.representative(part,access);
            activeAccess=access;
            const refocus=current!==selected || lastRequest!==focusRequest;
            const switchView=solo!==isolate || (mode==='joint')!==(next==='joint');
            lastRequest=focusRequest;
            selected=current;
            solo=isolate;
            rig.isolate(solo ? selected : undefined,access);
            overlay=labels;
            dimensions=labels && spec ? spec.dimensions(solo) : [];
            detailScale(spec,solo,scale);
            if (mode!==next) initial=0;
            mode=next;
            if (spinning && !rotate) initial=0;
            spinning=rotate;
            if (!intro && (refocus || switchView)) {
                aim(solo ? 'solo' : mode==='joint' ? 'joint' : refocus && selected && part!==8 ? 'member' : 'overview');
            }
            highlight();
            draw();
        },
        reset() {aim('overview');highlight();},
        replay() {initial=motion.matches ? 0 : 1;draw();},
    };
}
