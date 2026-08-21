import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import type { PlacedPallet, Truck } from "../data/types";
import { buildTrailerDimensions, makeDimension, makeLabel } from "./dimensions";
import {
  DECK_HEIGHT,
  KRAFT_COLOR,
  PALLET_LENGTH,
  PALLET_WIDTH,
  WOOD_COLOR,
  buildCargo,
  buildLabel,
  buildPalletDeck,
  buildTapeBand,
  buildWrap,
} from "./palletModel";
import { INNER_HEIGHT, buildFloorGrid, buildTrailer } from "./trailerModel";

export type CameraPreset = "iso" | "side" | "rear" | "top";

interface Props {
  truck: Truck;
  placed: PlacedPallet[];
  visibleUpTo?: number;
  selectedPalletId?: string | null;
  highlightOrderId?: string | null;
  showDimensions?: boolean;
  /** 0 = packed, 1 = rows pulled apart */
  explode?: number;
  /** 0 = whole trailer, 1 = cut back to the nose */
  cutaway?: number;
  /** Click two pallets to measure the distance between them */
  measureMode?: boolean;
  onMeasure?: (metres: number | null) => void;
  /** Camera angle requested from outside; changing it flies the camera */
  preset?: CameraPreset;
  onSelect?: (palletId: string) => void;
}

const PRESETS: Record<CameraPreset, (l: number, w: number) => THREE.Vector3> = {
  iso: (l, w) => new THREE.Vector3(l * 0.62, l * 0.3, w * 4.4),
  side: (l) => new THREE.Vector3(0.01, l * 0.1, l * 0.85),
  rear: (l, w) => new THREE.Vector3(l * 0.78, w * 1.4, 0.01),
  top: (l) => new THREE.Vector3(0.01, l * 0.78, 0.01),
};

/**
 * Cutaway 3D twin of the trailer: real wooden pallets with wrapped cargo,
 * the trailer chassis and running gear, soft shadows and dimension callouts.
 */
