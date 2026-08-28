/**
 * The hall the shipment is marshalled in.
 *
 * This is the same building as the dock scene, seen from further inside: the
 * pallets are standing on the floor at their real size, waiting to be called
 * for, and the point of the view is to judge how much there is and whose it is.
 *
 * So the building is furnished but quiet. Racking, columns, high bays, painted
 * lanes and a walkway give the pallets somewhere to be; everything is drawn in
 * the same greys as the dock so nothing in the background competes with an
 * order colour. The lanes themselves are handed in by the caller, because the
 * layout of the shipment decides them, not the building.
 *
 * Local frame: the floor is y = 0 (unlike the dock scene, where the warehouse
 * floor is one dock height up), +x runs deeper into the building, and the dock
 * wall is behind the viewer at negative x.
 */

import * as THREE from "three";

import {
  COLORS,
  bollard,
  baySign,
  column,
  firePoint,
  guardRail,
  highBayLight,
  palletStack,
  palletTruck,
  rackBay,
  storedPallet,
  stripe,
  surface,
  walkway,
} from "./props";

const EAVES = 6.6;
const FLOOR_DEPTH = 46;
const FLOOR_WIDTH = 30;

/**
 * @param laneZ centre of each staging lane, in z — the shipment's own layout
 */
export function buildStagingHall(laneZ: readonly number[]): THREE.Group {
  const group = new THREE.Group();
  const halfW = FLOOR_WIDTH / 2;

  // ----------------------------------------------------------------- floor
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(FLOOR_DEPTH, FLOOR_WIDTH),
    new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 0.94 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(8, 0, 0);
  floor.receiveShadow = true;
  group.add(floor);

  // expansion joints, so the slab reads as poured concrete rather than paper
  for (let x = -12; x <= 30; x += 6) {
    group.add(stripe(0.05, FLOOR_WIDTH, x, 0, 0, 0xbcc3cc, 0.5));
  }

  // ------------------------------------------------------------------ walls
  const wall = surface(new THREE.BoxGeometry(0.3, EAVES, FLOOR_WIDTH), COLORS.wall, {
    cast: false,
  });
  wall.position.set(-2.2, EAVES / 2, 0);
  group.add(wall);

  // the dock openings in that wall — this is where the pallets leave from
  for (const z of [-4.6, 4.6]) {
    const opening = surface(new THREE.BoxGeometry(0.36, 3.2, 3.0), 0xcfd5dc, {
      cast: false,
    });
    opening.position.set(-2.18, 1.6, z);
    group.add(opening);

    const shutter = surface(new THREE.CylinderGeometry(0.24, 0.24, 3.3, 14), 0xb9c0c9, {
      metal: true,
    });
    shutter.rotation.x = Math.PI / 2;
    shutter.position.set(-1.9, 3.55, z);
    group.add(shutter);

    for (const side of [-1, 1]) {
      const post = bollard(0.95);
      post.position.set(-1.3, 0, z + side * 1.85);
      group.add(post);
    }
  }

  const fire = firePoint();
  fire.rotation.y = Math.PI;
  fire.position.set(-1.95, 0, 0);
  group.add(fire);

  // ------------------------------------------------------------ steel frame
  for (let x = 3; x <= 30; x += 6.5) {
    for (const side of [-1, 1]) {
      const post = column(EAVES);
      post.position.set(x, 0, side * (halfW - 1.6));
      group.add(post);
    }

    const beam = surface(
      new THREE.BoxGeometry(0.2, 0.36, FLOOR_WIDTH - 3.2),
      COLORS.steel,
      { metal: true },
    );
    beam.position.set(x, EAVES, 0);
    group.add(beam);
  }

  // --------------------------------------------------------------- lighting
  for (let x = 0; x <= 26; x += 5.5) {
    for (const z of [-7.5, 0, 7.5]) {
      const light = highBayLight();
      light.position.set(x, EAVES - 0.7, z);
      group.add(light);
    }
  }

  // ---------------------------------------------------------------- racking
  for (const side of [-1, 1]) {
    const rackZ = side * (halfW - 4.5);
    for (let bay = 0; bay < 6; bay += 1) {
      const x = 1 + bay * 4.2;
      const rack = rackBay({ seed: bay + (side + 2) * 5, fill: 0.68 });
      rack.position.set(x, 0, rackZ);
      group.add(rack);
    }

    const rail = guardRail(25);
    rail.rotation.y = Math.PI / 2;
    rail.position.set(11.5, 0, rackZ - side * 1.05);
    group.add(rail);

    const sign = baySign();
    sign.position.set(4, 4.9, rackZ);
    group.add(sign);
  }

  // ----------------------------------------------------------- floor paint
  // Lane edges for the shipment itself, then the forklift path that serves
  // them and the walkway that keeps people out of it.
  const laneStart = -1.2;
  const laneEnd = 24;
  const laneCenter = (laneStart + laneEnd) / 2;

  for (const lane of laneZ) {
    for (const side of [-1, 1]) {
      group.add(
        stripe(laneEnd - laneStart, 0.07, laneCenter, lane + side * 0.78, 0, COLORS.safety, 0.78),
      );
    }
    group.add(stripe(0.44, 1.56, laneStart - 0.5, lane, 0, COLORS.safety, 0.5));
  }

  const outerLane = Math.max(...laneZ.map(Math.abs));
  for (const side of [-1, 1]) {
    group.add(
      stripe(laneEnd - laneStart, 0.1, laneCenter, side * (outerLane + 1.9), 0, COLORS.paint, 0.5),
    );
  }

  group.add(walkway(FLOOR_DEPTH - 12, 1.1, 10, halfW - 2.6, 0));
  group.add(walkway(1.1, halfW - 2.6, -0.4, (halfW - 2.6) / 2, 0));

  // hatched keep-clear in front of the dock openings
  for (let i = 0; i < 16; i += 1) {
    const hatch = stripe(1.2, 0.14, -0.9, -8 + i * 1.06, 0, COLORS.safety, 0.7);
    hatch.rotation.z = Math.PI / 5;
    group.add(hatch);
  }

  // ------------------------------------------------------- working clutter
  // Background stock, well outside the lanes: the hall is in use, but the
  // shipment is what the screen is about.
  for (const [x, z, height] of [
    [16.5, -halfW + 6.4, 1.25],
    [17.9, -halfW + 6.4, 1.05],
    [16.5, halfW - 6.4, 1.15],
    [19.3, halfW - 6.4, 0.95],
  ] as Array<[number, number, number]>) {
    const unit = storedPallet(height);
    unit.position.set(x, 0, z);
    group.add(unit);
  }

  const stack = palletStack(9);
  stack.position.set(-0.4, 0, -halfW + 3.4);
  group.add(stack);

  const truck = palletTruck();
  truck.rotation.y = Math.PI / 2.6;
  truck.position.set(1.2, 0, halfW - 4.2);
  group.add(truck);

  return group;
}
