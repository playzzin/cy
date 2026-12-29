import { MathUtils, Vector3 } from 'three';
import type { Member } from './materialRig';

export type Framing = 'overview' | 'member' | 'solo' | 'joint';
const center=new Vector3(0,1.46,0);

export function cameraAngles(member:Member|undefined, view:Framing) {
    if (!member || view==='overview') return {azimuth:.63,elevation:.29};
    const {start,end,joint}=member;
    const alongZ=start.z!==end.z && start.x===end.x;
    const vertical=start.y!==end.y && start.x===end.x && start.z===end.z;
    const side=Math.sign(joint.x) || 1;
    const fromFront=joint.z>=0;
    let azimuth=alongZ ? side*1.27 : (fromFront?0:Math.PI)+.32;
    if (vertical || view==='joint') azimuth=Math.atan2(side*.62,fromFront ? .82 : -.82);
    const elevation=view==='joint' ? .42 : vertical ? .23 : start.y===end.y ? .54 : .19;
    return {azimuth,elevation};
}

export const nearestAngle=(from:number,to:number)=>from+Math.atan2(Math.sin(to-from),Math.cos(to-from));

// Compute projected bounds on the camera's horizontal and vertical axes. This
// keeps long members in view on portrait screens without wasting space on posts.
export function cameraFrame(member:Member|undefined, view:Framing, aspect:number,
    azimuth:number, elevation:number, separated:number, scale:Vector3, target:Vector3, size:Vector3) {
    if (!member || view==='overview') {
        target.copy(center);
        return Math.max(3.91+separated*1.4,(2.72+separated*1.89)/aspect);
    }
    if (view==='joint') {
        target.copy(member.joint).addScaledVector(member.offset,separated);
        return Math.max(.86,.76/aspect);
    }
    member.bounds.getCenter(target).addScaledVector(member.offset,separated);
    member.bounds.getSize(size).multiply(scale);
    const x=Math.abs(Math.cos(azimuth)),z=Math.abs(Math.sin(azimuth));
    const horizontal=size.x*x+size.z*z;
    const vertical=size.y*Math.cos(elevation)+(size.x*z+size.z*x)*Math.abs(Math.sin(elevation));
    const fit=Math.max(horizontal/aspect,vertical,.12);
    if (view==='solo') return Math.max(fit*1.31,.58*size.length());
    return MathUtils.lerp(Math.max(fit*1.45,1.36,1.15/aspect),Math.max(5.31,4.61/aspect),separated*.55);
}
