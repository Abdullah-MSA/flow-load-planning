/**
 * Geometry and materials for one real warehouse pallet and its cargo.
 *
 * What a loaded pallet actually looks like: a natural wood deck, kraft cartons
 * stacked on top, clear stretch wrap around them, a coloured tape band and a
 * printed shipping label. Nothing is tinted by order — the order is read off
 * the label and the tape, the way it is on a real dock. A trailer full of
 * rainbow blocks would be a diagram, not a twin.
 *
 * Everything here is built to the dimensions it is given, because an American
 * pallet is not a Euro pallet: 1219 x 1016 against 1200 x 800 is a difference
 * you can see from across a warehouse, and the twin has to show it.
 *
 * Dimensions arrive already turned the way the pallet stands in the trailer —
 * `alongM` runs nose to door, `acrossM` runs kerb to kerb.
 */

import * as THREE from "three";

/** Deck height of a standard four-way pallet, in metres */
export const DECK_HEIGHT = 0.144;

const BOARD_THICKNESS = 0.022;
const BLOCK_HEIGHT = DECK_HEIGHT - BOARD_THICKNESS * 2;

export const WOOD_COLOR = 0xc0985f;
export const KRAFT_COLOR = 0xbe9268;

export interface PalletDims {
  /** Footprint running along the trailer */
  alongM: number;
  /** Footprint running across the trailer */
  acrossM: number;
  /** Total loaded height including the deck */
  heightM: number;
}

export const dimsKey = (dims: PalletDims): string =>
  `${dims.alongM.toFixed(3)}:${dims.acrossM.toFixed(3)}:${dims.heightM.toFixed(3)}`;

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

/**
 * Merge geometries into one, without pulling in extra dependencies.
 *
 * Written as a copy loop rather than a spread: a stack of cartons runs to tens
 * of thousands of vertices, and push(...array) on that overflows the stack.
 */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vertexCount = 0;
  const prepared = parts.map((part) => {
    const nonIndexed = part.index ? part.toNonIndexed() : part;
    vertexCount += nonIndexed.attributes.position.count;
    return { nonIndexed, original: part };
  });

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  let offset = 0;

  for (const { nonIndexed, original } of prepared) {
    positions.set(nonIndexed.attributes.position.array as Float32Array, offset);
    normals.set(nonIndexed.attributes.normal.array as Float32Array, offset);
    offset += nonIndexed.attributes.position.count * 3;
    if (nonIndexed !== original) nonIndexed.dispose();
    original.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  return merged;
}

/** The wooden deck: three bearers, nine blocks, and a run of top boards. */
export function buildPalletDeck(alongM: number, acrossM: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const halfL = alongM / 2;
  const halfW = acrossM / 2;
  const inset = Math.min(0.06, alongM * 0.06);
  const bearer = Math.min(0.1, alongM * 0.09);

  // bottom bearers
  for (const x of [-halfL + inset, 0, halfL - inset]) {
    parts.push(box(bearer, BOARD_THICKNESS, acrossM, x, BOARD_THICKNESS / 2, 0));
  }

  // corner and centre blocks — what makes it a four-way pallet
  for (const x of [-halfL + inset, 0, halfL - inset]) {
    for (const z of [-halfW + inset, 0, halfW - inset]) {
      parts.push(box(bearer, BLOCK_HEIGHT, bearer, x, BOARD_THICKNESS + BLOCK_HEIGHT / 2, z));
    }
  }

  // top deck boards, spaced across the width with the gaps a real deck has
  const boardCount = Math.max(5, Math.round(acrossM / 0.155));
  const boardWidth = acrossM / (boardCount + 0.9);
  for (let i = 0; i < boardCount; i += 1) {
    const z =
      -halfW + boardWidth * 0.7 + (i * (acrossM - boardWidth * 1.4)) / (boardCount - 1);
    parts.push(
      box(alongM, BOARD_THICKNESS, boardWidth, 0, DECK_HEIGHT - BOARD_THICKNESS / 2, z),
    );
  }

  return merge(parts);
}

