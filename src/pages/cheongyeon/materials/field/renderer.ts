import * as T from 'three';
import { FieldState, clamp } from './model';
import { kit, group, yard } from './yard';
import { structure, detail } from './structure';
import { logistics } from './logistics';
import { navigation } from './navigation';
import { economy } from '../../showcase/Stage';

// A small synthetic sky and strip lights for metal reflections. No network or HDR downloads.
function reflectionMap(){
    const data=new Uint8Array(128*64*4);
    for(let y=0;y<64;y++)for(let x=0;x<128;x++){
        const sky=y>33, light=sky&&x%39<5&&y<52;
        const color=light?[255,255,245]:sky?[85,145,189]:[66,70,78];
        data.set([...color,255],(y*128+x)*4);
    }
    const map=new T.DataTexture(data,128,64);
    map.mapping=T.EquirectangularReflectionMapping;
    map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
    return map;
}

type Events={tick:(value:number,travel:number)=>void; pick:(system:5|9,part:number)=>void;fail:()=>void};
export function fieldRenderer(canvas:HTMLCanvasElement,initial:FieldState,events:Events){
    const low=economy();
    const render=new T.WebGLRenderer({canvas,antialias:!low,powerPreference:'default',alpha:false});
    const camera=new T.PerspectiveCamera(46,1,.025,170);
    const scene=new T.Scene();
    const reflection=reflectionMap();
    const world=group(scene),inspection=group(scene);
    const assets=kit();
    const location=yard(scene,initial.type,assets);
    const moving=group(world);
    const update=structure(world,initial.type,assets);
    const convoy=logistics(moving,assets);
    const ray=new T.Raycaster();
    const soften=!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const fromPosition=new T.Vector3(),fromRotation=new T.Quaternion();
    let shot='',blend=0;
    let state=initial,progress=initial.progress,visible=true,disposed=false,previous=0,frame=0;
    let speed=1,lid=0,lastUI=0,profile=0,slow=0,key='',needResize=true,autoLow=low||window.innerWidth<850;
    let closeup:ReturnType<typeof detail>|undefined;
    function pick(x:number,y:number){
        if(inspection.visible || state.playing)return;
        const targets:T.Object3D[]=[];
        world.traverseVisible(obj=>{if(obj instanceof T.InstancedMesh && obj.userData.system)targets.push(obj);});
        ray.setFromCamera(new T.Vector2(x,y),camera);
        const hit=ray.intersectObjects(targets,false)[0];
        if(!hit || hit.instanceId===undefined)return;
        const {system,parts}=hit.object.userData;
        const part=parts[hit.instanceId];
        if(part>=0)events.pick(system,part);
    }
    function request(){if(!frame&&!disposed&&visible&&!document.hidden)frame=requestAnimationFrame(paint);}
    const nav=navigation(canvas,request,pick,()=>{lastUI=0;});
    function size(){
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w||!h)return false;
        const next=state.quality||(autoLow?3:2);
        if(needResize||profile!==next){
            profile=next;needResize=false;
            const ratio=Math.min(devicePixelRatio,[1,2,1.5,1][next],Math.sqrt([1,2200000,1300000,660000][next]/(w*h)));
            render.setPixelRatio(ratio);
            render.setSize(w,h,false);
            camera.aspect=w/h;
            scene.environment=next===3?null:reflection;
            render.shadowMap.enabled=next!==3;
            render.shadowMap.type=T.PCFShadowMap;
            render.shadowMap.autoUpdate=false;
            render.shadowMap.needsUpdate=true;
            location.sun.castShadow=next!==3;
            location.sun.shadow.mapSize.setScalar(next===1?1536:768);
            if(location.sun.shadow.map){location.sun.shadow.map.dispose();location.sun.shadow.map=null;}
        }
        return true;
    }
    function paint(now:number){
        frame=0;if(disposed||!visible||document.hidden||!size())return;
        const ms=previous?now-previous:0;
        if(ms>0 && ms<[0,16,31,46][profile]){request();return;}
        if(!state.quality&&!autoLow&&ms>85&&++slow>6){autoLow=true;needResize=true;}
        const dt=Math.min(.45,ms/1000);
        previous=now;
        if(state.playing)progress=(progress+dt*speed/6)%9;
        const phase=Math.floor(progress);
        const target=Number(state.lid);
        lid+=clamp(target-lid,-dt*2.3,dt*2.3);
        const joint=phase===6&&state.view==='전체';
        const inspect=joint||state.view==='자재';
        const cut=state.view==='단면'||(phase===4&&state.view==='전체');
        const id=inspect?(joint?'joint':state.part)+'/'+state.system+'/'+state.xray:'';
        if(id!==key){
            closeup?.dispose();
            closeup=inspect?detail(inspection,state.system,joint?1:state.part,joint||state.xray):undefined;
            key=id;
        }
        inspection.visible=inspect;world.visible=!inspect;location.city.visible=!inspect;
        location.environment.visible=!inspect;
        const concrete=location.concrete;
        concrete.opacity=cut?state.opacity:1;
        if(concrete.transparent!==(concrete.opacity<1)){
            concrete.transparent=concrete.opacity<1;
            concrete.depthWrite=!concrete.transparent;
            concrete.needsUpdate=true;
        }
        location.floors.forEach(({floor,lid},i)=>{
            floor.visible=!inspect&&(!cut||i<state.level);
            lid.visible=!cut||i!==state.level-1;
        });
        scene.environmentIntensity=state.time===3?.16:.41;
        location.arm.rotation.y=-.24+.38*Math.sin(progress*.83);
        if(inspect)closeup?.update(lid,joint?(progress-6.18)*2:1);
        else{
            convoy(progress);
            update(state,progress,cut,lid);
        }
        const shotId=state.view==='전체'?String(phase):state.view+state.level;
        if(shot!==shotId){
            // Keep a hard cut for macro and first-person shots rather than moving through walls.
            const wide=/^(0|1|2|3|5|7|8|현장소장)/;
            blend=soften&&wide.test(shot)&&wide.test(shotId)?now:0;
            shot=shotId;
            fromPosition.copy(camera.position);fromRotation.copy(camera.quaternion);
        }
        const active=nav.place(camera,state,progress,dt,closeup?.distance||0);
        if(blend){
            const t=clamp((now-blend)/420);
            camera.position.lerp(fromPosition,(1-t)**3);
            camera.quaternion.slerp(fromRotation,(1-t)**3);
            if(t===1||active)blend=0;
        }
        if(profile!==3&&(state.playing||lid!==target))render.shadowMap.needsUpdate=true;
        render.render(scene,camera);
        if(!lastUI||now-lastUI>120){
            events.tick(progress,nav.travel());lastUI=now;
        }
        if(state.playing||active||blend||Math.abs(target-lid)>.001||needResize)request();
        else previous=0;
    }
    function resize(){needResize=true;request();}
    const sizeObserver=new ResizeObserver(resize);sizeObserver.observe(canvas);
    const visibility=()=>{previous=0;nav.stop();request();};
    const watch=new IntersectionObserver(entries=>{visible=entries[entries.length-1].isIntersecting;visibility();});
    watch.observe(canvas);
    document.addEventListener('visibilitychange',visibility);
    const lost=()=>{visible=false;cancelAnimationFrame(frame);nav.stop();events.fail();};
    canvas.addEventListener('webglcontextlost',lost);
    location.lights(state.time);request();
    return {nav,
        set(next:FieldState,rate:number){
            if(next.progress!==state.progress || next.reset!==state.reset || next.playing!==state.playing){
                progress=next.progress;previous=0;lastUI=0;
            }
            if(state.time!==next.time)location.lights(next.time);
            if(state.travel!==next.travel)nav.walk(next.travel);
            state=next;speed=rate;
            render.shadowMap.needsUpdate=true;request();
        },
        current:()=>progress,
        snapshot(){
            render.render(scene,camera);
            return new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('이미지 저장 실패')),'image/png'));
        },
        dispose(){
            disposed=true;cancelAnimationFrame(frame);watch.disconnect();sizeObserver.disconnect();nav.dispose();
            document.removeEventListener('visibilitychange',visibility);canvas.removeEventListener('webglcontextlost',lost);
            closeup?.dispose();location.sun.shadow.dispose();assets.dispose(scene);reflection.dispose();render.dispose();
        }};
}
