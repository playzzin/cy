import React from 'react';
import korea from '../flow/korea.json';

// Hundreds of small island rings make re-tessellating the coast on each vehicle
// frame expensive on software GPUs. Paint the original paths once per selection.
function backdrop(focus?:string) {
    if(!window.Path2D) return;
    const canvas=document.createElement('canvas');
    canvas.width=1000;
    canvas.height=1320;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx) return;
    ctx.scale(2,2);
    ctx.translate(210,320);
    ctx.lineWidth=1.5;
    ctx.strokeStyle='#f4fbff';
    for(const {name,d} of korea.map) {
        const path=new Path2D(d);
        ctx.fillStyle=focus && name.includes(focus)?'#77c9c2':'#c2dae4';
        ctx.fill(path,'evenodd');
        ctx.stroke(path);
    }
    return canvas.toDataURL();
}

export const MapGround=React.memo(function MapGround({focus}:{focus?:string}){
    const image=React.useMemo(()=>backdrop(focus),[focus]);
    return image?<image x="-210" y="-320" width="500" height="660" href={image}/>:
        <>{korea.map.map(r=><path key={r.name} d={r.d} stroke="#fff" fill="#c2dae4"/>)}</>;
});
