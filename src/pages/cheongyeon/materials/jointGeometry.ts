import { ExtrudeGeometry, Path, Shape } from 'three';

// Illustration coordinates, not fabrication geometry. The two catalogue details
// (5-2 and 9-2) show different plates. Use real openings so light passes through.
export function connectionPlate(scaffold:boolean) {
    const plate=new Shape();
    const count=scaffold ? 8 : 4;
    const points=scaffold ? 8 : 48;
    for (let i=0;i<points;i++) {
        const a=2*Math.PI*i/points+(scaffold ? Math.PI/8 : 0);
        const r=scaffold ? 1 : .87+.13*Math.cos(4*a);
        if (!i) plate.moveTo(r*Math.cos(a),r*Math.sin(a));
        else plate.lineTo(r*Math.cos(a),r*Math.sin(a));
    }
    plate.closePath();
    for(let i=0;i<count;i++) {
        const a=i*2*Math.PI/count, c=Math.cos(a), s=Math.sin(a);
        const slot=new Path();
        const points=[[.54,-.135],[.54,.135],[.84,.17],[.84,-.17]];
        points.forEach(([u,v],j)=>{
            const x=u*c-v*s, y=u*s+v*c;
            if(j===0) slot.moveTo(x,y);
            else slot.lineTo(x,y);
        });
        slot.closePath();
        plate.holes.push(slot);
    }
    return new ExtrudeGeometry(plate,{depth:1,bevelEnabled:false}).translate(0,0,-.5).rotateX(-Math.PI/2);
}

export function sleeveGeometry() {
    const ring=new Shape();
    ring.absarc(0,0,1,0,Math.PI*2,false);
    const bore=new Path();
    bore.absarc(0,0,.8,0,Math.PI*2,true);
    ring.holes.push(bore);
    return new ExtrudeGeometry(ring,{depth:1,bevelEnabled:false,curveSegments:12}).translate(0,0,-.5).rotateX(-Math.PI/2);
}
