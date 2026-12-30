import * as T from 'three';
import { makeMaterialRig, poseLid } from '../materialRig';
import { Building, FieldState, layout, storey, assembly, layerProgress, ease } from './model';
import { Kit, group, Point, amber, steel, graphite } from './yard';

export function structure(root:T.Group,type:Building,assets:Kit){
    const {width,depth,bays,rows,levels}=layout(type);
    const front=depth/2+.91;
    const outside=group(root);
    const stairs=group(outside,0,0,front+1.52);
    const hatch=group(outside,-width/2+1.2,storey/2,front+.54);
    const panel=assets.batch(hatch,9);
    panel.box(0x6d909d,0,0,-.34,1.72,.065,.66,6);
    for(let i=0;i<12;i++)panel.box(0x405c72,(i-5.5)*.135,.034,-.34,.024,.005,.56,6);
    panel.box(amber,.62,.043,-.59,.29,.025,.055,6);
    panel.finish();
    const frames=Array.from({length:levels},(_,i)=>{
        const base=i*storey;
        const inside=group(root,0,base,0);
        const stays=assets.batch(inside,5);
        for(let x=0;x<bays;x++)for(let z=0;z<rows;z++){
            const a=(x+.5)*2.4-width/2,b=(z+.5)*2.4-depth/2;
            stays.box(graphite,a,.04,b,.32,.08,.32,5);
            stays.rod(steel,[a,.06,b],[a,.46,b],.057,5);
            stays.rod(0xa2c1cc,[a,.36,b],[a,2.91,b],.064,0);
            stays.rod(0x527787,[a,2.67,b],[a,2.88,b],.091,4);
            stays.rod(steel,[a,2.87,b],[a,3.04,b],.043,3);
            stays.box(amber,a,3.045,b,.29,.065,.32,3);
            for(const sign of [-1,1])stays.box(amber,a+sign*.135,3.12,b,.025,.18,.32,3);
            for(const h of [.55,1.55,2.54]){
                stays.rod(steel,[a,h-.02,b],[a,h+.02,b],.102,0);
                if(x<bays-1)stays.rod(steel,[a,h,b],[a+2.4,h,b],.038,1);
                if(z<rows-1)stays.rod(steel,[a,h,b],[a,h,b+2.4],.038,1);
            }
            if(x<bays-1&&(x+z)%2===0)stays.rod(0x4b8993,[a,.55,b+.06],[a+2.4,2.54,b+.06],.037,2);
            if(z===0)stays.box(0xdf9c37,a,3.16,0,.19,.17,depth-.1,6);
        }
        stays.finish();
        return inside;
    });
    const facade=Array.from({length:levels*2},(_,i)=>{
        const layer=group(outside,0,i*storey/2,0);
        const {box,rod,finish}=assets.batch(layer,9);
        const h=storey/2;
        for(let face=0;face<4;face++){
            const side=face%2!==0,sign=face<2?1:-1;
            const count=side?rows:bays;
            const at=(t:number,y:number,d:number):Point=>side?[sign*(width/2+.91+d),y,t]:[t,y,sign*(front+d)];
            for(let j=0;j<=count;j++){
                const x=-count*1.2+j*2.4;
                for(const d of [-.52,.52]){
                    if(i===0)box(0x45667a,...at(x,.045,d),.27,.09,.27,5);
                    rod(steel,at(x,0,d),at(x,h,d),.042,0);
                    rod(0x5b778e,at(x,h-.21,d),at(x,h-.14,d),.081,0);
                    if(i===levels*2-1)rod(steel,at(x,h,d),at(x,h+1,d),.042,0);
                    if(j===count)continue;
                    rod(steel,at(x,h-.14,d),at(x+2.4,h-.14,d),.038,1);
                    if(d>0){
                        if(!(face===0 && j===Math.floor(bays/2) && i<2))
                            for(const y of [h+.46,h+.95])rod(steel,at(x,y,d),at(x+2.4,y,d),.03,4);
                        if(j%2===0)rod(0x7198a9,at(x,i===0?.22:0,d+.05),at(x+2.4,h-.14,d+.05),.034,2);
                        box(amber,...at(x,h-.085,d),.107,.081,.107,1);
                    }
                }
                rod(steel,at(x,h-.115,-.52),at(x,h-.115,.52),.035,1);
                if(j<count){
                    const platform=(mid:number,len:number,d:number,w:number)=>box(0x7895a6,...at(mid,h-.044,d),side?w:len,.081,side?len:w,3);
                    if(face===0&&i===0&&j===0){
                        platform(x+1.20,2.39,-.35,.31);
                        for(const s of [-1,1]){
                            platform(x+1.2+s*1.036,.31,.17,.69);
                            rod(steel,[x+1.2+s*.24,.1,front+.16],[x+1.2+s*.24,h,front+.16],.025,7);
                        }
                        for(let n=1;n<7;n++)rod(steel,[x+.96,n*.245,front+.16],[x+1.44,n*.245,front+.16],.022,7);
                    }else{
                        for(const d of [-.246,.246])platform(x+1.2,2.39,d,.473);
                    }
                }
            }
        }
        for(const sx of [-1,1])for(const sz of [-1,1]){
            const x=width/2,z=depth/2;
            box(0x819dac,sx*(x+.9),h-.04,sz*(z+.9),1.05,.079,1.05,3);
            rod(steel,[sx*(x+1.42),0,sz*(z+1.42)],[sx*(x+1.42),h,sz*(z+1.42)],.044,0);
            for(const y of [h-.13,h+.46,h+.95]){
                rod(steel,[sx*x,y,sz*(z+1.43)],[sx*(x+1.43),y,sz*(z+1.43)],.033,y<h?1:4);
                rod(steel,[sx*(x+1.43),y,sz*z],[sx*(x+1.43),y,sz*(z+1.43)],.033,y<h?1:4);
            }
            box(0x819dac,sx*(x+.185),h-.04,sz*(z+.9),.39,.079,1.05,3);
            box(0x819dac,sx*(x+.9),h-.04,sz*(z+.185),1.05,.079,.39,3);
        }
        // Small surface detail is only drawn when the camera approaches this storey.
        const lod=new T.LOD();
        lod.position.set(0,h,front);layer.add(lod);
        const near=new T.Group(),trim=assets.batch(near,9);
        for(let j=0;j<bays;j++){
            const x=-width/2+j*2.4;
            if(i!==0||j!==0)for(const d of [-.246,.246]){
                for(let n=0;n<14;n++)trim.box(0x536f80,x+.16+n*.16,.0005,d,.033,.009,.28,3);
            }
            for(const d of [-.52,.52]){
                trim.box(amber,x+.075,-.115,d,.044,.18,.049,1);
                trim.rod(0x506672,[x,-.04,d],[x,.085,d],.054,0);
            }
        }
        trim.finish(false);
        lod.addLevel(near,0);lod.addLevel(new T.Group(),12,.1);
        if(i===levels*2-2)assets.sign(layer,'청연 ENG',-2.4,h+.33,front+.644,4.4,1.12);
        finish();
        return layer;
    });
    const tower=assets.batch(stairs,9);
    for(const x of [-1.59,-.99,.99,1.59])for(const z of [-.69,.69]){
        tower.rod(steel,[x,0,z],[x,2*storey+1,z],.045,0);
        tower.box(graphite,x,.04,z,.24,.08,.24,5);
    }
    for(let i=0;i<4;i++){
        const dir=i%2?-1:1,h=storey/2,y=i*h,z=dir*.34;
        for(let j=0;j<10;j++){
            const x=dir*(-.99+(j+.5)*.198),top=y+h*(j+1)/10;
            tower.box(0x456880,x,top-.05,z,.2,.09,.65,8);
            tower.box(amber,x-dir*.092,top,z,.024,.012,.65,8);
        }
        for(const edge of [z-.31,z+.31]){
            tower.rod(steel,[-dir*.99,y,edge],[dir*.99,y+h,edge],.054,8);
            tower.rod(amber,[-dir*.99,y+.89,edge],[dir*.99,y+h+.89,edge],.028,4);
        }
        tower.box(steel,dir*1.29,y+h-.05,0,.6,.08,1.38,8);
        for(const d of [-.69,.69]){
            tower.rod(steel,[-1.59,y+h,d],[1.59,y+h,d],.031,1);
            tower.rod(steel,[-1.59,y,d],[1.59,y+h,d],.03,2);
        }
    }
    tower.finish();
    return (state:FieldState,progress:number,cut:boolean,lid:number)=>{
        const {shoring,scaffold}=assembly(progress);
        const layer=(g:T.Group,value:number)=>{
            g.visible=value>0;
            g.position.y=g.userData.base??g.position.y;
            g.userData.base=g.position.y;
            g.position.y+=(1-ease(value))*.7;
        };
        frames.forEach((f,i)=>layer(f,cut?Number(i===state.level-1)*(state.view==='단면'?1:shoring):layerProgress(shoring,i,levels)));
        outside.visible=!cut;
        facade.forEach((f,i)=>layer(f,layerProgress(scaffold,i,levels*2)));
        stairs.visible=hatch.visible=scaffold>.08;
        stairs.scale.y=.01+.99*ease(scaffold*1.45);
        hatch.rotation.x=lid*Math.PI*.49;
    };
}

