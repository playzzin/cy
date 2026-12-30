import * as T from 'three';
import { FieldState, clamp, story } from './model';
import { kit, group, yard } from './yard';
import { structure, detail } from './structure';
import { playhead, chapters, sceneAt } from './installation';
import { bay } from './bay';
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

type Events={tick:(value:number,travel:number)=>void; pick:(system:5|9,part:number)=>void;fail:()=>void;finish:(p:number)=>void;place:()=>void;turn:(p:number)=>void};
export function fieldRenderer(canvas:HTMLCanvasElement,initial:FieldState,events:Events){
    const low=economy();
    const render=new T.WebGLRenderer({canvas,antialias:!low,powerPreference:'default',alpha:false});
    const camera=new T.PerspectiveCamera(46,1,.025,170);
    const scene=new T.Scene();
    const reflection=reflectionMap();
    const world=group(scene),inspection=group(scene);
    const assets=kit();
    const location=yard(scene,initial.type,assets);
    let bench:ReturnType<typeof bay>|undefined;
    let system='';
    const update=structure(world,initial.type,assets);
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
        const pickRoot=bench?.root.visible?bench.root:world;
        pickRoot.traverseVisible(obj=>{if(obj instanceof T.InstancedMesh && obj.userData.system&&obj.userData.pickable!==false)targets.push(obj);});
        ray.setFromCamera(new T.Vector2(x,y),camera);
        const hit=ray.intersectObjects(targets,false)[0];
        if(!hit || hit.instanceId===undefined)return;
        const {system,parts}=hit.object.userData;
        const part=parts?parts[hit.instanceId]:hit.object.userData.part;
        if(state.workshop){
            const stage=sceneAt(state.system,progress,state.reverse,state.access);
            if(stage.kind==='hinge'&&!hit.object.userData.lid)return;
            if(stage.kind==='landing'||stage.kind==='first'||stage.kind==='return'){
                if(hit.object.userData.kind!==stage.kind)return;
            }
            if(part===stage.part)events.place();
            return;
        }
        if(part>=0)events.pick(system,part);
    }
    function request(){if(!frame&&!disposed&&visible&&!document.hidden)frame=requestAnimationFrame(paint);}
    // Only the wheel region in close-up owns a drag. Outside it, orbit and pinch still work.
    const nav=navigation(canvas,request,pick,()=>{lastUI=0;},(x,y)=>{
        if(!state.workshop||state.playing||!bench||state.macro===false)return;
        const current=sceneAt(state.system,progress,state.reverse,state.access);
        if(!current.adjusting)return;
        const point=bench.grip.clone().project(camera);
        const box=canvas.getBoundingClientRect();
        const dx=x-box.left-(point.x+1)*box.width/2,dy=y-box.top-(1-point.y)*box.height/2;
        if(Math.hypot(dx,dy)>Math.max(54,Math.min(box.width,box.height)*.23))return;
        const start=progress;
        return (distance:number)=>{
            const next=start+distance/Math.min(400,box.width*.7)*(current.reverse?-1:1);
            events.turn(clamp(next,current.index,current.index+1-.00001));
        };
    });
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
        if(state.playing){
            if(state.workshop){
                const next=playhead(progress,dt*speed,chapters(state.system,false,state.access).length,!!state.single);
                progress=next.progress;
                if(next.done){
                    state={...state,progress,playing:false};
                    lastUI=0;events.finish(progress);
                }
            }else progress=(progress+dt*speed/6)%story.length;
        }
        const work=state.workshop?sceneAt(state.system,progress,state.reverse,state.access):null;
        const rigKey=state.system+'/'+state.access;
        if(work&&system!==rigKey){
            bench?.dispose();bench=bay(scene,state.system,state.access);system=rigKey;
        }
        if(bench){
            bench.root.visible=!!work;
            if(work)bench.update(work);
        }
        const phase=Math.floor(progress);
        const target=Number(state.lid);
        lid+=clamp(target-lid,-dt*2.3,dt*2.3);
        const joint=!work&&phase===3&&state.view==='전체';
        const inspect=joint||state.view==='자재';
        const cut=state.view==='단면'||(phase===1&&state.view==='전체');
        const id=inspect?(joint?'joint':state.part)+'/'+state.system+'/'+state.xray:'';
        if(id!==key){
            closeup?.dispose();
            closeup=inspect?detail(inspection,state.system,joint?1:state.part,joint||state.xray):undefined;
            key=id;
        }
        const surroundings=!inspect&&!work;
        inspection.visible=inspect;world.visible=surroundings;
        location.environment.visible=surroundings;
        scene.background=work&&bench?bench.dark:location.sky;
        scene.fog=work?null:location.fog;
        const concrete=location.concrete;
        concrete.opacity=cut?state.opacity:1;
        if(concrete.transparent!==(concrete.opacity<1)){
            concrete.transparent=concrete.opacity<1;
            concrete.depthWrite=!concrete.transparent;
            concrete.needsUpdate=true;
        }
        location.floors.forEach(({floor,lid},i)=>{
            floor.visible=surroundings&&(!cut||i<state.level);
            lid.visible=!cut||i!==state.level-1;
        });
        scene.environmentIntensity=state.time===3?.16:.41;
        location.arm.rotation.y=-.24+.38*Math.sin(progress*.83);
        if(inspect)closeup?.update(lid,joint?(progress-3.18)*2:1);
        else if(!work)update(state,progress,cut,lid);
        const macro=work && (state.macro ?? (work.adjusting||work.kind==='hinge'));
        const shotId=work?'part-'+rigKey+'-'+work.part+'-'+work.kind+'-'+macro:state.view==='전체'?String(phase):state.view+state.level;
        if(shot!==shotId){
            // Keep a hard cut for macro and first-person shots rather than moving through walls.
            const wide=/^(0|2|4|5|현장소장|part)/;
            blend=soften&&wide.test(shot)&&wide.test(shotId)?now:0;
            shot=shotId;
            fromPosition.copy(camera.position);fromRotation.copy(camera.quaternion);
        }
        const active=nav.place(camera,work?{...state,macro:!!macro}:state,progress,dt,closeup?.distance||0,work?bench:undefined);
        if(blend){
            const t=clamp((now-blend)/420);
            camera.position.lerp(fromPosition,(1-t)**3);
            camera.quaternion.slerp(fromRotation,(1-t)**3);
            if(t===1||active)blend=0;
        }
        if(work)bench?.face(camera);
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
            if(next.progress!==state.progress || next.workshop!==state.workshop || next.reset!==state.reset || next.playing!==state.playing){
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
            bench?.dispose();closeup?.dispose();location.sun.shadow.dispose();assets.dispose(scene);reflection.dispose();render.dispose();
        }};
}
