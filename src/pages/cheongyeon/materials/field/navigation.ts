import * as T from 'three';
import { clamp, FieldState, walking, layout, stairPosition, storey, ease } from './model';

export function navigation(canvas:HTMLCanvasElement,draw:()=>void,select:(x:number,y:number)=>void,changed:()=>void,
    grip?:(x:number,y:number)=>((distance:number)=>void)|undefined){
    let turn:ReturnType<NonNullable<typeof grip>>;
    let drag=0;
    const pressed=new Set<string>();
    const pointers=new Map<number,{x:number;y:number}>();
    const drone=new T.Vector3();
    let yaw=0,tilt=0,zoom=1,travel=0,travelChanged=false;
    let axisX=0,axisY=0,lift=0,mode='',moved=0,distance=0;
    const pair=()=>{
        const [a,b]=Array.from(pointers.values());
        return b?Math.hypot(a.x-b.x,a.y-b.y):0;
    };
    function magnify(factor:number){zoom=clamp(zoom*factor,.56,4.2);draw();}
    const start=(e:PointerEvent)=>{
        canvas.focus({preventScroll:true}); canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
        moved=pointers.size>1?10:0;distance=pair();
        turn=pointers.size===1?grip?.(e.clientX,e.clientY):undefined;
        drag=0;
    };
    const move=(e:PointerEvent)=>{
        const p=pointers.get(e.pointerId);if(!p)return;
        const dx=e.clientX-p.x,dy=e.clientY-p.y;
        p.x=e.clientX;p.y=e.clientY;moved+=Math.hypot(dx,dy);
        if(turn){
            drag+=dx-dy;
            if(moved>=6)turn(drag);
        }else if(pointers.size>1){
            const next=pair();
            if(distance>6&&next>6)magnify(next/distance);
            distance=next;
        }else{
            yaw-=dx*.008;tilt=clamp(tilt+dy*.006,-1.18,1.13);
        }
        draw();
    };
    const end=(e:PointerEvent)=>{
        if(!pointers.has(e.pointerId))return;
        pointers.delete(e.pointerId);turn=undefined;
        if(e.type==='pointerup'&&moved<6&&!pointers.size){
            const rect=canvas.getBoundingClientRect();
            select((e.clientX-rect.left)/rect.width*2-1,1-2*(e.clientY-rect.top)/rect.height);
        }
    };
    const wheel=(e:WheelEvent)=>{e.preventDefault();magnify(Math.exp(-clamp(e.deltaY,-160,160)*.0018));};
    const key=(e:KeyboardEvent)=>{
        if(e.ctrlKey||e.altKey||e.metaKey || !['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowRight','ArrowLeft','ArrowDown','Equal','Minus'].includes(e.code))return;
        e.preventDefault();
        if(e.type==='keydown'){
            pressed.add(e.code);if(e.code==='Equal'||e.code==='Minus')magnify(e.code==='Equal'?1.16:.86);
        }else pressed.delete(e.code);
        draw();
    };
    const stop=()=>{turn=undefined;pressed.clear();pointers.clear();axisX=axisY=lift=0;};
    canvas.addEventListener('pointerdown',start);canvas.addEventListener('pointermove',move);
    canvas.addEventListener('lostpointercapture',end);canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
    canvas.addEventListener('wheel',wheel,{passive:false});
    canvas.addEventListener('keydown',key);canvas.addEventListener('keyup',key);canvas.addEventListener('blur',stop);
    window.addEventListener('blur',stop);
    const down=(k:string)=>Number(pressed.has(k));
    function place(camera:T.PerspectiveCamera,s:FieldState,p:number,dt:number,isolated:number,work?:{focus:T.Vector3;center:T.Vector3;shot:{
        angle:number;pitch:number;radius:number;detailAngle:number;detailPitch:number;detailRadius:number;
    }}){
        const {width,depth,height}=layout(s.type);
        const isWalk=walking(s.view);
        const phase=Math.floor(p),u=ease(p-phase);
        const token=[s.type,s.view,s.reset,isolated>0,!!work,work&&s.macro].join('/');
        if(mode!==token){
            mode=token;stop();travel=s.travel;yaw=tilt=0;zoom=1;
            drone.set(width*.43,height+4,depth+11);
        }
        const forward=axisY+down('KeyW')-down('KeyS')+down('ArrowUp')-down('ArrowDown');
        const right=axisX+down('KeyD')-down('KeyA')+down('ArrowRight')-down('ArrowLeft');
        const rise=lift+down('KeyE')-down('KeyQ');
        const moving=Boolean(forward||right||rise);
        if(isWalk){
            if(forward){
                travel=clamp(travel+forward*dt*.16);
                travelChanged=true;
            }
            yaw-=right*dt*1.25;
        }else if(s.view==='드론'){
            const angle=yaw+.28;
            drone.x+=dt*6*(right*Math.cos(angle)-forward*Math.sin(angle));
            drone.z-=dt*6*(forward*Math.cos(angle)+right*Math.sin(angle));
            drone.y+=rise*dt*5;
            drone.clamp(new T.Vector3(-32,.75,-30),new T.Vector3(32,35,34));
        }else{
            yaw-=right*dt; zoom=clamp(zoom+dt*forward,.56,4.2);
        }
        const front=depth/2+.91;
        const fit=Math.min(1,camera.aspect*1.06);
        const target=new T.Vector3(0,height*.46+1.19,0);
        let angle=.56+yaw,r=Math.hypot(width,height)*(fit<.8?1.73:1.94)/fit,pitch=.32;
        camera.fov=isWalk||s.view==='드론'?clamp(73/zoom,25,95):46;
        camera.updateProjectionMatrix();
        if(isWalk){
            const stairs=s.view==='계단';
            const path=stairPosition(travel,front+1.52);
            const x=stairs?path.x:-width/2+.18+travel*(width-1.18);
            const y=stairs?path.y:(s.level-.5)*storey+1.43;
            const z=stairs?path.z:front-.26;
            const a=(stairs?path.angle:0)+yaw;
            camera.position.set(x,y,z);
            camera.lookAt(x+Math.cos(a),y-Math.tan(clamp(tilt+(stairs?.33:.69),-1.12,1.3)),z+Math.sin(a));
        }else if(s.view==='드론'){
            camera.position.copy(drone);
            const a=yaw+.28;
            camera.lookAt(drone.x-Math.sin(a),drone.y-Math.tan(clamp(tilt+.49,-1.16,1.36)),drone.z-Math.cos(a));
        }else{
            if(work){
                const focus=s.macro;
                target.copy(focus?work.focus:work.center);
                const {shot}=work;
                pitch=focus?shot.detailPitch:shot.pitch;
                angle=yaw+(focus?shot.detailAngle:shot.angle);
                r=(focus?shot.detailRadius:shot.radius)/Math.min(1,camera.aspect*1.18);
            }else if(isolated){
                r=isolated/fit;target.set(0,0,0);pitch=.21;angle+=s.view==='전체'?u*1.24:0;
            }else if(s.view==='단면'||(s.view==='전체'&&phase===1)){
                target.y=(s.level-.5)*storey;pitch=.5;angle=yaw+.39;r=(width+depth)*.79/fit;
            }else if(s.view==='현장소장'){
                const stops=[[0,height*.5,front,-.7],[width*.5,height*.28,0,1.63],[-width*.5+1.2,1.74,front,-.49],[0,4.2,front+1.4,.55]];
                const [x,y,z,a]=stops[s.level-1]||stops[0];
                target.set(x,y,z);angle=yaw+a;r=(s.level===3?4.4:10)/fit;pitch=s.level===3?.3:.18;
            }else if(phase===0){angle+=1.1*(1-u);pitch+=.39*(1-u);r*=1.27-.26*u;}
            else if(phase===2){target.y=2+(height*.52-2)*u;angle=yaw-.67+u*1.27;}
            else if(phase===4){angle+=Math.PI*2*(p-phase);}
            else if(phase===5){angle+=u*.63;pitch+=u*.25;}
            pitch=clamp(pitch+tilt,isolated?-1.3:.035,1.44);
            r/=zoom;
            camera.position.set(Math.sin(angle)*Math.cos(pitch)*r,Math.sin(pitch)*r,Math.cos(angle)*Math.cos(pitch)*r).add(target);
            camera.lookAt(target);
        }
        if(travelChanged){changed();travelChanged=false;}
        return moving;
    }
    return {place,magnify,stop,travel:()=>travel,walk(value:number){travel=clamp(value);draw();},
        joystick(x:number,y:number){axisX=x;axisY=y;draw();},rise(value:number){lift=value;draw();},
        dispose(){
            canvas.removeEventListener('pointerdown',start);canvas.removeEventListener('pointermove',move);
            canvas.removeEventListener('lostpointercapture',end);canvas.removeEventListener('pointerup',end);
            canvas.removeEventListener('pointercancel',end);canvas.removeEventListener('wheel',wheel);
            canvas.removeEventListener('keydown',key);canvas.removeEventListener('keyup',key);
            canvas.removeEventListener('blur',stop);window.removeEventListener('blur',stop);
        }};
}
