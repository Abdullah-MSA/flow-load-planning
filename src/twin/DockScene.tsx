import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import type { PlacedPallet, Truck } from "../data/types";
import {
  FLOW_CORAL,
  dockSignage,
  skyTexture,
  trailerLivery,
  wordmarkPanel,
} from "./branding";
import { buildTrailerDimensions, makeLabel } from "./dimensions";
import {
  buildForklift,
  carriedPalletPosition,
  loadCycle,
  poseAt,
  FORK_LOW,
} from "./forklift";
import { createPalletFactory, type PalletDims } from "./palletModel";
import {
  DOCK_HEIGHT,
  FORKLIFT_HOME,
  stagingPositions,
  innerHeightM,
  innerLengthM,
  innerWidthM,
  trailerOriginX,
} from "./scene";
import { trafficCone, yardLamp } from "./props";
import { buildFloorGrid, buildTractor, buildTrailer } from "./trailerModel";
import { buildWarehouse } from "./warehouse";

export type CameraPreset = "iso" | "side" | "top" | "dock";

interface Props {
  truck: Truck;
  placed: PlacedPallet[];
  /** How many pallets are already standing in the trailer */
  step: number;
  playing: boolean;
  /** Seconds one pallet takes to travel from the staging lane to its position */
  cycleSeconds?: number;
  selectedPalletId?: string | null;
  highlightOrderId?: string | null;
  showDimensions?: boolean;
  /** 0 = whole trailer, 1 = body peeled back to the headboard */
  cutaway?: number;
  preset?: CameraPreset;
  onSelect?: (palletId: string) => void;
  /** Fired when a pallet finishes its run and is standing in its position */
  onStepComplete?: () => void;
}

const palletDimsOf = (item: PlacedPallet): PalletDims => ({
  alongM: item.position.depthMm / 1000,
  acrossM: item.position.acrossMm / 1000,
  heightM: item.pallet.heightMm / 1000,
});

/**
 * The Digital Twin: a working loading dock.
 *
 * The warehouse is on the right, the trailer backed into the dock on the left,
 * and a forklift carries one pallet at a time out of the staging lanes and into
 * the trailer, in the sequence the plan settled on.
 *
 * React owns which step the load is on; the scene owns the motion between
 * steps. That split keeps the animation on the render loop instead of pushing a
 * state update through React sixty times a second.
 */
