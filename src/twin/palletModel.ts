/**
 * Geometry and materials for one real warehouse pallet and its cargo.
 *
 * What a loaded pallet actually looks like: a natural wood EPAL deck, kraft
 * cartons stacked on top, clear stretch wrap around them, a coloured tape band
 * and a printed shipping label. Nothing is tinted by order — the order is read
 * off the label and the tape, the way it is on a real dock.
 */

import * as THREE from "three";

/** Metres */
export const PALLET_LENGTH = 1.0; // along the trailer
export const PALLET_WIDTH = 1.2; // across the trailer
export const DECK_HEIGHT = 0.144; // standard EPAL deck height

const BOARD_THICKNESS = 0.022;
const BLOCK_HEIGHT = DECK_HEIGHT - BOARD_THICKNESS * 2;

export const WOOD_COLOR = 0xc0985f;
export const KRAFT_COLOR = 0xbe9268;

function box(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  geometry.translate(x, y, z);
  return geometry;
}

/** Merge geometries into one, without pulling in extra dependencies. */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];

  for (const part of parts) {
    const nonIndexed = part.index ? part.toNonIndexed() : part;
    positions.push(...Array.from(nonIndexed.attributes.position.array));
    normals.push(...Array.from(nonIndexed.attributes.normal.array));
    if (nonIndexed !== part) nonIndexed.dispose();
    part.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return merged;
}

/** The wooden deck: three runners, nine blocks, seven top boards. */
export function buildPalletDeck(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const halfL = PALLET_LENGTH / 2;
  const halfW = PALLET_WIDTH / 2;

  for (const x of [-halfL + 0.06, 0, halfL - 0.06]) {
    parts.push(box(0.1, BOARD_THICKNESS, PALLET_WIDTH, x, BOARD_THICKNESS / 2, 0));
  }

  for (const x of [-halfL + 0.06, 0, halfL - 0.06]) {
    for (const z of [-halfW + 0.06, 0, halfW - 0.06]) {
      parts.push(box(0.1, BLOCK_HEIGHT, 0.1, x, BOARD_THICKNESS + BLOCK_HEIGHT / 2, z));
    }
  }

  const boardCount = 7;
  const boardWidth = PALLET_WIDTH / (boardCount + 0.9);
  for (let i = 0; i < boardCount; i += 1) {
    const z =
      -halfW + boardWidth * 0.7 + (i * (PALLET_WIDTH - boardWidth * 1.4)) / (boardCount - 1);
    parts.push(
      box(PALLET_LENGTH, BOARD_THICKNESS, boardWidth, 0, DECK_HEIGHT - BOARD_THICKNESS / 2, z),
    );
  }

  return merge(parts);
}

export const cargoHeightOf = (totalHeightCm: number): number =>
  Math.max(0.2, totalHeightCm / 100 - DECK_HEIGHT);

/**
 * Kraft cartons stacked to the order's declared height, with visible seams
 * between them so the stack does not read as one solid block.
 */
export function buildCargo(totalHeightCm: number): THREE.BufferGeometry {
  const cargoHeight = cargoHeightOf(totalHeightCm);
  const cols = 2; // along the trailer
  const rows = 3; // across the trailer
  const layers = Math.max(1, Math.round(cargoHeight / 0.42));

  const gap = 0.016;
  const cartonL = (PALLET_LENGTH * 0.94) / cols - gap;
  const cartonW = (PALLET_WIDTH * 0.94) / rows - gap;
  const cartonH = cargoHeight / layers - gap;

  const parts: THREE.BufferGeometry[] = [];
  for (let layer = 0; layer < layers; layer += 1) {
    for (let c = 0; c < cols; c += 1) {
      for (let r = 0; r < rows; r += 1) {
        parts.push(
          box(
            cartonL,
            cartonH,
            cartonW,
            (c - (cols - 1) / 2) * (cartonL + gap),
            DECK_HEIGHT + cartonH / 2 + layer * (cartonH + gap),
            (r - (rows - 1) / 2) * (cartonW + gap),
          ),
        );
      }
    }
  }
  return merge(parts);
}

/** Clear stretch wrap around the stack. */
export function buildWrap(totalHeightCm: number): THREE.BufferGeometry {
  const cargoHeight = cargoHeightOf(totalHeightCm);
  return box(
    PALLET_LENGTH * 0.99,
    cargoHeight,
    PALLET_WIDTH * 0.99,
    0,
    DECK_HEIGHT + cargoHeight / 2,
    0,
  );
}

/**
 * The coloured tape band warehouses wrap around a stack to mark which
 * consignment it belongs to. This is what carries the order colour — a thin
 * ring, not the whole pallet.
 */
export function buildTapeBand(totalHeightCm: number): THREE.BufferGeometry {
  const cargoHeight = cargoHeightOf(totalHeightCm);
  const y = DECK_HEIGHT + cargoHeight * 0.72;
  const bandHeight = 0.075;
  const l = PALLET_LENGTH * 1.005;
  const w = PALLET_WIDTH * 1.005;
  const t = 0.012;

  return merge([
    box(l, bandHeight, t, 0, y, w / 2),
    box(l, bandHeight, t, 0, y, -w / 2),
    box(t, bandHeight, w, l / 2, y, 0),
    box(t, bandHeight, w, -l / 2, y, 0),
  ]);
}

/**
 * A printed shipping label on the door-facing side of the stack: order number,
 * pallet number, position code and a barcode block.
 */
export function buildLabel(
  orderId: string,
  palletId: string,
  positionCode: string,
  accent: string,
  totalHeightCm: number,
): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 340;
  canvas.height = 240;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // coloured header band, matching the tape
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, canvas.width, 54);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 34px Inter, Arial, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(orderId, 16, 28);

  ctx.fillStyle = "#111827";
  ctx.font = "700 40px Inter, Arial, sans-serif";
  ctx.fillText(palletId, 16, 96);

  ctx.fillStyle = "#4b5563";
  ctx.font = "600 26px Inter, Arial, sans-serif";
  ctx.fillText(`POS ${positionCode}`, 16, 138);

  // barcode
  let x = 16;
  ctx.fillStyle = "#111827";
  for (let i = 0; x < canvas.width - 20; i += 1) {
    const barWidth = 2 + ((i * 7) % 5);
    ctx.fillRect(x, 166, barWidth, 52);
    x += barWidth + 3 + ((i * 3) % 4);
  }

  ctx.strokeStyle = "#d1d5db";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;

  const cargoHeight = cargoHeightOf(totalHeightCm);
  const labelWidth = PALLET_WIDTH * 0.52;
  const labelHeight = labelWidth * (canvas.height / canvas.width);

  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(labelWidth, labelHeight),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
  );
  // stuck on the face that looks towards the rear doors
  label.position.set(
    PALLET_LENGTH * 0.5 + 0.008,
    DECK_HEIGHT + cargoHeight * 0.34,
    0,
  );
  label.rotation.y = Math.PI / 2;
  return label;
}
