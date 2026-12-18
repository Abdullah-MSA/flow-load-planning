import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { DEFAULT_RULES } from "../flow/rules";
import type { TruckFill } from "../flow/space";

/** One colour per stop; stop 1 unloads first, at the door. */
export const STOP_COLORS = ["#2f80ed", "#d6336c", "#20a464", "#8e44ad"];
const DECK = "#c9a46b";
const SLEDGE = "#e07a2e";
const STACKER = "#6b4423";

/**
 * A FLOW truck and its load in 3D, drawn from the plan's own numbers.
 * Nose (cab) on the left, door on the right; drag to turn, scroll to zoom.
 */
export default function TruckView3D({ fill }: { fill: TruckFill }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const width = el.clientWidth;
    const height = Math.round(width * 0.45);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#eef0f3");
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const sun = new THREE.DirectionalLight(0xffffff, 0.9);
    sun.position.set(-4, 10, 8);
    scene.add(sun);

    const { truck } = fill;
    const L = truck.innerLengthMm / 1000;
    const W = truck.innerWidthMm / 1000;
    const H = truck.innerHeightMm / 1000;
    const g = new THREE.Group();
    g.position.set(-L / 2, 0, -W / 2);
    scene.add(g);

    const box = (x: number, y: number, z: number, a: number, h: number, c: number, color: string, opacity = 1) => {
      const geo = new THREE.BoxGeometry(a, h, c);
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, transparent: opacity < 1, opacity }));
      mesh.position.set(x + a / 2, y + h / 2, z + c / 2);
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3 })));
      g.add(mesh);
    };

    box(0, -0.06, 0, L, 0.06, W, "#9aa0a6");
    for (let x = 1; x < L; x++) {
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, 0.002, 0), new THREE.Vector3(x, 0.002, W)]), new THREE.LineBasicMaterial({ color: 0x6f757b })));
    }
    box(-0.08, 0, 0, 0.08, H, W, "#24364d");
    box(0, 0, W, L, H, 0.02, "#c8ccd2", 0.15);
    box(-1.6, -0.06, -0.05, 1.5, H * 0.9, W + 0.1, "#cfd3d8");
    box(L, 0, 0, 0.03, H * 0.25, W, "#e07a2e", 0.9);

    const rules = DEFAULT_RULES;
    const post = rules.stackerPostMm.value / 1000;
    const deck = rules.palletDeckHeightMm.value / 1000;
    for (const s of fill.stacks) {
      const color = STOP_COLORS[(s.stop - 1) % STOP_COLORS.length];
      const ins = 0.03;
      const stacker = s.support === "stacker";
      const x = s.xMm / 1000;
      const a = s.alongMm / 1000;
      const z = s.yMm / 1000 + (stacker ? post : 0);
      const c = s.acrossMm / 1000 - (stacker ? 2 * post : 0);
      let y = 0;
      const put = (heightMm: number, loose: boolean) => {
        if (!loose) {
          box(x + ins, y, z + ins, a - 2 * ins, deck, c - 2 * ins, DECK);
          y += deck;
        }
        const h = Math.max(0.05, heightMm / 1000 - (loose ? 0 : deck));
        box(x + ins + 0.02, y, z + ins + 0.02, a - 2 * ins - 0.04, h, c - 2 * ins - 0.04, color);
        y += h;
      };
      put(s.bottom.heightMm, s.bottom.kind === "Loose");
      if (s.top) {
        if (stacker) {
          y = rules.stackerClearHeightMm.value / 1000;
          const beam = rules.stackerBeamHeightMm.value / 1000;
          for (const zz of [s.yMm / 1000, (s.yMm + s.acrossMm) / 1000 - post]) {
            for (const xx of [x + ins, x + a - ins - post]) box(xx, 0, zz, post, y + beam, post, STACKER);
          }
          box(x + ins, y, s.yMm / 1000, a - 2 * ins, beam, s.acrossMm / 1000, STACKER);
          y += beam;
        } else {
          const board = rules.sledges.value[s.bottom.kind === "Long" ? "Long" : "Short"].heightMm / 1000;
          box(x + ins, y, z + ins, a - 2 * ins, board, c - 2 * ins, SLEDGE);
          y += board;
        }
        put(s.top.heightMm, false);
      }
    }

    const fw = 13.6;
    const fh = fw * (height / width);
    const camera = new THREE.OrthographicCamera(-fw / 2, fw / 2, fh / 2, -fh / 2, 0.1, 100);
    camera.position.set(1.2, 9, 12);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(-0.6, 0.6, 0);
    controls.update();

    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      controls.update();
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(frame);
      controls.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, [fill]);

  return <div className="flowtruck3d" ref={host} />;
}
