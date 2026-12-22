import { DirectionalLight, HemisphereLight, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { disposeModel, makeLeader } from './leaderModel';
import type { LeaderAction, LeaderStyle } from './leaderStyle';

type Model = ReturnType<typeof makeLeader>;
const scene = new Scene();
const camera = new OrthographicCamera(-2, 2, 1.6, -1.6, .1, 20);
camera.position.set(0, .02, 8);
scene.add(new HemisphereLight(0xfffaff, 0xffbcab, 1.65));
function light(tint: number, power: number, x: number, y: number, z: number) {
    const lamp = new DirectionalLight(tint, power);
    lamp.position.set(x, y, z);
    scene.add(lamp);
}
light(0xfff0df, 2.02, -4, 6, 5);
light(0xd3ecff, .91, 4, 1, 3);
light(0x99ebff, 3.6, 2, 3, -4);
let renderer: WebGLRenderer | undefined;
let clients = 0;
let cleanup: number | undefined;

function pose(model: Model, action: LeaderAction, t: number, still: boolean) {
    const { head, arm, rig, palm, fingers, eyes } = model;
    const progress = Math.min(t / 2.4, 1);
    const turn = action === 'turn' ? (1 - Math.cos(progress * Math.PI)) * Math.PI : 0;
    const envelope = Math.sin(progress * Math.PI);
    const beat = Math.sin(t * Math.PI * 2.4);
    const cheer = action === 'cheer' ? envelope : 0;
    const wave = action === 'wave' ? envelope : 0;
    rig.rotation.y = -.16 + turn;
    rig.position.y = still ? 0 : .019 * Math.sin(t * 2.8) + cheer * (.053 + .042 * beat);
    head.rotation.set(.018 + wave * .089 * beat, .099 + (still ? 0 : Math.sin(t * 1.6) * .112), .032 + wave * .116 + cheer * .13 * beat);
    arm.rotation.z = still ? -2.83 : -2.83 + 2.78 * (wave + cheer) + .17 * cheer * beat;
    arm.position.y = -1.36 + cheer * (.19 + .086 * beat);
    palm.rotation.z = -.23 + wave * .51 * Math.sin(t * 12);
    palm.rotation.x = -.12 - .37 * cheer;
    fingers.forEach(finger => { finger.rotation.x = cheer > 0 ? Math.min(1, cheer * 3) * 2.36 : 0; });
    const blink = still ? 1 : Math.min(1, Math.abs((t + 1.68) % 3.53 - 1.76) * 11 + .07);
    eyes[0].scale.y = Math.min(blink, cheer > .8 ? .13 : 1);
    eyes[1].scale.y = blink;
}

// One shared WebGL context. Card portraits need one frame, only the visible hero animates.
export function createPortrait(canvas: HTMLCanvasElement, style: LeaderStyle, color: string, hero: boolean) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error();
    if (!renderer) renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    window.clearTimeout(cleanup);
    clients++;
    const model = makeLeader(style, color);
    const draw = (action: LeaderAction, seconds: number, still: boolean) => {
        if (!renderer) return;
        pose(model, action, seconds, still);
        const { width, height } = canvas;
        const half = hero ? 1.62 : 1.245;
        camera.left = -half * width / height;
        camera.right = -camera.left;
        camera.top = hero ? 1.62 : 1.575;
        camera.bottom = camera.top - 2 * half;
        camera.updateProjectionMatrix();
        if (renderer.domElement.width !== width || renderer.domElement.height !== height) renderer.setSize(width, height, false);
        scene.add(model.rig);
        try {
            renderer.render(scene, camera);
            ctx.clearRect(0, 0, width, height);
            ctx.drawImage(renderer.domElement, 0, 0);
        } finally {
            scene.remove(model.rig);
        }
    };
    return {
        draw,
        dispose() {
            disposeModel(model.rig);
            if (--clients === 0) cleanup = window.setTimeout(() => {
                renderer?.dispose();
                renderer?.forceContextLoss();
                renderer = undefined;
            }, 500);
        },
    };
}
