import * as T from 'three';
import { clamp, ease } from './model';
import { group, Kit, amber, mint, steel, graphite, contact } from './yard';

function vehicle(root:T.Group,assets:Kit,van:boolean){
    const body=group(root);
    const {rod,box,finish}=assets.batch(body);
    const color=van?0x277199:mint;
    box(graphite,0,.47,0,van?4.35:5.5,.25,1.72);
    if(van){
        box(0xf0f6f6,0,1.3,0,4.3,1.39,1.74);
        box(0x224055,.07,1.63,0,4.21,.53,1.77);
        for(let i=0;i<5;i++)box(0xe0e8ed,-2.08+i*.96,1.63,0,.095,.54,1.79);
        box(color,0,.77,0,4.33,.38,1.77);
    }else{
        box(color,1.94,1.39,0,1.65,1.61,1.85);
        box(0x173d50,2.01,1.74,0,1.53,.65,1.88);
        box(0x133246,2.78,1,0,.03,.31,1.12);
        box(steel,-.8,.72,0,3.8,.16,1.88);
        for(let i=0;i<3;i++)box(0xf5cc4e,-2.56+1.4*i,.73,.96,.16,.1,.035);
    }
    for(const s of [-1,1]){
        for(const x of (van?[-1.38,1.45]:[-1.98,-1.1,1.98])){
            rod(0x1c2b33,[x,.345,s*.7],[x,.345,s*.97],.344);
            rod(steel,[x,.345,s*.97],[x,.345,s*.982],.18);
        }
        box(0xfff0af,van?2.18:2.8,.86,s*.71,.065,.18,.24);
        assets.sign(body,van?'청연 ENG':'다원가설',van?-.28:1.94,van?1.14:1.13,s*(van?.902:.94),van?1.78:1.32,.38,s>0?0:Math.PI);
    }
    finish();contact(body,van?5.6:7,2.7,.05);return body;
}

function person(root:T.Group,assets:Kit,support:boolean){
    const body=group(root),torso=assets.batch(body);
    const vest=support?0xff9933:0xd6e948;
    torso.box(0x17354d,0,.91,0,.36,.26,.25);
    torso.box(vest,0,1.18,0,.444,.415,.26);
    torso.box(0xe7f6ef,0,1.1,0,.454,.067,.27);
    torso.rod(0xd4a180,[0,1.39,0],[0,1.615,0],.134);
    torso.add('round',support?amber:0xffffff,[0,1.63,0],[.17,.13,.177]);
    torso.box(support?amber:0xffffff,0,1.6,.048,.33,.027,.36);
    torso.box(0x163344,0,1.53,.127,.23,.052,.048);
    torso.finish();contact(body,1.04,.88,.043);
    const sides=[-1,1].map(dir=>{
        const leg=group(body,dir*.101,.86,0),arm=group(body,dir*.26,1.34,0);
        const pants=assets.batch(leg),sleeve=assets.batch(arm);
        pants.rod(graphite,[0,0,0],[0,-.75,0],.086);
        pants.box(0x202734,0,-.79,.036,.172,.14,.288);
        sleeve.rod(0x225169,[0,0,0],[0,-.51,0],.071);
        sleeve.add('round',0xeaeded,[0,-.55,0],[.073,.093,.065]);
        pants.finish();sleeve.finish();return {arm,leg,dir};
    });
    return (x:number,z:number,distance:number,swing:number,visible:boolean)=>{
        body.visible=visible;
        body.position.set(x,Math.abs(swing)*.045,z);
        for(const {arm,leg,dir} of sides){arm.rotation.x=dir*swing*.83;leg.rotation.x=-dir*swing;}
        body.rotation.y=Math.PI+distance;
    };
}

export function logistics(root:T.Group,assets:Kit){
    const truck=vehicle(root,assets,false),van=vehicle(root,assets,true);
    const forklift=group(root),base=assets.batch(forklift);
    base.box(amber,0,.57,.15,1.16,.76,1.65);
    base.box(graphite,0,.99,.36,.78,.27,.72);
    for(const s of [-1,1]){
        for(const z of [-.43,.7])base.rod(0x253846,[s*.45,.263,z],[s*.68,.263,z],.26);
        base.box(graphite,s*.46,1.18,-.71,.11,2.36,.11);
        base.box(graphite,s*.46,1.36,.69,.072,1.39,.072);
    }
    base.box(amber,0,2.06,.04,1.14,.1,1.56);
    base.box(mint,0,1.31,.15,.47,.43,.37);
    base.add('round',0xf8f7ee,[0,1.7,.12],[.18,.16,.18]);
    base.finish();
    forklift.rotation.y=Math.PI;
    contact(forklift,2.2,2.8,.05);
    const forks=group(forklift),tines=assets.batch(forks);
    for(const s of [-1,1])tines.box(0x435464,s*.33,0,-1.39,.11,.065,1.47);
    tines.finish();
    const cargo=group(root),pallet=assets.batch(cargo);
    for(const x of [-1.17,1.17]){
        pallet.box(0xb28451,x,.066,0,.17,.13,1.38);
        pallet.box(graphite,x,.39,0,.074,.594,1.24);
    }
    for(let i=0;i<21;i++){
        const y=.225+Math.floor(i/7)*.177,z=i%7*.172-.515;
        pallet.rod(steel,[-1.79,y,z],[1.79,y,z],.077);
        pallet.rod(0x324556,[1.788,y,z],[1.798,y,z],.05);
    }
    pallet.finish();
    const workers=Array.from({length:6},(_,i)=>person(root,assets,i>=3));
    return (p:number)=>{
        const exit=ease((p-8.83)*6),back=p>=8;
        const loaded=back?1-ease((p-8.36)*2.26):ease((p-2.06)*1.44);
        const arrival=back?ease((p-8)*3.1):ease(p-1);
        const x=-10.75-16*(1-arrival)+38*exit;
        truck.position.set(x,0,11.13);
        van.position.set(6+20*(1-ease((p-1.21)*.92))-31*ease((p-8.69)*4.3),0,9.14);
        van.rotation.y=Math.PI;
        const lift=.04+.735*(1-ease((loaded-.68)/.32))+.28*Math.sin(loaded*Math.PI);
        const z=11.13-3.76*loaded;
        const engage=back?1-ease((p-8.8)*6):ease((p-1.82)*4.45)*(1-ease((p-2.78)*5));
        forklift.position.set(-11.55,0,z-1.77-1.28*(1-engage));forks.position.y=lift;
        cargo.position.set(loaded===0?x-.8:-11.55,lift+.035,z);
        cargo.visible=!back?p<5:p>8.28;
        forklift.visible=(p>1.75&&p<3)||(p>8.28&&p<8.98);
        van.visible=p>=1.21&&p<8.99;
        truck.visible=(p>.92&&p<3.31)||p>8;
        if(p>=3&&p<3.31)truck.position.x+=ease((p-3)*3.3)*38;
        const leave=ease((p-8)*1.42);
        workers.forEach((pose,i)=>{
            const start=3.15+.08*i;
            const amount=clamp((p-start)/.82)*(1-leave);
            const dx=(i%3)*1.12-1.1;
            pose(6+dx-amount*(i<3?3.1:.6),8.1-(i<3?0:.54)-amount*(i<3?.48:.94),
                (i<3?1.35:.51)+(leave>0?Math.PI:0),amount>0&&amount<1?.48*Math.sin(amount*31):0,p>start&&p<8.7);
        });
    };
}
