import * as T from 'three';
import { Building, layout, storey } from './model';

export type Point=[number,number,number];
export const steel=0xb2cad8, graphite=0x203949, amber=0xf5ac2c, mint=0x018c81;
const up=new T.Vector3(0,1,0);
type Shape='box'|'tube'|'round';
type Item={matrix:T.Matrix4; color:number; part:number};
// One draw per material/shape per moving group. Instance metadata stays available to picking.
export function kit(){
    const shapes={box:new T.BoxGeometry(),tube:new T.CylinderGeometry(1,1,1,9),round:new T.IcosahedronGeometry(1,1)};
    const finishes=[new T.MeshStandardMaterial({roughness:.87}),new T.MeshStandardMaterial({roughness:.38,metalness:.48})];
    const textures:T.Texture[]=[];
    function batch(parent:T.Object3D,system?:5|9){
        const items=new Map<string,Item[]>();
        function add(kind:Shape,color:number,point:Point,size:Point,part=-1,rotation=new T.Quaternion()){
            const key=kind+(kind==='tube'||part>=0?'1':'0');
            if(!items.has(key)) items.set(key,[]);
            items.get(key)!.push({color,part,matrix:new T.Matrix4().compose(new T.Vector3(...point),rotation,new T.Vector3(...size))});
        }
        function box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,part=-1){
            add('box',color,[x,y,z],[w,h,d],part);
        }
        function rod(color:number,a:Point,b:Point,r:number,part=-1){
            const delta=new T.Vector3(...b).sub(new T.Vector3(...a));
            const length=delta.length();
            if(!length)return;
            add('tube',color,[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],[r,length,r],part,
                new T.Quaternion().setFromUnitVectors(up,delta.normalize()));
        }
        function finish(shadow=true){
            for(const [key,list] of items){
                const mesh=new T.InstancedMesh(shapes[key.slice(0,-1) as Shape],finishes[+key.slice(-1)],list.length);
                mesh.userData={system,parts:list.map(i=>i.part)};
                list.forEach((v,i)=>{mesh.setMatrixAt(i,v.matrix);mesh.setColorAt(i,new T.Color(v.color));});
                mesh.castShadow=shadow;mesh.receiveShadow=true;parent.add(mesh);
            }
            items.clear();
        }
        return {box,rod,add,finish};
    }
    function sign(parent:T.Object3D,text:string,x:number,y:number,z:number,w:number,h:number,angle=0){
        const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
        const ctx=canvas.getContext('2d')!;
        ctx.fillStyle='#073647';ctx.fillRect(0,0,512,128);
        ctx.fillStyle='#1cd6b9';ctx.fillRect(0,0,17,128);
        ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='900 68px sans-serif';ctx.fillText(text,262,89,452);
        const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;textures.push(map);
        const sign=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
        sign.position.set(x,y,z);sign.rotation.y=angle;parent.add(sign);
    }
    function dispose(root:T.Object3D){
        const materials=new Set<T.Material>(finishes);
        const geometries=new Set<T.BufferGeometry>(Object.values(shapes));
        root.traverse(obj=>{
            if(obj instanceof T.Mesh){
                geometries.add(obj.geometry);materials.add(obj.material);
                if(obj instanceof T.InstancedMesh)obj.dispose();
            }
        });
        materials.forEach(m=>m.dispose());geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());
    }
    return {batch,sign,dispose};
}
export type Kit=ReturnType<typeof kit>;
export function group(parent:T.Object3D,x=0,y=0,z=0){
    const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;
}

// Static contact shadows keep the objects grounded even without dynamic shadow maps.
export function contact(root:T.Object3D,w:number,d:number,y:number,x=0,z=0){
    const mesh=new T.Mesh(new T.PlaneGeometry(w,d),new T.ShaderMaterial({
        transparent:true,depthWrite:false,
        vertexShader:`varying vec2 offset;
            void main(){offset=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec2 offset;
            void main(){vec2 a=offset*offset;gl_FragColor=vec4(.04,.09,.15,.37*(1.-smoothstep(.14,1.,dot(a,a))));}`,
    }));
    mesh.position.set(x,y,z);mesh.rotation.x=-Math.PI/2;root.add(mesh);
}

