import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import type { CustomerOrder, MeasuredPallet } from "../data/types";
import { isMeasured } from "../data/types";
import { aisleSign, skyTexture, wordmarkPanel } from "./branding";
import { makeLabel } from "./dimensions";
import { createPalletFactory, type PalletDims } from "./palletModel";
import { buildStagingHall } from "./stagingHall";

interface Props {
  orders: CustomerOrder[];
  selectedPalletId?: string | null;
  highlightOrderId?: string | null;
  onSelect?: (palletId: string) => void;
}

interface StagedPallet {
  pallet: MeasuredPallet;
  order: CustomerOrder;
  x: number;
  z: number;
  dims: PalletDims;
}

const LANES = [-3.45, -1.15, 1.15, 3.45];
const GAP = 0.32;

/**
 * Lay the shipment out in the staging lanes.
 *
 * Each order is kept together in one lane — that is how a consignment is
 * marshalled before loading, and it means the order colours read as blocks
 * rather than confetti. Orders go to whichever lane is emptiest, so the lanes
 * fill evenly instead of one running to the back wall.
 */
export function stageOrders(orders: CustomerOrder[]): StagedPallet[] {
  const cursors = LANES.map(() => 0.6);
  const staged: StagedPallet[] = [];

  for (const order of orders) {
    const pallets = order.pallets.filter(isMeasured);
    if (!pallets.length) continue;

    let lane = 0;
    for (let i = 1; i < cursors.length; i += 1) {
      if (cursors[i] < cursors[lane]) lane = i;
    }

    for (const pallet of pallets) {
      const alongM = pallet.footprintMm.lengthMm / 1000;
      const acrossM = pallet.footprintMm.widthMm / 1000;

      staged.push({
        pallet,
        order,
        x: cursors[lane] + alongM / 2,
        z: LANES[lane],
        dims: { alongM, acrossM, heightM: pallet.heightMm / 1000 },
      });
      cursors[lane] += alongM + GAP;
    }
  }

  return staged;
}

/**
 * The shipment as it stands on the warehouse floor, before anything has been
 * planned: real footprints, real heights, order colours on the tape and the
 * label. Nothing here says anything about a truck yet.
 */
export default function StagingView({
  orders,
  selectedPalletId,
  highlightOrderId,
  onSelect,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const palletsRef = useRef(new Map<string, THREE.Group>());
  const labelRef = useRef<THREE.Sprite | null>(null);

  const staged = useMemo(() => stageOrders(orders), [orders]);

  const state = useRef({ selectedPalletId, highlightOrderId, onSelect });
  state.current = { selectedPalletId, highlightOrderId, onSelect };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = skyTexture();
    scene.fog = new THREE.Fog(0xe4ebf3, 44, 104);

    const camera = new THREE.PerspectiveCamera(
      38,
      mount.clientWidth / mount.clientHeight,
      0.1,
      200,
    );
    // stand out in the open floor looking back at the lanes, with the wall
    // behind them — from the other side you are looking at the back of a wall
    // Stood inside the hall near the dock wall, looking down the lanes — the
    // angle every photograph of a warehouse floor is taken from. Above the
    // load but well under the 10.5 m roof, so the racking flanks the shot and
    // the structure reads overhead instead of across it.
    camera.position.set(-1.6, 5.4, 10);
    camera.lookAt(11, 1.1, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 4;
    controls.maxDistance = 46;
    controls.maxPolarAngle = Math.PI / 2.05;
    controls.target.set(11, 1.1, 0);

    // --------------------------------------------------------------- light
    // sky above, warm bounce off the slab below
    scene.add(new THREE.HemisphereLight(0xdcebff, 0xb0a89c, 0.74));

    const key = new THREE.DirectionalLight(0xffffff, 1.25);
    key.position.set(-8, 18, 16);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 80;
    key.shadow.camera.left = -22;
    key.shadow.camera.right = 22;
    key.shadow.camera.top = 22;
    key.shadow.camera.bottom = -22;
    key.shadow.bias = -0.0012;
    key.target.position.set(5, 0, 0);
    scene.add(key);
    scene.add(key.target);

    const fill = new THREE.DirectionalLight(0xffffff, 0.35);
    fill.position.set(22, 10, -12);
    scene.add(fill);

    // warm lift from the high bays, so the hall is not lit like an exterior
    const interior = new THREE.PointLight(0xfff6e0, 0.5, 30, 1.6);
    interior.position.set(8, 5.6, 0);
    scene.add(interior);

    // ------------------------------------------------------------- building
    // The same kit the dock scene is furnished from, so this reads as the far
    // end of that building rather than a different warehouse.
    scene.add(buildStagingHall(LANES));

    // Flow's name on the dock wall, and a letter over each staging lane so the
    // marshalling area reads as somewhere with a plan rather than open floor.
    const name = wordmarkPanel("FLOW", 4.2, 1.1, { color: "#F43F46", letterSpacing: 0.12 });
    name.rotation.y = Math.PI / 2;
    name.position.set(-2.03, 6.2, 0);
    scene.add(name);

    LANES.forEach((lane, index) => {
      const sign = aisleSign(String.fromCharCode(65 + index));
      sign.position.set(-0.6, 4.2, lane);
      scene.add(sign);
    });

    // -------------------------------------------------------------- pallets
    const factory = createPalletFactory();
    const palletMap = palletsRef.current;
    palletMap.clear();

    for (const item of staged) {
      const { group, outline } = factory.build(item.dims, item.order.color, {
        palletId: item.pallet.id,
        orderId: item.order.id,
        positionCode: `${item.order.customer}`,
        typeLetter: item.pallet.type,
      });
      group.position.set(item.x, 0, item.z);
      group.userData = {
        palletId: item.pallet.id,
        orderId: item.order.id,
        outline,
      };
      scene.add(group);
      palletMap.set(item.pallet.id, group);
    }

    const label = makeLabel("", "#174A7E", 1.05);
    label.visible = false;
    labelRef.current = label;
    scene.add(label);

    // ---------------------------------------------------------- interaction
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

    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const current = state.current;

      for (const item of staged) {
        const group = palletMap.get(item.pallet.id);
        if (!group) continue;

        const isSelected = item.pallet.id === current.selectedPalletId;
        const inOrder = item.order.id === current.highlightOrderId;
        (group.userData.outline as THREE.LineSegments).visible = isSelected || inOrder;

        // lift the selected pallet clear of its neighbours
        const targetY = isSelected ? 0.26 : 0;
        group.position.y += (targetY - group.position.y) * 0.16;
      }

      if (label.visible && current.selectedPalletId) {
        const group = palletMap.get(current.selectedPalletId);
        const item = staged.find((p) => p.pallet.id === current.selectedPalletId);
        if (group && item) {
          label.position.set(group.position.x, group.position.y + item.dims.heightM + 0.42, group.position.z);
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
    };
  }, [staged]);

  useEffect(() => {
    const label = labelRef.current;
    if (!label) return;

    const item = staged.find((p) => p.pallet.id === selectedPalletId);
    if (!item) {
      label.visible = false;
      return;
    }

    const { pallet } = item;
    const replacement = makeLabel(
      `${pallet.id} · ${pallet.footprintMm.lengthMm} × ${pallet.footprintMm.widthMm} × ${pallet.heightMm} mm · ${pallet.weightKg} kg`,
      "#174A7E",
      1.05,
    );
    label.material.map?.dispose();
    label.material = replacement.material;
    label.scale.copy(replacement.scale);
    label.visible = true;
  }, [selectedPalletId, staged]);

  return <div className="threeview" ref={mountRef} />;
}
