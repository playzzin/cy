import * as T from 'three';
import type { FittingModel } from './fittingModel';
import { fitDrag, FitHint } from './fitting';

type Events={
    hint:(value:FitHint)=>void;
    fitted:(value:FitHint)=>void;
    miss:()=>void;
};
export function fittingDrag(canvas:HTMLCanvasElement,camera:T.PerspectiveCamera,ui:HTMLElement,request:()=>void,events:Events){
    const ray=new T.Raycaster();
    const from=new T.Vector2(),to=new T.Vector2(),start=new T.Vector2();
    const projection=new T.Vector3();
    let model:FittingModel|undefined,id:number|undefined,close=false,enabled=false;
    let width=1,height=1,settledUntil=0;
    const pixel=(point:T.Vector3,out:T.Vector2)=>{
        projection.copy(point).project(camera);
        out.set((projection.x+1)*width/2,(1-projection.y)*height/2);
        return projection.z;
    };
    function guide(){
        if(!model)return;
        const grab=new T.Vector2();
        pixel(model.from.clone().sub(model.start).add(model.held.position),grab);
        const line=to.clone().sub(grab);
        ui.style.setProperty('--x',grab.x+'px');
        ui.style.setProperty('--y',grab.y+'px');
        ui.style.setProperty('--dx',to.x+'px');ui.style.setProperty('--dy',to.y+'px');
        ui.style.setProperty('--angle',Math.atan2(line.y,line.x)+'rad');
        ui.style.setProperty('--size',line.length()+'px');
        ui.dataset.ready=String(close);
        ui.dataset.active=String(id!==undefined);
    }
    function cancel(){
        if(id===undefined&&!settledUntil)return;
        settledUntil=0;
        if(model){
            model.held.position.copy(model.start);model.highlight(false);
        }
        id=undefined;close=false;guide();request();
    }
    function sync(next:FittingModel|undefined,canDrag:boolean){
        if(next!==model){
            cancel();model=next;
            if(model){
                events.hint(model.hint);
                ui.dataset.kind=model.hint.kind;
            }
        }
        enabled=!!model&&canDrag;
        ui.hidden=!enabled;
        if(!model||!enabled)return;
        width=canvas.clientWidth;height=canvas.clientHeight;
        pixel(model.from,from);pixel(model.to,to);
        const aligned=from.distanceTo(to)<18;
        ui.dataset.aligned=String(aligned&&!settledUntil);
        enabled=!aligned&&!settledUntil;
        guide();
        if(settledUntil){
            if(performance.now()<settledUntil){request();return;}
            settledUntil=0;close=false;ui.hidden=true;
            events.fitted(model.hint);
        }
    }
    function begin(e:PointerEvent){
        if(!enabled||!model||id!==undefined||e.button!==0)return false;
        const rect=canvas.getBoundingClientRect();
        const x=e.clientX-rect.left,y=e.clientY-rect.top;
        ray.setFromCamera(new T.Vector2(x/width*2-1,1-y/height*2),camera);
        const grab=Math.hypot(x-from.x,y-from.y)<(e.pointerType==='mouse'?22:32);
        if(!grab&&!ray.intersectObject(model.held,true).length)return false;
        start.set(e.clientX,e.clientY);id=e.pointerId;close=false;
        guide();request();return true;
    }
    function move(e:PointerEvent){
        if(!model||id!==e.pointerId)return false;
        const delta=new T.Vector2(e.clientX,e.clientY).sub(start);
        const pin=model.hint.kind!=='member';
        const fit=fitDrag(from,to,delta,pin,e.pointerType!=='mouse');
        close=fit.close;
        const held=model.held;
        if(close)held.position.copy(model.goal);
        else if(pin)held.position.lerpVectors(model.start,model.goal,fit.fraction);
        else{
            // Drag in the camera plane, interpolating depth so dropping at the guide
            // always reaches the original 3D joint even after rotating the view.
            const point=from.clone().add(delta);
            const z0=pixel(model.from,from),z1=pixel(model.to,to);
            projection.set(point.x*2/width-1,1-point.y*2/height,z0+(z1-z0)*fit.fraction).unproject(camera);
            held.position.copy(model.start).add(projection).sub(model.from);
        }
        model.highlight(close);guide();request();
        return true;
    }
    function end(e:PointerEvent){
        if(!model||e.pointerId!==id)return false;
        if(e.type!=='pointerup'){cancel();return true;}
        move(e);
        if(close){
            // Hold the exact seated transform and check mark briefly before changing cameras.
            id=undefined;enabled=false;
            settledUntil=performance.now()+170;
            request();
        }else{
            cancel();events.miss();
        }
        return true;
    }
    return {sync,begin,move,end,cancel,dragging:()=>id!==undefined};
}
