import { BoxGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial,
    PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { makeMaterialRig, SystemPage } from './materialRig';
import { presentation } from './materialStudio';
import { economy } from '../showcase/Stage';

export type SiteView = '전체' | '단면' | '발판' | '계단';
export type SitePose = { phase:number; view:SiteView; travel:number; running:boolean; page:SystemPage };

// All coordinates share the illustration space of materialRig. The setting is scenery, not a scaled plan.
export function siteScene(canvas:HTMLCanvasElement) {
    const simple=economy();
    const renderer=new WebGLRenderer({canvas,antialias:!simple,powerPreference:'low-power'});
    const camera=new PerspectiveCamera(44,1,.018,80);
    const scene=new Scene();
    scene.background=new Color(0xe6f1f5);
    const sun=new DirectionalLight(0xfff7e5,3.2);
    sun.position.set(4,7,2);
    const rim=new DirectionalLight(0x98dfff,2);
    rim.position.set(-3,4,-4);
    scene.add(new HemisphereLight(0xffffff,0x7a9cb5,2),sun,rim);
    const box=new BoxGeometry();
    const surfaces=new Map<number,MeshStandardMaterial>();
    function block(group:Group,color:number,x:number,y:number,z:number,w:number,h:number,d:number) {
        if(!surfaces.has(color)) surfaces.set(color,new MeshStandardMaterial({color}));
        const mesh=new Mesh(box,surfaces.get(color));
        mesh.scale.set(w,h,d); mesh.position.set(x,y,z); group.add(mesh);
    }
    const frame=new Group(), roof=new Group(), truck=new Group();
    scene.add(frame,roof,truck);
    block(frame,0xb3c9d3,0,-.11,0,12,.2,10);
    for(const x of [-2.25,2.25]) for(const z of [-1.35,1.35]) {
        block(frame,0x64859c,x,1.22,z,.22,2.44,.22);
        block(roof,0x64859c,x,3.7,z,.22,2.55,.22);
    }
    block(roof,0xb2c9d4,0,2.54,0,4.85,.2,3.04);
    block(roof,0xb2c9d4,0,5,0,4.85,.2,3.04);
    block(roof,0x145c6c,0,4.97,1.53,4.86,.09,.04);
    block(truck,0x155668,0,.35,0,2.9,.2,1);
    block(truck,0x0a9186,1.07,.72,0,.7,.7,.99);
    block(truck,0x233f55,1.12,.89,0,.65,.25,1.01);
    for(const x of [-1,1]) block(truck,0x243645,x,.19,0,.38,.38,1.03);
    for(let i=0;i<4;i++) block(truck,0x7894a6,-.35,.5+i*.09,0,1.94,.07,.84);
    function build(page:SystemPage,x:number,z:number,stairs=false) {
        const rig=makeMaterialRig(page);
        const mode=stairs?'stairs':'deck';
        rig.isolate(undefined,mode);
        const group=new Group();
        const order=presentation(page,mode).map(s=>s.part);
        group.position.set(x,0,z);
        scene.add(group);
        const pieces=rig.pieces.filter(p=>p.mesh.count>0);
        pieces.forEach(p=>group.add(p.mesh));
        return { group, page, dispose:rig.dispose, update(amount:number) {
            for(const {part,mesh} of pieces) {
                const progress=Math.max(0,Math.min(1,amount*order.length-order.indexOf(part)));
                mesh.visible=progress>0;
                mesh.position.y=(1-progress)**2*1.6;
            }
        }};
    }
    const rigs=[build(5,0,0),build(9,-1.55,2.26),build(9,1.55,2.26,true)];
    let pose:SitePose={phase:0,view:'전체',travel:0,running:false,page:9};
    let yaw=.48,pitch=.31,zoom=1,elapsed=0,start=0,id=0,visible=true;
    let lastPaint=0;
    const paint=(now:number)=>{
        id=0;
        if(!visible || document.hidden) return;
        const {phase,view,travel,running,page}=pose;
        if(running && now-lastPaint<(simple?54:32)) {id=requestAnimationFrame(paint);return;}
        lastPaint=now;
        const walk=view==='계단'||view==='발판';
        if(running && start) elapsed+=now-start;
        start=now;
        const t=running?Math.min(1,elapsed/3200):1;
        const amount=phase===0?0:phase===1?t:phase===2?1:1-t;
        truck.visible=phase===0||phase===3;
        truck.position.set(phase===0?-6+6*t:4*t,0,3.6);
        roof.visible=view!=='단면';
        for(const model of rigs){
            model.group.visible=view!=='단면'||model.page===5;
            model.update(amount);
        }
        const ratio=camera.aspect;
        if(walk){
            const stairs=view==='계단';
            const x=stairs?.68+travel*1.74:-2.27+travel*1.44;
            const y=stairs?1.43+travel*1.74:3.03;
            const z=stairs?2.53:2.26;
            camera.position.set(x,y,z);
            camera.lookAt(x+Math.cos(yaw),y+Math.tan(pitch),z+Math.sin(yaw));
        }else{
            const cut=view==='단면';
            const r=(cut?6.7:11.4)/Math.min(1,ratio*1.2)/zoom;
            const y=cut?1.2:2.25,z=cut?0:page===9?1.1:.4;
            const a=yaw+(running?.18*t:0);
            camera.position.set(r*Math.cos(pitch)*Math.sin(a),y+r*Math.sin(pitch),z+r*Math.cos(pitch)*Math.cos(a));
            camera.lookAt(0,y,z);
        }
        renderer.render(scene,camera);
        if(running && t<1) id=requestAnimationFrame(paint);
    };
    const render=()=>{ if(!id) id=requestAnimationFrame(paint); };
    const resize=new ResizeObserver(()=>{
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w||!h) return;
        renderer.setPixelRatio(Math.min(devicePixelRatio,simple?1:1.5,Math.sqrt(1500000/(w*h))));
        renderer.setSize(w,h,false);
        camera.aspect=w/h; camera.updateProjectionMatrix(); render();
    });
    const observer=new IntersectionObserver(([entry])=>{ visible=entry.isIntersecting; start=0; render(); });
    observer.observe(canvas); resize.observe(canvas);
    const resume=()=>{start=0;render();};
    document.addEventListener('visibilitychange',resume);
    let drag:{x:number;y:number}|undefined;
    canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY};};
    canvas.onlostpointercapture=()=>{drag=undefined;};
    canvas.onpointermove=e=>{
        if(!drag) return;
        yaw-=(e.clientX-drag.x)*.008;
        pitch=Math.max(-1,Math.min(1.35,pitch+(e.clientY-drag.y)*.008));
        drag={x:e.clientX,y:e.clientY}; render();
    };
    return { set(next:SitePose) {
        if(pose.phase!==next.phase) {elapsed=0; start=0;}
        if(pose.view!==next.view){
            const walk=next.view==='계단'||next.view==='발판';
            yaw=walk?0:.48; pitch=walk?-.38:.31; zoom=1;
        }
        pose=next;render();
    }, zoom(factor:number){zoom=Math.max(.65,Math.min(3,zoom*factor));render();},
    dispose(){
        document.removeEventListener('visibilitychange',resume);
        canvas.onpointerdown=canvas.onpointermove=canvas.onlostpointercapture=null;
        cancelAnimationFrame(id); resize.disconnect(); observer.disconnect();
        rigs.forEach(r=>r.dispose()); surfaces.forEach(m=>m.dispose()); box.dispose(); renderer.dispose();
    }};
}