export default function DockScene({
  truck,
  placed,
  step,
  playing,
  cycleSeconds = 1.9,
  selectedPalletId,
  highlightOrderId,
  showDimensions = true,
  cutaway = 0,
  preset = "iso",
  onSelect,
  onStepComplete,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const palletsRef = useRef(new Map<string, THREE.Group>());
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const dimsRef = useRef<THREE.Group | null>(null);
  const clipRef = useRef<THREE.Plane | null>(null);
  const labelRef = useRef<THREE.Sprite | null>(null);
  const cycleRef = useRef(0);

  const lengthM = innerLengthM(truck);
  const widthM = innerWidthM(truck);
  const heightM = innerHeightM(truck);
  const originX = trailerOriginX(truck);

  const focus = useMemo(
    () => new THREE.Vector3(originX + lengthM / 2, DOCK_HEIGHT + 1.1, 0),
    [originX, lengthM],
  );

  /**
   * Each view gets its own target as well as its own position.
   *
   * The isometric view has to hold the whole operation — staging lanes, dock,
   * trailer and the road beyond it — so it sits high and well to the warehouse
   * side and looks at a point between the two. Aim it at the trailer instead
   * and the building ends up behind the camera, which is how you get a truck
   * parked at a blank wall. It clears the dock face because the near side of
   * that wall is built as a pier rather than a full-width slab; see
   * `warehouse.ts`. The other three are about the load, so they frame the
   * trailer.
   */
  const presets = useMemo<
    Record<CameraPreset, { position: THREE.Vector3; target: THREE.Vector3 }>
  >(
    () => ({
      iso: {
        position: new THREE.Vector3(10, 20, 34),
        target: new THREE.Vector3(focus.x + 2.2, 1.4, 0),
      },
      side: {
        position: new THREE.Vector3(focus.x + 1.5, DOCK_HEIGHT + 3.2, 24),
        target: new THREE.Vector3(focus.x + 1.5, DOCK_HEIGHT + 1.0, 0),
      },
      top: {
        position: new THREE.Vector3(focus.x + 2, 27, 0.01),
        target: new THREE.Vector3(focus.x + 2, DOCK_HEIGHT, 0),
      },
      // stood on the warehouse floor a few metres back from the opening,
      // looking straight down the trailer the way a loader does
      dock: {
        position: new THREE.Vector3(6.4, DOCK_HEIGHT + 2.1, 0.01),
        target: new THREE.Vector3(focus.x + 2, DOCK_HEIGHT + 1, 0),
      },
    }),
    [focus],
  );

  const state = useRef({
    step,
    playing,
    cycleSeconds,
    selectedPalletId,
    highlightOrderId,
    onSelect,
    onStepComplete,
  });
  state.current = {
    step,
    playing,
    cycleSeconds,
    selectedPalletId,
    highlightOrderId,
    onSelect,
    onStepComplete,
  };

  // ------------------------------------------------------------------ scene
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    // A graded sky rather than a flat fill: the yard reads as outdoors, and
    // the roofline has something to stand against instead of dissolving.
    scene.background = skyTexture();
    scene.fog = new THREE.Fog(0xe4ebf3, 46, 118);

    const camera = new THREE.PerspectiveCamera(
      38,
      mount.clientWidth / mount.clientHeight,
      0.1,
      400,
    );
    camera.position.copy(presets.iso.position);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 6;
    controls.maxDistance = 70;
    controls.maxPolarAngle = Math.PI / 2.03;
    controls.target.copy(presets.iso.target);
    controlsRef.current = controls;

    // --------------------------------------------------------------- light
    // sky above, warm bounce off the concrete below
    scene.add(new THREE.HemisphereLight(0xdcebff, 0xb0a89c, 0.72));

    const key = new THREE.DirectionalLight(0xffffff, 1.3);
    key.position.set(-6, 26, 28);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 90;
    const span = 26;
    key.shadow.camera.left = -span;
    key.shadow.camera.right = span;
    key.shadow.camera.top = span;
    key.shadow.camera.bottom = -span;
    key.shadow.bias = -0.0012;
    key.target.position.copy(focus);
    scene.add(key);
    scene.add(key.target);

    const fill = new THREE.DirectionalLight(0xffffff, 0.4);
    fill.position.set(30, 14, -18);
    scene.add(fill);

    // a soft lift from inside the building, so the staging lanes under the
    // roof beams do not sit in a hole next to the daylit yard
    const interior = new THREE.PointLight(0xfff6e0, 0.55, 34, 1.6);
    interior.position.set(9, DOCK_HEIGHT + 5.4, 0);
    scene.add(interior);

    // ------------------------------------------------------------ building
    const warehouse = buildWarehouse(widthM / 2 + 0.35);
    scene.add(warehouse.group);

    // the operator's name over the bay, and the bay number beside it
    scene.add(dockSignage(DOCK_HEIGHT + 3.2, widthM / 2 + 0.35));

    // yard lighting, set back so the columns never cross the trailer
    for (const z of [-13.5, 13.5]) {
      const lamp = yardLamp();
      lamp.position.set(-13, 0, z);
      scene.add(lamp);
    }

    // cones closing the empty half of the apron
    for (const [cx, cz] of [
      [-4.4, 4.6],
      [-7.2, 5.4],
      [-10, 6.2],
    ] as Array<[number, number]>) {
      const cone = trafficCone();
      cone.position.set(cx, 0, cz);
      scene.add(cone);
    }

    // ------------------------------------------------------------- vehicle
    const trailer = buildTrailer(lengthM, widthM, heightM);
    trailer.group.position.set(originX, DOCK_HEIGHT, 0);
    scene.add(trailer.group);

    // Livery. The near curtain's goes into `body`, which is the group the
    // cutaway clips, so the paint peels back with the curtain it is painted on
    // rather than hanging in the air over an open trailer.
    trailer.body.add(trailerLivery(lengthM, heightM, widthM / 2, 1));
    trailer.group.add(trailerLivery(lengthM, heightM, widthM / 2, -1));

    const tractor = buildTractor(widthM);
    tractor.position.set(originX, DOCK_HEIGHT, 0);

    // The curtain livery peels off with the cutaway, which is exactly when the
    // twin is most useful — so the name goes on the cab door as well, where
    // nothing ever clips it away.
    for (const side of [1, -1] as const) {
      const door = wordmarkPanel("FLOW", 1.5, 0.46, { color: FLOW_CORAL, letterSpacing: 0.1 });
      door.position.set(-2.5, 0.95, side * (widthM * 0.49 + 0.02));
      door.rotation.y = side === 1 ? 0 : Math.PI;
      tractor.add(door);
    }
    scene.add(tractor);

    const grid = buildFloorGrid(lengthM, widthM);
    grid.position.set(originX, DOCK_HEIGHT, 0);
    scene.add(grid);

    const dims = buildTrailerDimensions(lengthM, widthM, heightM);
    dims.position.set(originX + lengthM / 2, DOCK_HEIGHT, 0);
    dims.visible = showDimensions;
    dimsRef.current = dims;
    scene.add(dims);

    // the cutaway peels the trailer body only — the load stays visible
    const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), originX + lengthM + 1);
    clipRef.current = clipPlane;
    trailer.body.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const material = object.material as THREE.Material | THREE.Material[];
      const apply = (m: THREE.Material) => {
        m.clippingPlanes = [clipPlane];
        m.clipShadows = true;
      };
      if (Array.isArray(material)) material.forEach(apply);
      else apply(material);
    });

    // ------------------------------------------------------------- pallets
    const factory = createPalletFactory();
    const staging = stagingPositions(placed.length, warehouse.laneZ);
    const palletMap = palletsRef.current;
    palletMap.clear();

    placed.forEach((item, index) => {
      const dims = palletDimsOf(item);
      const { group, outline } = factory.build(dims, item.order.color, {
        palletId: item.pallet.id,
        orderId: item.order.id,
        positionCode: item.position.code,
        typeLetter: item.pallet.type,
      });

      group.userData = {
        palletId: item.pallet.id,
        orderId: item.order.id,
        outline,
        staging: staging[index],
        target: {
          x: originX + item.position.xCenterMm / 1000,
          y: (item.position.zMm ?? 0) / 1000,
          z: item.position.yCenterMm / 1000,
        },
        index,
      };

      group.position.set(staging[index].x, DOCK_HEIGHT, staging[index].z);
      scene.add(group);
      palletMap.set(item.pallet.id, group);
    });

    // A pallet carried above another stands on a sledge or a wooden stacker.
    // The support goes in with the pallet it carries.
    const supports = new Map<number, THREE.Group>();
    const sledgeMat = new THREE.MeshStandardMaterial({ color: 0xe07a2e, roughness: 0.8 });
    const stackerMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.85 });
    placed.forEach((item, index) => {
      const { position } = item;
      if (position.level !== 2 || !position.support) return;
      const zM = (position.zMm ?? 0) / 1000;
      const along = position.depthMm / 1000;
      const cx = originX + position.xCenterMm / 1000;
      const cz = position.yCenterMm / 1000;
      const support = new THREE.Group();
      const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        support.add(mesh);
      };
      if (position.support === "sledge") {
        const board = 0.15;
        add(along - 0.04, board, position.acrossMm / 1000 - 0.04, cx, DOCK_HEIGHT + zM - board / 2, cz, sledgeMat);
      } else {
        const width = (position.stackWidthMm ?? position.acrossMm) / 1000;
        const post = 0.08;
        const beam = 0.15;
        for (const dz of [-(width - post) / 2, (width - post) / 2]) {
          for (const dx of [-(along - post) / 2, (along - post) / 2]) {
            add(post, zM, post, cx + dx, DOCK_HEIGHT + zM / 2, cz + dz, stackerMat);
          }
          add(along, beam, post, cx, DOCK_HEIGHT + zM - beam / 2, cz + dz, stackerMat);
        }
        for (const dx of [-(along - post) / 2, 0, (along - post) / 2]) {
          add(post, beam * 0.6, width, cx + dx, DOCK_HEIGHT + zM - beam * 0.3, cz, stackerMat);
        }
      }
      support.visible = false;
      scene.add(support);
      supports.set(index, support);
    });

    // ------------------------------------------------------------ forklift
    const forklift = buildForklift();
    forklift.group.position.set(FORKLIFT_HOME.x, DOCK_HEIGHT, FORKLIFT_HOME.z);
    forklift.group.rotation.y = Math.PI;
    scene.add(forklift.group);

    // floating label for the selected pallet
    const label = makeLabel("", "#174A7E", 1.15);
    label.visible = false;
    labelRef.current = label;
    scene.add(label);

    // --------------------------------------------------------- interaction
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const handleClick = (event: MouseEvent) => {
      const select = state.current.onSelect;
      if (!select) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      for (const hit of raycaster.intersectObjects(scene.children, true)) {
        let node: THREE.Object3D | null = hit.object;
        while (node && !node.userData.palletId) node = node.parent;
        if (node?.userData.palletId) {
          select(node.userData.palletId as string);
          return;
        }
      }
    };
    renderer.domElement.addEventListener("click", handleClick);

    const handleResize = () => {
      if (!mount.clientWidth || !mount.clientHeight) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    const observer = new ResizeObserver(handleResize);
    observer.observe(mount);

    // ---------------------------------------------------------------- loop
    let frame = 0;
    let last = performance.now();

    const animate = () => {
      frame = requestAnimationFrame(animate);
      const now = performance.now();
      const delta = Math.min(0.05, (now - last) / 1000);
      last = now;

      const current = state.current;
      const moving = current.playing && current.step < placed.length;

      if (moving) {
        cycleRef.current += delta / current.cycleSeconds;
        if (cycleRef.current >= 1) {
          cycleRef.current = 0;
          current.onStepComplete?.();
        }
      } else if (!current.playing) {
        cycleRef.current = 0;
      }

      // ------------------------------------------------------ the forklift
      const inTransit = placed[current.step];
      if (moving && inTransit) {
        const group = palletMap.get(inTransit.pallet.id)!;
        const frames = loadCycle(
          group.userData.staging.x,
          group.userData.staging.z,
          group.userData.target.x,
          group.userData.target.z,
          FORKLIFT_HOME.x,
          FORKLIFT_HOME.z,
        );
        const pose = poseAt(frames, cycleRef.current);

        forklift.group.position.set(pose.x, DOCK_HEIGHT, pose.z);
        forklift.group.rotation.y = pose.yaw;
        forklift.carriage.position.y = pose.fork;

        if (pose.carrying) {
          const carried = carriedPalletPosition(pose);
          // raise a stacked pallet to its level as the forklift nears its place
          const target = group.userData.target;
          const away = Math.hypot(carried.x - target.x, carried.z - target.z);
          const raise = target.y * Math.min(1, Math.max(0, 1 - (away - 0.5) / 3));
          group.position.set(carried.x, DOCK_HEIGHT + carried.lift + raise, carried.z);
        }
      } else {
        forklift.group.position.set(FORKLIFT_HOME.x, DOCK_HEIGHT, FORKLIFT_HOME.z);
        forklift.group.rotation.y = Math.PI;
        forklift.carriage.position.y = FORK_LOW;
      }

      // -------------------------------------------------------- the pallets
      for (let i = 0; i < placed.length; i += 1) {
        const item = placed[i];
        const group = palletMap.get(item.pallet.id);
        if (!group) continue;

        const loaded = i < current.step;
        const travelling = moving && i === current.step;

        const support = supports.get(i);
        if (support) support.visible = loaded || travelling;

        if (loaded) {
          group.position.set(
            group.userData.target.x,
            DOCK_HEIGHT + group.userData.target.y,
            group.userData.target.z,
          );
        } else if (!travelling) {
          group.position.set(group.userData.staging.x, DOCK_HEIGHT, group.userData.staging.z);
        }

        const isSelected = item.pallet.id === current.selectedPalletId;
        const inOrder = item.order.id === current.highlightOrderId;

        const outline = group.userData.outline as THREE.LineSegments;
        outline.visible = isSelected || inOrder;
      }

      // keep the label above the selected pallet
      if (label.visible && current.selectedPalletId) {
        const group = palletMap.get(current.selectedPalletId);
        const item = placed.find((p) => p.pallet.id === current.selectedPalletId);
        if (group && item) {
          label.position.set(
            group.position.x,
            group.position.y + item.pallet.heightMm / 1000 + 0.5,
            group.position.z,
          );
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener("click", handleClick);
      controls.dispose();
      factory.dispose();
      scene.traverse((object) => {
        const any = object as THREE.Mesh;
        if (any.geometry) any.geometry.dispose();
        const material = any.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else material?.dispose();
      });
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      palletMap.clear();
      cameraRef.current = null;
      controlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, truck.id, lengthM, widthM, heightM, originX]);

  // ------------------------------------------------- camera presets
  useEffect(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const { position, target } = presets[preset];
    const startPosition = camera.position.clone();
    const startTarget = controls.target.clone();
    const startedAt = performance.now();
    let raf = 0;

    const fly = () => {
      const t = Math.min(1, (performance.now() - startedAt) / 700);
      const eased = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(startPosition, position, eased);
      controls.target.lerpVectors(startTarget, target, eased);
      controls.update();
      if (t < 1) raf = requestAnimationFrame(fly);
    };
    fly();
    return () => cancelAnimationFrame(raf);
  }, [preset, presets]);

  // ------------------------------------------- selected pallet label
  useEffect(() => {
    const label = labelRef.current;
    if (!label) return;

    const item = placed.find((p) => p.pallet.id === selectedPalletId);
    if (!item) {
      label.visible = false;
      return;
    }

    const { pallet, position } = item;
    const footprint = `${pallet.footprintMm.lengthMm} × ${pallet.footprintMm.widthMm} × ${pallet.heightMm} mm`;
    const replacement = makeLabel(
      `${pallet.id} · ${position.code} · ${footprint} · ${pallet.weightKg} kg`,
      "#174A7E",
      1.15,
    );
    label.material.map?.dispose();
    label.material = replacement.material;
    label.scale.copy(replacement.scale);
    label.visible = true;
  }, [selectedPalletId, placed]);

  useEffect(() => {
    if (dimsRef.current) dimsRef.current.visible = showDimensions;
  }, [showDimensions]);

  // cutaway: slide the clipping plane from the doors back towards the headboard
  useEffect(() => {
    const plane = clipRef.current;
    if (!plane) return;
    plane.constant = originX + lengthM + 1 - cutaway * (lengthM + 1);
  }, [cutaway, lengthM, originX]);

  return <div className="threeview" ref={mountRef} />;
}