export default function ThreeView({
  truck,
  placed,
  visibleUpTo = Number.MAX_SAFE_INTEGER,
  selectedPalletId,
  highlightOrderId,
  showDimensions = true,
  explode = 0,
  cutaway = 0,
  measureMode = false,
  preset = "iso",
  onSelect,
  onMeasure,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const palletsRef = useRef(new Map<string, THREE.Group>());
  const labelRef = useRef<THREE.Sprite | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const dimsRef = useRef<THREE.Group | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const clipRef = useRef<THREE.Plane | null>(null);
  const measureRef = useRef<THREE.Group | null>(null);
  const measurePickRef = useRef<string[]>([]);

  const state = useRef({
    visibleUpTo,
    selectedPalletId,
    highlightOrderId,
    explode,
    measureMode,
    onSelect,
    onMeasure,
  });
  state.current = {
    visibleUpTo,
    selectedPalletId,
    highlightOrderId,
    explode,
    measureMode,
    onSelect,
    onMeasure,
  };

  const columns = Math.ceil(truck.palletCapacity / 2);
  const bodyLength = columns * PALLET_LENGTH;
  const bodyWidth = 2 * PALLET_WIDTH;

  // ------------------------------------------------------------ scene
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color("#eef1f5");
    scene.fog = new THREE.Fog(0xeef1f5, bodyLength * 1.4, bodyLength * 3);

    const camera = new THREE.PerspectiveCamera(
      40,
      mount.clientWidth / mount.clientHeight,
      0.1,
      400,
    );
    camera.position.copy(PRESETS.iso(bodyLength, bodyWidth));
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
    controls.minDistance = 5;
    controls.maxDistance = bodyLength * 2.2;
    controls.maxPolarAngle = Math.PI / 2.02;
    controls.target.set(0, 1, 0);
    controlsRef.current = controls;

    // ------------------------------------------------------- lighting
    scene.add(new THREE.HemisphereLight(0xffffff, 0xbcc6d2, 0.72));

    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(bodyLength * 0.35, bodyLength * 0.5, bodyWidth * 3);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = bodyLength * 2.5;
    const span = bodyLength * 0.62;
    key.shadow.camera.left = -span;
    key.shadow.camera.right = span;
    key.shadow.camera.top = span;
    key.shadow.camera.bottom = -span;
    key.shadow.bias = -0.0012;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xffffff, 0.45);
    rim.position.set(-bodyLength * 0.4, bodyLength * 0.25, -bodyWidth * 2.5);
    scene.add(rim);

    // ground plane, catches the shadow of the whole rig
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(bodyLength * 3, bodyLength * 3),
      new THREE.ShadowMaterial({ opacity: 0.16 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.05;
    ground.receiveShadow = true;
    scene.add(ground);

    // ------------------------------------------------------- trailer
    const trailer = buildTrailer(bodyLength, bodyWidth);
    scene.add(trailer.group);
    scene.add(buildFloorGrid(bodyLength, bodyWidth));

    const dims = buildTrailerDimensions(bodyLength, bodyWidth, INNER_HEIGHT);
    dims.visible = showDimensions;
    dimsRef.current = dims;
    scene.add(dims);

    // ------------------------------------------------------- pallets
    const deckGeometry = buildPalletDeck();
    const woodMaterial = new THREE.MeshStandardMaterial({
      color: WOOD_COLOR,
      roughness: 0.95,
      metalness: 0,
    });

    // geometry is cached per stack height, so only a handful of shapes exist
    const cargoCache = new Map<number, THREE.BufferGeometry>();
    const wrapCache = new Map<number, THREE.BufferGeometry>();
    const tapeCache = new Map<number, THREE.BufferGeometry>();
    const tapeMaterials = new Map<string, THREE.MeshStandardMaterial>();

    const kraftMaterial = new THREE.MeshStandardMaterial({
      color: KRAFT_COLOR,
      roughness: 0.95,
      metalness: 0,
    });
    const wrapMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xf2f6fa,
      transparent: true,
      opacity: 0.13,
      roughness: 0.28,
      transmission: 0.75,
      thickness: 0.15,
    });

    // outlines replace colour as the "this one is selected" signal
    const outlineCache = new Map<number, THREE.BufferGeometry>();
    const selectedOutline = new THREE.LineBasicMaterial({ color: 0x111827 });
    const orderOutline = new THREE.LineBasicMaterial({ color: 0xf43f46 });

    const palletMap = palletsRef.current;
    palletMap.clear();

    for (const item of placed) {
      const heightCm = item.pallet.dimensions.height;
      if (!cargoCache.has(heightCm)) cargoCache.set(heightCm, buildCargo(heightCm));
      if (!wrapCache.has(heightCm)) wrapCache.set(heightCm, buildWrap(heightCm));
      if (!tapeCache.has(heightCm)) tapeCache.set(heightCm, buildTapeBand(heightCm));
      if (!tapeMaterials.has(item.order.color)) {
        tapeMaterials.set(
          item.order.color,
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(item.order.color),
            roughness: 0.6,
            metalness: 0.05,
          }),
        );
      }

      const group = new THREE.Group();

      const deck = new THREE.Mesh(deckGeometry, woodMaterial);
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      const cargo = new THREE.Mesh(cargoCache.get(heightCm)!, kraftMaterial);
      cargo.castShadow = true;
      cargo.receiveShadow = true;
      group.add(cargo);

      const wrap = new THREE.Mesh(wrapCache.get(heightCm)!, wrapMaterial);
      group.add(wrap);

      // the coloured tape ring is what tells one consignment from another
      const tape = new THREE.Mesh(
        tapeCache.get(heightCm)!,
        tapeMaterials.get(item.order.color)!,
      );
      tape.castShadow = true;
      group.add(tape);

      group.add(
        buildLabel(
          item.order.id,
          item.pallet.id,
          item.position.code,
          item.order.color,
          heightCm,
        ),
      );

      if (!outlineCache.has(heightCm)) {
        const shape = new THREE.BoxGeometry(
          PALLET_LENGTH * 1.02,
          heightCm / 100,
          PALLET_WIDTH * 1.02,
        );
        shape.translate(0, heightCm / 200, 0);
        outlineCache.set(heightCm, new THREE.EdgesGeometry(shape));
        shape.dispose();
      }
      const outline = new THREE.LineSegments(outlineCache.get(heightCm)!, selectedOutline);
      outline.visible = false;
      group.add(outline);

      group.position.set(
        -bodyLength / 2 + (item.position.index - 0.5) * PALLET_LENGTH,
        0,
        (item.position.row === "A" ? -1 : 1) * (PALLET_WIDTH / 2),
      );
      group.userData = {
        palletId: item.pallet.id,
        orderId: item.order.id,
        baseZ: group.position.z,
        row: item.position.row,
        outline,
      };
      scene.add(group);
      palletMap.set(item.pallet.id, group);
    }

    // cutaway plane, applied only to the trailer and its load
    const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), bodyLength);
    clipRef.current = clipPlane;
    scene.traverse((object) => {
      if (object === ground || !(object instanceof THREE.Mesh)) return;
      const material = object.material as THREE.Material | THREE.Material[];
      const apply = (m: THREE.Material) => {
        m.clippingPlanes = [clipPlane];
        m.clipShadows = true;
      };
      if (Array.isArray(material)) material.forEach(apply);
      else apply(material);
    });

    const measureGroup = new THREE.Group();
    measureRef.current = measureGroup;
    scene.add(measureGroup);

    // floating label for the selected pallet
    const label = makeLabel("", "#174A7E", 1.1);
    label.visible = false;
    labelRef.current = label;
    scene.add(label);

    // --------------------------------------------------- measurement
    const drawMeasurement = () => {
      measureGroup.clear();
      const picks = measurePickRef.current;
      if (picks.length < 2) {
        state.current.onMeasure?.(null);
        return;
      }

      const a = palletMap.get(picks[0]);
      const b = palletMap.get(picks[1]);
      if (!a || !b) return;

      const from = new THREE.Vector3(a.position.x, DECK_HEIGHT + 0.35, a.position.z);
      const to = new THREE.Vector3(b.position.x, DECK_HEIGHT + 0.35, b.position.z);
      const metres = from.distanceTo(to);

      measureGroup.add(
        makeDimension(from, to, `${metres.toFixed(2)} m`, new THREE.Vector3(0, 1, 0)),
      );
      state.current.onMeasure?.(metres);
    };

    // --------------------------------------------------- interaction
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const handleClick = (event: MouseEvent) => {
      const select = state.current.onSelect;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      for (const hit of raycaster.intersectObjects(scene.children, true)) {
        let node: THREE.Object3D | null = hit.object;
        while (node && !node.userData.palletId) node = node.parent;
        if (node?.userData.palletId) {
          const id = node.userData.palletId as string;
          if (state.current.measureMode) {
            const picks = measurePickRef.current;
            measurePickRef.current = picks.length >= 2 ? [id] : [...picks, id];
            drawMeasurement();
          } else {
            select?.(id);
          }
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

    // ---------------------------------------------------------- loop
    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const current = state.current;

      for (const item of placed) {
        const group = palletMap.get(item.pallet.id);
        if (!group) continue;

        const shouldShow = item.loadingSequence <= current.visibleUpTo;
        const simulating = current.visibleUpTo !== Number.MAX_SAFE_INTEGER;

        if (shouldShow && !group.userData.entered) {
          group.userData.entered = true;
          // during the simulation a pallet comes in through the rear doors
          if (simulating) group.position.x = bodyLength / 2 + 3.5;
        }
        if (!shouldShow) group.userData.entered = false;
        group.visible = shouldShow;

        const isSelected = item.pallet.id === current.selectedPalletId;
        const inOrder = item.order.id === current.highlightOrderId;

        const outline = group.userData.outline as THREE.LineSegments | undefined;
        if (outline) {
          outline.visible = isSelected || inOrder;
          outline.material = isSelected ? selectedOutline : orderOutline;
        }

        // lift the selected pallet, and the whole order when one is highlighted
        const targetY = isSelected ? 0.34 : inOrder ? 0.16 : 0;
        group.position.y += (targetY - group.position.y) * 0.16;

        // slide in from the door towards the assigned slot
        const targetX =
          -bodyLength / 2 + (item.position.index - 0.5) * PALLET_LENGTH;
        group.position.x += (targetX - group.position.x) * 0.22;

        // exploded view pushes the two rows apart
        const spread = current.explode * PALLET_WIDTH * 1.1;
        const targetZ =
          (group.userData.baseZ as number) +
          (group.userData.row === "A" ? -spread : spread);
        group.position.z += (targetZ - group.position.z) * 0.16;
      }

      // keep the label above the selected pallet
      const selectedGroup = current.selectedPalletId
        ? palletMap.get(current.selectedPalletId)
        : undefined;
      if (label.visible && selectedGroup) {
        const item = placed.find((p) => p.pallet.id === current.selectedPalletId);
        const top = item ? item.pallet.dimensions.height / 100 : 1.5;
        label.position.set(
          selectedGroup.position.x,
          selectedGroup.position.y + top + 0.45,
          selectedGroup.position.z,
        );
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
      renderer.dispose();
      scene.traverse((object) => {
        const any = object as THREE.Mesh;
        if (any.geometry) any.geometry.dispose();
        const material = (any as THREE.Mesh).material as
          | THREE.Material
          | THREE.Material[]
          | undefined;
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else material?.dispose();
      });
      mount.removeChild(renderer.domElement);
      palletMap.clear();
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, [placed, truck.id, bodyLength, bodyWidth, showDimensions]);

  // ------------------------------------------------- camera presets
  useEffect(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const target = PRESETS[preset](bodyLength, bodyWidth);
    const start = camera.position.clone();
    const startedAt = performance.now();
    let raf = 0;

    const fly = () => {
      const t = Math.min(1, (performance.now() - startedAt) / 700);
      const eased = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(start, target, eased);
      controls.update();
      if (t < 1) raf = requestAnimationFrame(fly);
    };
    fly();
    return () => cancelAnimationFrame(raf);
  }, [preset, bodyLength, bodyWidth]);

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
    const text = `${pallet.id} · ${position.code} · ${pallet.dimensions.length}×${pallet.dimensions.width}×${pallet.dimensions.height} cm · ${pallet.weightKg} kg`;
    const replacement = makeLabel(text, "#174A7E", 1.1);
    label.material.map?.dispose();
    label.material = replacement.material;
    label.scale.copy(replacement.scale);
    label.visible = true;
  }, [selectedPalletId, placed]);

  // dimension toggle without rebuilding the scene
  useEffect(() => {
    if (dimsRef.current) dimsRef.current.visible = showDimensions;
  }, [showDimensions]);

  // cutaway: slide the clipping plane from the door back towards the nose
  useEffect(() => {
    const plane = clipRef.current;
    if (!plane) return;
    const half = bodyLength / 2;
    plane.constant = half + 1 - cutaway * (bodyLength + 1);
  }, [cutaway, bodyLength]);

  // clear the measurement when the tool is switched off
  useEffect(() => {
    if (measureMode) return;
    measurePickRef.current = [];
    measureRef.current?.clear();
    onMeasure?.(null);
  }, [measureMode, onMeasure]);

  return <div className="threeview" ref={mountRef} />;
}

export { DECK_HEIGHT };
