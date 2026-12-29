import { MathUtils, Vector3 } from 'three';
import type { Member } from './materialRig';

export type Framing = 'overview' | 'member' | 'solo' | 'joint';
const center=new Vector3(0,1.46,0);

export function cameraAngles(member:Member|undefined, view:Framing) {
    if (view==='overview' && member?.variant==='stairs') return {azimuth:-.52,elevation:.24};
    if (!member || view==='overview') return {azimuth:.63,elevation:.29};
    if (member.part===6 && member.variant==='hatch') return {azimuth:.77,elevation:.54};
    if (member.part===7 && view!=='joint') return {azimuth:-1.06,elevation:.15};
    if (member.part===8 && view!=='joint') return {azimuth:(member.start.x>0 ? Math.PI : 0)-.79,elevation:.35};
    const {start,end,joint}=member;
    const alongZ=(start.z!==end.z && start.x===end.x) || member.part===7;
    const vertical=start.y!==end.y && start.x===end.x && start.z===end.z;
    const side=Math.sign(joint.x) || 1;
    const fromFront=joint.z>=0;
    let azimuth=alongZ ? side*1.27 : (fromFront?0:Math.PI)+.32;
    if ((vertical && !alongZ) || view==='joint') azimuth=Math.atan2(side*.62,fromFront ? .82 : -.82);
    const elevation=view==='joint' ? .42 : vertical ? .23 : start.y===end.y ? .54 : .19;
    return {azimuth,elevation};
}

export const nearestAngle=(from:number,to:number)=>from+Math.atan2(Math.sin(to-from),Math.cos(to-from));

// Compute projected bounds on the camera's horizontal and vertical axes. This
// keeps long members in view on portrait screens without wasting space on posts.
export function cameraFrame(member:Member|undefined, view:Framing, aspect:number,
    azimuth:number, elevation:number, separated:number, scale:Vector3, target:Vector3, size:Vector3) {
    if (!member || view==='overview') {
        if (member?.variant==='stairs') {
            target.set(0,2.35,0);
            return Math.max(5.95+1.4*separated,(3.9+1.48*separated)/aspect);
        }
        target.copy(center);
        return Math.max(3.91+separated*1.94,(2.72+separated*1.89)/aspect);
    }
    if (view==='joint') {
        target.copy(member.joint).addScaledVector(member.offset,separated);
        const extent=member.part===4 && member.start.y!==member.end.y ? .6 : .73;
        return Math.max(extent,extent/aspect);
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
