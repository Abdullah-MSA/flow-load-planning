import { describe, expect, it } from "vitest";
import * as THREE from "three";

import { TRUCK } from "../data/dataset";
import { arrangeLoad } from "../engine/arrangement";
import { completedOrders } from "../engine/fixtures";
import { bestPlan } from "../engine/optimizer";
import {
  FORK_OFFSET_X,
  buildForklift,
  carriedPalletPosition,
  loadCycle,
  poseAt,
} from "./forklift";
import {
  DOCK_HEIGHT,
  FORKLIFT_HOME,
  WAREHOUSE,
  innerLengthM,
  palletWorldPosition,
  stagingPositions,
  trailerOriginX,
} from "./scene";
import { buildFloorGrid, buildTractor, buildTrailer } from "./trailerModel";
import { buildWarehouse } from "./warehouse";

const plan = bestPlan(completedOrders(), TRUCK)!;
const placed = arrangeLoad(plan, TRUCK);
const originX = trailerOriginX(TRUCK);
const laneZ = [-2.2, 0, 2.2];

/** Every vertex of a subtree, so a stray NaN cannot hide inside a group. */
function everyVertexIsFinite(root: THREE.Object3D): boolean {
  let ok = true;
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    const position = mesh.geometry?.attributes?.position;
    if (!position) return;
    const array = position.array as ArrayLike<number>;
    for (let i = 0; i < array.length; i += 1) {
      if (!Number.isFinite(array[i])) ok = false;
    }
  });
  return ok;
}

describe("where the trailer sits", () => {
  it("backs its doors up to the dock face", () => {
    expect(originX + innerLengthM(TRUCK)).toBeCloseTo(-0.35, 6);
  });

  it("puts the headboard 13.60 m back from the doors", () => {
    expect(innerLengthM(TRUCK)).toBeCloseTo(13.6, 6);
  });

  it("places pallets on the trailer bed, measured from the headboard", () => {
    const first = placed[0];
    const world = palletWorldPosition(TRUCK, first.position.xCenterMm, first.position.yCenterMm);
    expect(world.y).toBe(DOCK_HEIGHT);
    expect(world.x).toBeCloseTo(originX + first.position.xCenterMm / 1000, 6);
    expect(world.x).toBeGreaterThan(originX);
    expect(world.x).toBeLessThan(originX + innerLengthM(TRUCK));
  });
});

