/**
 * The one coordinate convention every part of the twin agrees on.
 *
 * The scene is a loading dock seen from the yard. The warehouse is on the
 * right, the trailer backed up to it on the left, and pallets travel right to
 * left — out of the building and into the truck.
 *
 *        +X  ------------------------------------------>
 *
 *        [ tractor ][======= trailer =======]|[ warehouse ]
 *        nose                            doors ^ dock face at x = 0
 *
 * Y is up, with the yard at 0 and the trailer bed one dock height above it.
 * Z runs across the trailer, 0 on the centreline.
 *
 * Trailer geometry is built in its own local frame — x = 0 at the inside of
 * the headboard, y = 0 on the load floor — so a pallet's position in
 * millimetres from the headboard drops straight in without arithmetic.
 */

import type { Truck } from "../data/types";

/** Height of a loading dock, and therefore of a trailer bed, in metres */
export const DOCK_HEIGHT = 1.25;

/** Gap between the rear doors and the dock face, bridged by the leveller */
export const DOOR_GAP = 0.35;

/** The warehouse wall stands at x = 0; the yard is everything to its left */
export const DOCK_FACE_X = 0;

export const innerLengthM = (truck: Truck): number => truck.innerLengthMm / 1000;
export const innerWidthM = (truck: Truck): number => truck.innerWidthMm / 1000;
export const innerHeightM = (truck: Truck): number => truck.innerHeightMm / 1000;

/** World x of the trailer's headboard — the origin of the trailer's own frame. */
export const trailerOriginX = (truck: Truck): number =>
  DOCK_FACE_X - DOOR_GAP - innerLengthM(truck);

/** Where a pallet stands inside the trailer's local frame, in metres. */
export function palletLocalPosition(xCenterMm: number, yCenterMm: number) {
  return { x: xCenterMm / 1000, z: yCenterMm / 1000 };
}

/** The same point in world space. */
export function palletWorldPosition(truck: Truck, xCenterMm: number, yCenterMm: number) {
  return {
    x: trailerOriginX(truck) + xCenterMm / 1000,
    y: DOCK_HEIGHT,
    z: yCenterMm / 1000,
  };
}

/** Warehouse floor plan: it starts at the dock face and runs to the right. */
export const WAREHOUSE = {
  depthM: 26, // how far back the building goes, +x
  widthM: 26, // across, ±z
  eavesM: 7.2,
  /** Staging lanes sit here, waiting to be loaded */
  stagingStartX: 3.4,
  stagingEndX: 15.5,
  laneSpacingZ: 2.2,
};

/** Where the forklift waits between runs. */
export const FORKLIFT_HOME = { x: 6.2, z: -6.4 };

/**
 * Where each pallet waits in the warehouse before it is called for.
 *
 * Laid out down the staging lanes in loading order, so the forklift works its
 * way along the lanes rather than criss-crossing the floor.
 */
export function stagingPositions(count: number, laneZ: number[]) {
  const spacing = 1.34;
  return Array.from({ length: count }, (_, index) => {
    const lane = index % laneZ.length;
    const slot = Math.floor(index / laneZ.length);
    return {
      x: WAREHOUSE.stagingStartX + 0.7 + slot * spacing,
      z: laneZ[lane],
    };
  });
}
