import {
    BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Group,
    Mesh, MeshStandardMaterial, SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LeaderStyle } from './leaderStyle';

// Build each moving part as a single, vertex-coloured mesh. The scene has no image textures.
type XYZ = [number, number, number];
const material = new MeshStandardMaterial({ vertexColors: true, roughness: .66, metalness: .025 });
const ice = '#eaf6ff', navy = '#192d4c', skin = '#ffb68d';
function part(parent: Group, origin: XYZ, build: (parts: {
    oval: (color: string, center: XYZ, size: XYZ, tilt?: number, cap?: boolean) => BufferGeometry;
    line: (color: string, radius: number, ...points: XYZ[]) => void;
}) => void) {
    const pivot = new Group();
    pivot.position.set(...origin);
    parent.add(pivot);
    const shapes: BufferGeometry[] = [];
    function add(geometry: BufferGeometry, tint: string) {
        const geo = geometry.toNonIndexed();
        geometry.dispose();
        const colors = new Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
        const c = new Color(tint);
        for (let i = 0; i < colors.count; i++) colors.setXYZ(i, c.r, c.g, c.b);
        geo.setAttribute('color', colors);
        shapes.push(geo);
        return geo;
    }
    build({
        oval: (tint, center, size, tilt = 0, cap = false) => {
            const dense = Math.max(...size) > .65;
            return add(new SphereGeometry(1, dense ? 48 : 18, dense ? 32 : 12, 0, 2 * Math.PI, 0, cap ? Math.PI / 2 : Math.PI)
                .scale(...size).rotateZ(tilt).translate(...center), tint);
        },
        line: (tint, r, ...points) => {
            const curve = new CatmullRomCurve3(points.map(v => new Vector3(...v)));
            add(new TubeGeometry(curve, points.length * 5, r, 8), tint);
            for (const point of [points[0], points[points.length - 1]]) {
                add(new SphereGeometry(r, 10, 8).translate(...point), tint);
            }
        },
    });
    pivot.add(new Mesh(mergeGeometries(shapes), material));
    shapes.forEach(s => s.dispose());
    return pivot;
}