export function yard(scene:T.Scene,type:Building,assets:Kit){
    const {width,depth,height,levels,bays,rows}=layout(type);
    const sky=new T.Color();
    scene.background=sky;
    const fog=new T.Fog(0xd9ecfa,30,85);scene.fog=fog;
    const sun=new T.DirectionalLight();
    sun.shadow.camera.left=sun.shadow.camera.bottom=-20;
    sun.shadow.camera.right=sun.shadow.camera.top=20;
    sun.shadow.camera.far=90;sun.shadow.normalBias=.025;sun.shadow.bias=-.0004;
    const fill=new T.HemisphereLight(0xeaf9ff,0xc2b7ad,1.85);
    const edge=new T.DirectionalLight(0xbadfff,1.12);edge.position.set(-10,7,-9);
    scene.add(sun,fill,edge);
    const environment=group(scene);
    const gradient=new T.ShaderMaterial({
        side:T.BackSide,depthWrite:false,uniforms:{horizon:{value:sky},zenith:{value:new T.Color()}},
        vertexShader:`varying float height;
            void main(){height=normalize(position-cameraPosition).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying float height;uniform vec3 horizon,zenith;
            void main(){gl_FragColor=vec4(mix(horizon,zenith,smoothstep(-.04,.58,height)),1.);
            #include <colorspace_fragment>
            }`,
    });
    environment.add(new T.Mesh(new T.SphereGeometry(102,32,16),gradient));
    contact(environment,width*1.54,depth*1.8,.015);
    contact(environment,7.9,10.1,.016,13,-1);
    contact(environment,6.5,4,.016,12,5.3);
    const city=group(environment);
    const far=assets.batch(city);
    const windows=group(city);
    const lit=new T.MeshBasicMaterial({color:0xffdf93});
    const lights=assets.batch(windows);
    for(let i=0;i<58;i++){
        const angle=i*2.4,r=42+i%7*3,x=Math.cos(angle)*r,z=Math.sin(angle)*r;
        const high=4+(i*17%23)*.7;
        far.box([0x91adbf,0xa5b6c3,0xc9d7db][i%3],x,high/2,z,5,high,5);
        for(let floor=1;floor<high;floor+=1.45){
            far.box(0x688ca1,x,floor,z,5.04,.5,5.04);
            if(floor%3<1)lights.box(amber,x,floor,z,5.06,.43,5.06);
        }
    }
    for(let i=-8;i<=8;i++){
        for(const [x,z] of [[i*2.8,-16],[i*2.8,20],[-23,2*i],[23,2*i]]){
            far.rod(0x554a3f,[x,0,z],[x,1.45,z],.12);
            far.add('round',i%2?0x497b68:0x679e75,[x,1.82,z],[.84,1.24,.87]);
        }
    }
    far.finish(false);
    const land=assets.batch(environment);
    for(const sign of [-1,1]){
        land.box(0x576875,sign*20.6,-.037,0,4.21,.081,65);
        land.box(0x809a81,sign*24,-.04,0,2.44,.068,40);
        for(let i=-10;i<=10;i++)land.box(0xf7f7db,sign*20.6,.016,i*3, .062,.012,1.65);
        land.box(0xc4c7b0,sign*16, .027,9.94,5,.021,.065);
    }
    land.box(0x9aa9a7,0,-.32,0,170,.5,170);
    land.box(0xbab8ae,0,-.04,0,37,.08,27);
    land.box(0x465966,0,-.022,15.6,150,.1,5.15);
    land.box(0x7c8c93,0,.012,10.3,37,.02,4.6);
    for(let i=-16;i<=16;i++){
        land.box(0xf7d778,i*3,.034,15.6,1.7,.012,.072);
        if(i%2===0)land.box(0xfffbdf,i,.032,8.25,1,.01,.069);
    }
    for(const side of [-1,1]){
        for(let j=0;j<13;j++){
            if(j>=10)continue;
            land.box(0x97aab2,side*18,1,j*2-12, .08,2,1.96);
            land.box(mint,side*18,1.77,j*2-12,.1,.22,1.96);
        }
        for(let j=0;j<17;j++){
            land.box(0xdde3e3,j*2.1-16.8,.82,side*13,2.06,1.65,.12);
            land.box(mint,j*2.1-16.8,1.47,side*13,2.06,.24,.15);
        }
    }
    for(let i=0;i<5;i++){
        const x=8+i*.86;
        land.box(graphite,x,.07,7.85,.32,.1,.32);
        land.rod(0xee6c29,[x,.1,7.85],[x,.52,7.85],.095);
        land.rod(0xffffff,[x,.34,7.85],[x,.44,7.85],.098);
    }
    land.finish(false);
    const {box,rod,finish}=assets.batch(environment);
    box(0xe3eaea,13,1.32,-1,5,2.64,7.4);
    box(0x007d78,13,2.63,-1,5.24,.25,7.65);
    box(graphite,14.25,1.04,2.73,1.08,2.04,.08);
    for(let i=0;i<3;i++)box(0x456478,11.1+i*.9,1.44,2.74,.76,.94,.06);
    assets.sign(environment,'청연 ENG',13,2.23,2.8,3.3,.61);
    for(let p=0;p<2;p++)for(let i=0;i<10;i++){
        const z=4.15+p*1.5+i%5*.16,y=.13+Math.floor(i/5)*.18;
        rod(steel,[10,y,z],[14,y,z],.078);
    }
    const towerX=-width/2-4.5,towerZ=-depth/2+1,top=height+4;
    box(0x718493,towerX,.36,towerZ,2.5,.72,2.5);
    for(const dx of [-.49,.49])for(const dz of [-.49,.49]){
        rod(amber,[towerX+dx,0,towerZ+dz],[towerX+dx,top,towerZ+dz],.087);
        for(let y=1;y<top-1;y+=1.4){
            rod(amber,[towerX+dx,y,towerZ+dz],[towerX-dx,y+1.4,towerZ+dz],.048);
            rod(amber,[towerX+dx,y,towerZ+dz],[towerX+dx,y+1.4,towerZ-dz],.048);
        }
    }
    finish();
    const arm=group(environment,towerX,top,towerZ),boom=assets.batch(arm);
    boom.box(graphite,-3.7,.2,0,2,1,1.4);
    boom.box(0xf8b432,.3,.35,.75,1.55,1.56,1.35);
    boom.box(0x174153,.45,.54,.8,1.34,.8,1.39);
    for(const z of [-.43,.43]){
        boom.rod(amber,[-4.3,0,z],[17,0,z],.086);
        boom.rod(amber,[-4.3,.75,z],[17,.75,z],.074);
        boom.rod(graphite,[0,3.3,0],[15,.8,z],.032);
        boom.rod(graphite,[0,3.3,0],[-4,.8,z],.032);
        for(let x=-4;x<17;x++)boom.rod(amber,[x,0,z],[x+1,.75,z],.055);
    }
    boom.rod(amber,[0,.1,0],[0,3.4,0],.13);
    boom.rod(graphite,[10,0,0],[10,-2.32,0],.032);
    boom.box(amber,10,-2.51,0,.32,.42,.33);boom.finish();
    const concrete=new T.MeshStandardMaterial({roughness:.8});
    const floors=Array.from({length:levels},(_,i)=>{
        const floor=group(scene,0,storey*i,0),shape=assets.batch(floor);
        const lid=group(floor),slab=assets.batch(lid);
        slab.box(0xb3bbbc,0,storey-.115,0,width+.32,.23,depth+.32);
        slab.box(0xe4e6e0,0,storey-.073,0,width+.36,.12,depth+.36);
        for(let x=0;x<=bays;x++)for(let z=0;z<=rows;z++){
            if((x===0||x===bays||x%2===0)&&(z===0||z===rows||z%2===0))
                shape.box(0x9daeb2,x*2.4-width/2,storey/2,z*2.4-depth/2,.34,storey,.34);
        }
        if(type==='apartment'){
            shape.box(0xa5b5bc,-1,storey/2,-depth/2+.65,2.8,storey,1.6);
            shape.box(0x336375,-1,storey/2,-depth/2-.17,1.3,storey,.05);
        }else if(type==='retail'){
            shape.box(0x46768b,0,1.5,-depth/2,width-.6,3,.05);
            for(let j=0;j<8;j++)shape.box(0xd4e4e6,j*(width-.7)/7-width/2+.35,1.5,-depth/2+.1,.075,3,.08);
        }else for(let j=0;j<4;j++)shape.box(0x526779,j*3-4.5,1.32,-depth/2,2.7,2.64,.12);
        slab.finish();shape.finish();
        // A separate material allows section opacity without fading the surrounding scene.
        const meshes=[...lid.children,...floor.children].filter((m):m is T.Mesh=>m instanceof T.Mesh);
        meshes.forEach(m=>{m.material=concrete;});
        const bulbs=group(lid);
        const bulb=assets.batch(bulbs);
        bulb.box(0xffe4a4,0,storey-.28,0,width*.62,.08,.11);bulb.finish(false);
        bulbs.children.forEach(obj=>{(obj as T.Mesh).material=lit;});
        return {floor,lid,bulbs};
    });
    lights.finish(false);
    windows.children.forEach(obj=>{(obj as T.Mesh).material=lit;});
    return {arm,city,environment,floors,sun,concrete,sky,fog,lights:(time:number)=>{
        const shade=[0xecbbb4,0xc9e7f4,0xf6baa0,0x142943][time];
        sky.setHex(shade);fog.color.setHex(shade);
        gradient.uniforms.zenith.value.setHex([0x5b76a2,0x3087ce,0x584b8c,0x030e20][time]);
        floors.forEach(({bulbs})=>{bulbs.visible=time===3||time===0;});
        sun.position.set([-21,-14,24,9][time],[11,24,10,18][time],14);
        sun.color.setHex([0xffbc8b,0xfff5df,0xff944a,0xa3bdef][time]);
        sun.intensity=[2.1,2.35,2.5,1.12][time]; fill.intensity=[1.35,1.91,1.29,.72][time];
        edge.intensity=time===3?1.45:.99;
        windows.visible=time===3||time===0;
    }};
}
