/**
 * Flow's own livery, painted onto the scene.
 *
 * The building and the vehicle are correct without any of this — they are
 * drawn from the same millimetres the planner works in. What they are not is
 * *somewhere*. A grey trailer at a grey dock is a diagram of a loading bay;
 * the same bay with the operator's name over the door and their colours down
 * the curtain is a place, and the load standing in it belongs to somebody.
 *
 * Everything here is a canvas texture, so it lives apart from `warehouse.ts`
 * and `trailerModel.ts` on purpose: those two are built in Node by the scene
 * tests, where there is no DOM to draw on. Only the browser scenes call this.
 *
 * Nothing in this module moves anything. It paints flat panels onto surfaces
 * that already exist, at the sizes those surfaces already are.
 */

import * as THREE from "three";

/** Flow's own colours, matching the interface exactly. */
export const FLOW_CORAL = "#F43F46";
export const FLOW_NAVY = "#174A7E";

/**
 * A panel carrying text, drawn on canvas and mapped to a plane.
 *
 * Rendered at a high pixel density and filtered down, because a wordmark on
 * the side of a trailer is read at an angle and a soft one looks like a decal
 * that has been through a car wash.
 */
export function wordmarkPanel(
  text: string,
  widthM: number,
  heightM: number,
  options: {
    color?: string;
    background?: string;
    /** 0-1 of the panel height the letters occupy */
    fill?: number;
    letterSpacing?: number;
    align?: "left" | "center";
  } = {},
): THREE.Mesh {
  const {
    color = "#FFFFFF",
    background = "rgba(0,0,0,0)",
    fill = 0.62,
    letterSpacing = 0.06,
    align = "center",
  } = options;

  const px = 256;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(64, Math.round((widthM / heightM) * px));
  canvas.height = px;

  const ctx = canvas.getContext("2d")!;
  if (background !== "rgba(0,0,0,0)") {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const size = canvas.height * fill;
  ctx.font = `800 ${size}px Inter, "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";

  // letter-spacing by hand: canvas has no tracking, and a wordmark set solid
  // reads as a word rather than a mark
  const gap = size * letterSpacing;
  const chars = [...text];
  const runWidth =
    chars.reduce((sum, c) => sum + ctx.measureText(c).width, 0) + gap * (chars.length - 1);
  let x = align === "center" ? (canvas.width - runWidth) / 2 : size * 0.35;

  for (const char of chars) {
    ctx.fillText(char, x, canvas.height / 2);
    x += ctx.measureText(char).width + gap;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(widthM, heightM),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      toneMapped: false,
      depthWrite: false,
    }),
  );
  mesh.renderOrder = 2;
  return mesh;
}

/**
 * The livery down one curtain of the trailer.
 *
 * A coral band low on the side with the name above it — the way a haulier
 * actually liveries a curtainsider, because the band survives being splashed
 * and the name has to stay above the mud line.
 *
 * @param side +1 for the near curtain, -1 for the far one
 */
export function trailerLivery(
  lengthM: number,
  heightM: number,
  halfWidthM: number,
  side: 1 | -1,
): THREE.Group {
  const group = new THREE.Group();
  const z = side * (halfWidthM + 0.09);

  // the band, low on the curtain
  const band = new THREE.Mesh(
    new THREE.PlaneGeometry(lengthM * 0.98, 0.34),
    new THREE.MeshBasicMaterial({ color: FLOW_CORAL, toneMapped: false }),
  );
  band.position.set(lengthM / 2, 0.62, z);
  band.rotation.y = side === 1 ? 0 : Math.PI;
  group.add(band);

  // the name, forward on the curtain where a tractor unit does not hide it
  const name = wordmarkPanel("FLOW", 3.4, 0.95, {
    color: FLOW_NAVY,
    align: "center",
    letterSpacing: 0.1,
  });
  name.position.set(lengthM * 0.3, heightM * 0.58, z);
  name.rotation.y = side === 1 ? 0 : Math.PI;
  group.add(name);

  return group;
}

/**
 * The sign over the dock, and the bay number beside the door.
 *
 * Mounted on the fascia above the opening, facing the yard — which is where
 * the camera watches from, and where a driver reversing onto the bay would be.
 */
export function dockSignage(doorTopY: number, doorHalfWidthZ: number): THREE.Group {
  const group = new THREE.Group();

  // the fascia sign: coral plate, name reversed out of it
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 1.15, 4.6),
    new THREE.MeshStandardMaterial({ color: 0xf43f46, roughness: 0.6, metalness: 0.05 }),
  );
  plate.position.set(-0.12, doorTopY + 1.15, 0);
  plate.castShadow = true;
  group.add(plate);

  const name = wordmarkPanel("FLOW", 3.6, 0.8, { color: "#FFFFFF", letterSpacing: 0.12 });
  name.rotation.y = -Math.PI / 2;
  name.position.set(-0.19, doorTopY + 1.15, 0);
  group.add(name);

  // bay number, on the pier beside the opening
  const bay = wordmarkPanel("04", 0.85, 0.85, {
    color: "#FFFFFF",
    background: FLOW_NAVY,
    fill: 0.66,
    letterSpacing: 0.02,
  });
  bay.rotation.y = -Math.PI / 2;
  bay.position.set(-0.01, doorTopY - 0.75, doorHalfWidthZ + 1.15);
  group.add(bay);

  return group;
}

/**
 * A hanging aisle sign inside the building.
 *
 * Reads as wayfinding rather than decoration: a lane letter is what tells a
 * driver which run they are in.
 */
export function aisleSign(label: string): THREE.Group {
  const group = new THREE.Group();

  const panel = wordmarkPanel(label, 1.1, 0.45, {
    color: "#FFFFFF",
    background: FLOW_NAVY,
    fill: 0.6,
  });
  group.add(panel);

  const back = panel.clone();
  back.rotation.y = Math.PI;
  back.position.z = -0.01;
  group.add(back);

  return group;
}

/**
 * A graded sky for the scene background.
 *
 * A flat fill makes the yard read as a page rather than as outdoors, and gives
 * the roofline nothing to stand against. Two stops on a canvas cost one
 * texture and fix both.
 */
export function skyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 256;

  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, "#b9d2ec");
  gradient.addColorStop(0.55, "#dfe9f3");
  gradient.addColorStop(1, "#eef1f5");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