export const cargoHeightOf = (heightM: number): number =>
  Math.max(0.2, heightM - DECK_HEIGHT);

/**
 * Kraft cartons stacked to the declared height, with visible seams between
 * them so the stack does not read as one solid block.
 */
export function buildCargo(dims: PalletDims): THREE.BufferGeometry {
  const cargoHeight = cargoHeightOf(dims.heightM);
  const cols = Math.max(2, Math.round(dims.alongM / 0.55));
  const rows = Math.max(2, Math.round(dims.acrossM / 0.42));
  const layers = Math.max(1, Math.round(cargoHeight / 0.42));

  const gap = 0.016;
  const cartonL = (dims.alongM * 0.94) / cols - gap;
  const cartonW = (dims.acrossM * 0.94) / rows - gap;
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
export function buildWrap(dims: PalletDims): THREE.BufferGeometry {
  const cargoHeight = cargoHeightOf(dims.heightM);
  return box(
    dims.alongM * 0.99,
    cargoHeight,
    dims.acrossM * 0.99,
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
export function buildTapeBand(dims: PalletDims): THREE.BufferGeometry {
  const cargoHeight = cargoHeightOf(dims.heightM);
  const y = DECK_HEIGHT + cargoHeight * 0.72;
  const bandHeight = 0.075;
  const l = dims.alongM * 1.005;
  const w = dims.acrossM * 1.005;
  const t = 0.012;

  return merge([
    box(l, bandHeight, t, 0, y, w / 2),
    box(l, bandHeight, t, 0, y, -w / 2),
    box(t, bandHeight, w, l / 2, y, 0),
    box(t, bandHeight, w, -l / 2, y, 0),
  ]);
}

/**
 * A printed shipping label on the door-facing side of the stack: the pallet
 * number, the order it belongs to, where it stands, the pallet type, and a
 * barcode for the dock scanner.
 */
export function buildLabel(
  palletId: string,
  orderId: string,
  positionCode: string,
  typeLetter: string,
  accent: string,
  dims: PalletDims,
): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 360;
  canvas.height = 250;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // coloured header band, matching the tape
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, canvas.width, 54);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 32px Inter, Arial, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(orderId, 16, 28);

  ctx.fillStyle = "#111827";
  ctx.font = "700 44px Inter, Arial, sans-serif";
  ctx.fillText(palletId, 16, 100);

  // the pallet type, boxed, so a loader knows the footprint at a glance
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = 3;
  ctx.strokeRect(canvas.width - 78, 74, 56, 52);
  ctx.font = "800 36px Inter, Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(typeLetter, canvas.width - 50, 101);
  ctx.textAlign = "left";

  ctx.fillStyle = "#4b5563";
  ctx.font = "600 26px Inter, Arial, sans-serif";
  ctx.fillText(positionCode, 16, 145);

  // barcode
  let x = 16;
  ctx.fillStyle = "#111827";
  for (let i = 0; x < canvas.width - 20; i += 1) {
    const barWidth = 2 + ((i * 7) % 5);
    ctx.fillRect(x, 172, barWidth, 54);
    x += barWidth + 3 + ((i * 3) % 4);
  }

  ctx.strokeStyle = "#d1d5db";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;

  const cargoHeight = cargoHeightOf(dims.heightM);
  const labelWidth = Math.min(dims.acrossM * 0.55, 0.62);
  const labelHeight = labelWidth * (canvas.height / canvas.width);

  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(labelWidth, labelHeight),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
  );
  // stuck on the face that looks towards the rear doors
  label.position.set(dims.alongM * 0.5 + 0.008, DECK_HEIGHT + cargoHeight * 0.36, 0);
  label.rotation.y = Math.PI / 2;
  return label;
}