export function makeLeader(style: LeaderStyle, teamColor: string) {
    const rig = new Group();
    const accent = new Color(teamColor).lerp(new Color('#d8faff'), .12);
    const trim = '#' + accent.getHexString();
    const jacket = '#' + accent.clone().lerp(new Color(navy), .83).getHexString();
    const hair = { espresso: '#312331', chestnut: '#643829', graphite: '#494752' }[style.hair];
    const spacing = { regular: .337, wide: .38, close: .297 }[style.eyes];
    const smile = { small: .15, regular: .195, wide: .24 }[style.smile];
    const sides = [-1, 1];

    part(rig, [0, 0, 0], ({ oval, line }) => {
        oval(navy, [0, -1.24, -.03], [.85, .67, .51]);
        oval(jacket, [0, -1.32, 0], [.78, .68, .54]);
        oval('#de855f', [0, -.64, 0], [.32, .32, .31]);
        line(navy, .032, [0, -.92, .46], [0, -1.3, .55], [0, -1.77, .4]);
        line(ice, .021, [0, -.99, .49], [0, -1.14, .56]);
        for (const s of sides) {
            oval(navy, [s * .78, -1.29, -.06], [.286, .55, .34], s * .35);
            oval(navy, [s * .235, -.76, .29], [.31, .14, .22], s * .46);
            line(trim, .057, [s * .085, -.88, .445], [s * .35, -.76, .425], [s * .45, -.652, .266]);
            line(trim, .112, [s * .49, -.82, .15], [s * .46, -1.13, .4], [s * .46, -1.55, .4]);
            line(ice, .035, [s * .375, -1.192, .51], [s * .45, -1.192, .53], [s * .54, -1.192, .49]);
        }
    });

    const head = part(rig, [0, .233, 0], ({ oval, line }) => {
        oval(hair, [0, .118, -.21], [.922, .922, .76]);
        const face = oval(skin, [0, 0, 0], [.865, .88, .805]);
        const { position, color } = face.attributes;
        const blush = new Color('#f17f73');
        const shadow = new Color('#d47c62');
        for (let i = 0; i < position.count; i++) {
            const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
            const cheek = Math.exp(-(((Math.abs(x) - .52) / .164) ** 2 + ((y + .31) / .118) ** 2));
            const shade = Math.max(0, Math.min(.56, (y - .05) * 1.34));
            const c = new Color(skin).lerp(blush, cheek * .71).lerp(shadow, shade);
            color.setXYZ(i, c.r, c.g, c.b);
            // Round out the jaw and chin below the cheekbones.
            const fullness = Math.max(0, -y) * (style.jaw === 'square' ? .255 : .12);
            position.setXYZ(i, x * (1 + fullness), y, z * (1 + fullness * .52));
        }
        for (const s of sides) {
            oval(skin, [s * .863, -.164, 0], [.176, .229, .148]);
            oval('#e9866a', [s * .913, -.16, .104], [.083, .127, .047]);
            oval(hair, [s * .775, .21, .252], [.108, .365, .186], s * -.12);
            const arch = style.brow === 'arched' ? .077 : style.brow === 'soft' ? .045 : .017;
            line(hair, .039, [s * (spacing - .128), .13, .787], [s * spacing, .13 + arch, .747],
                [s * (spacing + .158), .114, .655]);
        }
        oval('#ff9e79', [0, -.268, .795], [.113, .09, .108]);
        line('#6a3037', .023, [-smile, -.446, .707], [0, -.513, .686], [smile, -.446, .707]);
        if (style.fringe === 'swept') {
            oval(hair, [-.34, .431, .676], [.404, .125, .1], .31);
            oval(hair, [.422, .46, .57], [.318, .137, .118], -.43);
        } else {
            for (const s of sides) oval(hair, [s * .585, .38, .446], [.228, .129, .132], s * -.73);
        }
        if (style.glasses) {
            for (const s of sides) {
                const rim: XYZ[] = Array.from({ length: 13 }, (_, i) => {
                    const t = i * Math.PI / 6;
                    return [s * (spacing + Math.cos(t) * .253), -.101 + Math.sin(t) * .205, .841 - Math.cos(t) * .059];
                });
                line('#25334b', .021, ...rim);
                line('#25334b', .026, [s * (spacing + .24), -.042, .78], [s * .77, -.033, .51], [s * .866, -.011, .13]);
            }
            line('#25334b', .022, [-spacing + .25, -.087, .894], [0, -.048, .912], [spacing - .25, -.087, .894]);
        }

        // Moulded safety helmet with rolled rim, raised ribs, team band and a 3D CY mark.
        oval(ice, [0, .462, 0], [.989, .784, .981], 0, true);
        oval('#afc7d8', [0, .45, .058], [1.04, .077, 1.064]);
        oval(ice, [0, .485, .08], [1.061, .078, 1.097]);
        oval(trim, [0, .604, 0], [1.004, .077, 1.022]);
        for (const s of sides) {
            line(ice, .054, [s * .365, 1.024, .606], [s * .31, 1.211, .049], [s * .325, 1.038, -.55]);
            oval('#9aafc6', [s * .967, .676, .055], [.044, .05, .15]);
        }
        oval(ice, [0, .813, .902], [.347, .225, .087]);
        line(navy, .031, [-.022, .892, .986], [-.177, .892, .976], [-.209, .811, .98], [-.157, .736, .981], [-.033, .74, .991]);
        line(navy, .031, [.035, .916, .983], [.119, .822, .99], [.202, .916, .976]);
        line(navy, .031, [.119, .822, .99], [.119, .719, .979]);
    });
    head.scale.x = { round: 1.04, oval: 1, slim: .924 }[style.shape];
    const eyes = sides.map(s => part(head, [s * spacing, -.102, .738], ({ oval }) => {
        oval('#2c1c27', [0, 0, 0], [.081, .126, .058]);
        oval('#fffbf6', [-.017, .046, .055], [.024, .026, .009]);
    }));
    const arm = part(rig, [.877, -1.373, .24], ({ oval, line }) => {
        line(navy, .211, [0, 0, 0], [.21, .17, .111], [.283, .515, .17]);
        oval(trim, [.28, .505, .17], [.218, .101, .215], -.1);
    });
    const palm = part(arm, [.302, .56, .17], ({ oval }) => {
        oval(ice, [0, .19, 0], [.209, .244, .127]);
        oval(ice, [-.177, .202, .041], [.089, .171, .085], .565);
    });
    const fingers = [-1.5, -.5, .5, 1.5].map(i => part(palm, [i * .097, .321, .002], ({ oval }) => {
        const length = [.12, .153, .146, .103][i + 1.5];
        oval(ice, [0, length * .63, 0], [.057, length, .071], -.135 * i);
    }));
    return { rig, head, arm, palm, fingers, eyes };
}

export function disposeModel(rig: Group) {
    rig.traverse(node => { if (node instanceof Mesh) node.geometry.dispose(); });
}