// Detail views use the original catalogue mesh, joint geometry and access variants.
export function detail(parent:T.Group,system:5|9,part:number,connection:boolean){
    const rig=makeMaterialRig(system),root=group(parent);
    const mode=system===5?'deck':part===8?'stairs':part===6||part===7?'hatch':'deck';
    const representative=rig.representative(part,mode);
    rig.isolate(connection?undefined:representative,mode);
    const bounds=new T.Box3();
    for(const {mesh,part:index} of rig.pieces){
        if(!mesh.visible)continue;
        mesh.userData={system,part:index};root.add(mesh);
        bounds.expandByObject(mesh);
    }
    rig.highlight(part,connection?representative:undefined,connection);
    const center=connection&&representative?representative.joint.clone():bounds.getCenter(new T.Vector3());
    root.position.copy(center).negate();
    const distance=connection?1.15:Math.max(.5,bounds.getSize(new T.Vector3()).length()*1.32);
    const zero=new T.Vector3();
    const pins=rig.pieces.filter(piece=>piece.tint==='pin');
    return {distance,update:(lid:number,stroke=1)=>{
            if(mode==='hatch' && connection)for(const p of rig.pieces)if(p.lid)poseLid(p.mesh,lid,zero);
            for(const pin of pins)pin.mesh.position.y=(1-ease(stroke))*.19;
        },
        dispose(){parent.remove(root);rig.dispose();}};
}