/** Outline used to mark a pallet as selected, in place of tinting it. */
export function buildOutline(dims: PalletDims): THREE.BufferGeometry {
  const shape = new THREE.BoxGeometry(dims.alongM * 1.02, dims.heightM, dims.acrossM * 1.02);
  shape.translate(0, dims.heightM / 2, 0);
  const edges = new THREE.EdgesGeometry(shape);
  shape.dispose();
  return edges;
}

/**
 * One complete pallet as a group, ready to drop into a scene.
 *
 * Geometry is cached by dimensions, so a load of twenty-seven pallets in three
 * sizes builds three sets of shapes rather than twenty-seven.
 */
export interface PalletBuilders {
  build(
    dims: PalletDims,
    accent: string,
    label: { palletId: string; orderId: string; positionCode: string; typeLetter: string },
  ): { group: THREE.Group; outline: THREE.LineSegments };
  dispose(): void;
}

export function createPalletFactory(): PalletBuilders {
  const deckCache = new Map<string, THREE.BufferGeometry>();
  const cargoCache = new Map<string, THREE.BufferGeometry>();
  const wrapCache = new Map<string, THREE.BufferGeometry>();
  const tapeCache = new Map<string, THREE.BufferGeometry>();
  const outlineCache = new Map<string, THREE.BufferGeometry>();
  const tapeMaterials = new Map<string, THREE.MeshStandardMaterial>();

  const woodMaterial = new THREE.MeshStandardMaterial({
    color: WOOD_COLOR,
    roughness: 0.95,
    metalness: 0,
  });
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
  const outlineMaterial = new THREE.LineBasicMaterial({ color: 0x111827 });

  const cached = (
    cache: Map<string, THREE.BufferGeometry>,
    key: string,
    make: () => THREE.BufferGeometry,
  ): THREE.BufferGeometry => {
    let geometry = cache.get(key);
    if (!geometry) {
      geometry = make();
      cache.set(key, geometry);
    }
    return geometry;
  };

  return {
    build(dims, accent, label) {
      const key = dimsKey(dims);
      const footprintKey = `${dims.alongM.toFixed(3)}:${dims.acrossM.toFixed(3)}`;
      const group = new THREE.Group();

      const deck = new THREE.Mesh(
        cached(deckCache, footprintKey, () => buildPalletDeck(dims.alongM, dims.acrossM)),
        woodMaterial,
      );
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      const cargo = new THREE.Mesh(
        cached(cargoCache, key, () => buildCargo(dims)),
        kraftMaterial,
      );
      cargo.castShadow = true;
      cargo.receiveShadow = true;
      group.add(cargo);

      group.add(new THREE.Mesh(cached(wrapCache, key, () => buildWrap(dims)), wrapMaterial));

      let tapeMaterial = tapeMaterials.get(accent);
      if (!tapeMaterial) {
        tapeMaterial = new THREE.MeshStandardMaterial({
          color: new THREE.Color(accent),
          roughness: 0.6,
          metalness: 0.05,
        });
        tapeMaterials.set(accent, tapeMaterial);
      }
      const tape = new THREE.Mesh(cached(tapeCache, key, () => buildTapeBand(dims)), tapeMaterial);
      tape.castShadow = true;
      group.add(tape);

      group.add(
        buildLabel(
          label.palletId,
          label.orderId,
          label.positionCode,
          label.typeLetter,
          accent,
          dims,
        ),
      );

      const outline = new THREE.LineSegments(
        cached(outlineCache, key, () => buildOutline(dims)),
        outlineMaterial,
      );
      outline.visible = false;
      group.add(outline);

      return { group, outline };
    },

    dispose() {
      for (const cache of [deckCache, cargoCache, wrapCache, tapeCache, outlineCache]) {
        for (const geometry of cache.values()) geometry.dispose();
        cache.clear();
      }
      for (const material of tapeMaterials.values()) material.dispose();
      tapeMaterials.clear();
      woodMaterial.dispose();
      kraftMaterial.dispose();
      wrapMaterial.dispose();
      outlineMaterial.dispose();
    },
  };
}