describe("staging lanes", () => {
  const staging = stagingPositions(placed.length, laneZ);

  it("gives every pallet a place to wait", () => {
    expect(staging).toHaveLength(27);
  });

  it("keeps the lanes inside the marked staging area", () => {
    for (const spot of staging) {
      expect(spot.x).toBeGreaterThanOrEqual(WAREHOUSE.stagingStartX);
      expect(spot.x).toBeLessThanOrEqual(WAREHOUSE.stagingEndX);
      expect(laneZ).toContain(spot.z);
    }
  });

  it("does not stack two pallets in the same spot", () => {
    const keys = staging.map((spot) => `${spot.x.toFixed(2)}:${spot.z}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("the forklift run", () => {
  const target = { x: originX + placed[0].position.xCenterMm / 1000, z: 0 };
  const staged = stagingPositions(placed.length, laneZ)[0];
  const frames = loadCycle(staged.x, staged.z, target.x, target.z, FORKLIFT_HOME.x, FORKLIFT_HOME.z);

  it("starts and finishes parked at home", () => {
    const start = poseAt(frames, 0);
    const end = poseAt(frames, 1);
    expect(start.x).toBeCloseTo(FORKLIFT_HOME.x, 6);
    expect(end.x).toBeCloseTo(FORKLIFT_HOME.x, 6);
    expect(end.z).toBeCloseTo(FORKLIFT_HOME.z, 6);
  });

  it("carries the pallet only between lifting and setting down", () => {
    expect(poseAt(frames, 0.1).carrying).toBe(false);
    expect(poseAt(frames, 0.5).carrying).toBe(true);
    expect(poseAt(frames, 0.9).carrying).toBe(false);
  });

  it("picks the pallet up exactly where it was staged", () => {
    const carried = carriedPalletPosition(poseAt(frames, 0.26));
    expect(carried.x).toBeCloseTo(staged.x, 6);
    expect(carried.z).toBeCloseTo(staged.z, 6);
  });

  it("sets the pallet down exactly on its planned position", () => {
    const carried = carriedPalletPosition(poseAt(frames, 0.73));
    expect(carried.x).toBeCloseTo(target.x, 6);
    expect(carried.z).toBeCloseTo(target.z, 6);
  });

  it("never leaves the pallet hovering once the forks are down", () => {
    expect(poseAt(frames, 0.74).fork).toBeLessThan(0.12);
  });

  it("faces the dock throughout, so it never has to turn round", () => {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      expect(poseAt(frames, t).yaw).toBeCloseTo(Math.PI, 6);
    }
  });

  it("clamps outside the cycle instead of running past it", () => {
    expect(poseAt(frames, -1).x).toBeCloseTo(FORKLIFT_HOME.x, 6);
    expect(poseAt(frames, 2).x).toBeCloseTo(FORKLIFT_HOME.x, 6);
  });

  it("fits inside the trailer at every position it has to reach", () => {
    // driving towards the dock, the mast leads by this much
    const NOSE_REACH = 2.39;

    for (const item of placed) {
      const targetX = originX + item.position.xCenterMm / 1000;
      const deepest = targetX + FORK_OFFSET_X - NOSE_REACH;
      expect(deepest, `${item.pallet.id} at ${item.position.code}`).toBeGreaterThanOrEqual(
        originX,
      );
    }
  });

  it("stays inside the dock opening", () => {
    const halfOpening = TRUCK.innerWidthMm / 2000 + 0.35;
    const halfTruckWidth = 0.55;
    for (const item of placed) {
      const z = item.position.yCenterMm / 1000;
      expect(Math.abs(z) + halfTruckWidth).toBeLessThanOrEqual(halfOpening);
    }
  });
});

describe("scene geometry", () => {
  it("builds a trailer with no degenerate vertices", () => {
    const trailer = buildTrailer(innerLengthM(TRUCK), TRUCK.innerWidthMm / 1000, 2.7);
    expect(trailer.group.children.length).toBeGreaterThan(20);
    expect(everyVertexIsFinite(trailer.group)).toBe(true);
  });

  it("hangs the running gear down to the yard", () => {
    const trailer = buildTrailer(13.6, 2.48, 2.7);
    const box = new THREE.Box3().setFromObject(trailer.group);
    // the trailer's own frame has the floor at y = 0, and it sits one dock up
    expect(box.min.y + DOCK_HEIGHT).toBeLessThan(0.35);
    expect(box.min.y + DOCK_HEIGHT).toBeGreaterThan(-0.35);
  });

  it("builds a tractor ahead of the kingpin", () => {
    const tractor = buildTractor(2.48);
    const box = new THREE.Box3().setFromObject(tractor);
    expect(box.min.x).toBeLessThan(-3);
    expect(everyVertexIsFinite(tractor)).toBe(true);
  });

  it("builds a warehouse with lanes the staging layout agrees with", () => {
    const warehouse = buildWarehouse(TRUCK.innerWidthMm / 2000 + 0.35);
    expect(warehouse.laneZ).toHaveLength(3);
    expect(everyVertexIsFinite(warehouse.group)).toBe(true);
  });

  it("keeps the building on the warehouse side of the dock face", () => {
    const warehouse = buildWarehouse(1.59);
    const floor = warehouse.group.children.find(
      (child) => (child as THREE.Mesh).geometry instanceof THREE.PlaneGeometry &&
        child.position.y === DOCK_HEIGHT,
    );
    expect(floor).toBeDefined();
    expect(floor!.position.x).toBeGreaterThan(0);
  });

  it("builds a forklift that clears a 2.70 m roof", () => {
    const forklift = buildForklift();
    const box = new THREE.Box3().setFromObject(forklift.group);
    expect(box.max.y).toBeLessThan(2.7);
    expect(everyVertexIsFinite(forklift.group)).toBe(true);
  });

  it("puts the forks where the carried pallet is drawn", () => {
    const forklift = buildForklift();
    const box = new THREE.Box3().setFromObject(forklift.carriage);
    expect(FORK_OFFSET_X).toBeGreaterThan(box.min.x);
    expect(FORK_OFFSET_X).toBeLessThan(box.max.x);
  });

  it("draws a floor grid the length of the load space", () => {
    const grid = buildFloorGrid(13.6, 2.48);
    const box = new THREE.Box3().setFromObject(grid);
    expect(box.min.x).toBeCloseTo(0, 3);
    expect(box.max.x).toBeCloseTo(13.6, 3);
  });
});

describe("the warehouse it all happens in", () => {
  const halfOpening = TRUCK.innerWidthMm / 2000 + 0.35;
  const warehouse = buildWarehouse(halfOpening);

  it("furnishes the floor without a stray vertex anywhere in the kit", () => {
    expect(everyVertexIsFinite(warehouse.group)).toBe(true);
  });

  it("is furnished rather than empty", () => {
    // racking, columns, high bays, bollards, paint, guard rail and clutter —
    // counted through the prop groups, not just the top level
    let parts = 0;
    warehouse.group.traverse(() => {
      parts += 1;
    });
    expect(parts).toBeGreaterThan(400);
  });

  it("cuts the near side of the dock face back to a pier", () => {
    // The camera watches from the +z yard. A full-width wall on that side
    // stands between it and the trailer, so the near segment is short and the
    // far one runs the width of the building.
    const box = new THREE.Box3();
    let nearReach = 0;
    let farReach = 0;

    for (const child of warehouse.group.children) {
      box.setFromObject(child);
      // the dock face itself: full height, standing on the wall line
      const onWallLine = box.min.x > -0.1 && box.max.x < 0.45;
      if (!onWallLine || box.max.y < 6) continue;

      nearReach = Math.max(nearReach, box.max.z);
      farReach = Math.min(farReach, box.min.z);
    }

    expect(farReach).toBeLessThan(-10);
    expect(nearReach).toBeLessThan(5);
    expect(nearReach).toBeGreaterThan(halfOpening);
  });

  it("keeps the doorway clear between the trailer bed and the door head", () => {
    const doorHead = DOCK_HEIGHT + 3.2;
    // the swept path is the load's own width, not the padded opening: the door
    // reveals and bumpers are meant to stand just outside it
    const halfSwept = TRUCK.innerWidthMm / 2000;
    const box = new THREE.Box3();

    for (const child of warehouse.group.children) {
      box.setFromObject(child);
      const inDoorway =
        box.min.x < 0.1 &&
        box.max.x > -0.1 &&
        box.min.z < halfSwept &&
        box.max.z > -halfSwept;
      if (!inDoorway) continue;

      // a pallet passes through this gap on a forklift: anything crossing it
      // must sit below the trailer bed or above the head of the door
      const belowBed = box.max.y <= DOCK_HEIGHT + 0.05;
      const aboveHead = box.min.y >= doorHead - 0.05;
      expect(belowBed || aboveHead, `blocking the doorway at y ${box.min.y}`).toBe(true);
    }
  });
});

describe("the trailer skin", () => {
  const lengthM = innerLengthM(TRUCK);
  const halfW = TRUCK.innerWidthMm / 2000;
  const trailer = buildTrailer(lengthM, halfW * 2, 2.7);

  it("puts the near curtain and the roof in the group the cutaway clips", () => {
    const box = new THREE.Box3().setFromObject(trailer.body);
    expect(box.max.z).toBeGreaterThanOrEqual(halfW);
    expect(box.max.y).toBeGreaterThan(2.7);
  });

  it("keeps the far curtain out of it, so a peeled trailer still has a back", () => {
    trailer.body.visible = false;
    const box = new THREE.Box3().setFromObject(trailer.group);
    expect(box.min.z).toBeLessThanOrEqual(-halfW);
    expect(box.max.x - box.min.x).toBeGreaterThan(lengthM);
    trailer.body.visible = true;
  });

  it("closes the load space on both sides when the cutaway is off", () => {
    const box = new THREE.Box3().setFromObject(trailer.group);
    expect(box.max.z).toBeGreaterThanOrEqual(halfW);
    expect(box.min.z).toBeLessThanOrEqual(-halfW);
  });
});
