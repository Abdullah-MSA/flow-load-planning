/**
 * The building, the dock and the yard around the trailer.
 *
 * A dock is a specific place: the floor inside is level with the trailer bed,
 * there is a rubber bumper either side of the opening so a reversing trailer
 * does not hit the wall, a leveller plate bridges the gap, and the floor is
 * painted — walkways, a hatched keep-clear strip along the edge where people
 * fall off, and outlined lanes where staged pallets wait.
 *
 * Two things are deliberately left off, both for the same reason: the twin
 * exists to be looked into.
 *
 *   - The roof deck. A closed building hides the load; what stays is the
 *     structure — columns, roof beams, high-bay lights, the dock face — so it
 *     still reads as a building rather than a stage set.
 *   - The near-side dock wall. The camera watches the operation from the +z
 *     yard, and a full-width wall at the dock face stands directly between it
 *     and the trailer. The far side is built to full width; the near side stops
 *     short, in the same cutaway convention as the missing roof.
 *
 * Everything the eye needs to believe the place is working — racking with stock
 * in it, bollards, guard rail, a fire point, a hand pallet truck, empty pallet
 * stacks, the road the truck leaves by — is furnished from `props.ts`, so this
 * module stays a floor plan rather than a parts bin.
 */

import * as THREE from "three";

import {
  COLORS,
  bollard,
  baySign,
  dockLight,
  firePoint,
  guardRail,
  guardedColumn,
  hatchedBand,
  palletStack,
  palletTruck,
  rackBay,
  sprinklerRun,
  stripLight,
  stripedGuard,
  stripe,
  surface,
  walkway,
  worker,
} from "./props";
import { DOCK_HEIGHT, WAREHOUSE } from "./scene";

export interface WarehouseParts {
  group: THREE.Group;
  /** Lane centres, in world z, that staged pallets are laid out along */
  laneZ: number[];
}

/**
 * @param doorHalfWidthZ half-width of the dock opening the trailer is backed into
 */
export function buildWarehouse(doorHalfWidthZ: number): WarehouseParts {
  const group = new THREE.Group();
  const { depthM, widthM, eavesM } = WAREHOUSE;
  const halfW = widthM / 2;
  const y = DOCK_HEIGHT;

  // ------------------------------------------------------------- the ground
  // Laid well past everything else. Without it the camera looks over the edge
  // of the yard or the slab and straight out at the sky.
  // Sized to end inside the scene's fog, so its far edge dissolves into the
  // sky instead of drawing a hard grey horizon across the top of the frame.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 120),
    new THREE.MeshStandardMaterial({ color: 0x9aa1aa, roughness: 0.98 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(-10, -0.05, 0);
  ground.receiveShadow = true;
  group.add(ground);

  // --------------------------------------------------------------- the yard
  const yard = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 44),
    new THREE.MeshStandardMaterial({ color: COLORS.asphalt, roughness: 0.96 }),
  );
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(-23, 0, 0);
  yard.receiveShadow = true;
  group.add(yard);

  // --------------------------------------------------------- warehouse floor
  // Kept as the first floor-height plane in the group: the scene tests look for
  // it to confirm the building sits on the warehouse side of the dock face.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(depthM, widthM),
    new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 0.94 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(depthM / 2, y, 0);
  floor.receiveShadow = true;
  group.add(floor);

  // ----------------------------------------------------- yard, road and apron
  // The apron the trailer stands on, then the road it leaves by. Both run
  // across the yard so the rig reads as pointing somewhere.
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 26),
    new THREE.MeshStandardMaterial({ color: 0x7b828d, roughness: 0.95 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(-11, 0.002, 0);
  apron.receiveShadow = true;
  group.add(apron);

  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 42),
    new THREE.MeshStandardMaterial({ color: 0x5c636d, roughness: 0.97 }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(-26, 0.003, 0);
  road.receiveShadow = true;
  group.add(road);

  // centre line down the road, and its edges
  for (let i = 0; i < 11; i += 1) {
    group.add(stripe(2.4, 0.16, -26, -19 + i * 3.8, 0.003, COLORS.paint, 0.65));
  }
  for (const edge of [-30.2, -21.8]) {
    group.add(stripe(0.16, 42, edge, 0, 0.003, COLORS.paint, 0.45));
  }

  // bay markings the trailer is parked between, and its stop line
  for (const side of [-1, 1]) {
    group.add(stripe(17, 0.14, -8.8, side * (doorHalfWidthZ + 0.85), 0.003, COLORS.paint, 0.8));
  }
  group.add(stripe(0.16, doorHalfWidthZ * 2 + 1.7, -17.2, 0, 0.003, COLORS.paint, 0.8));

  // bollards protecting the dock face either side of the opening
  for (const side of [-1, 1]) {
    for (const dx of [-0.9, -2.1]) {
      const post = bollard();
      post.position.set(dx, 0, side * (doorHalfWidthZ + 1.35));
      group.add(post);
    }
  }

  // The plinth the building stands on.
  //
  // Drawn as the full depth of the floor rather than a facing strip along the
  // dock edge: a raised slab with nothing under it is a table, and from any
  // camera above eye level you see straight through the gap to the sky.
  const plinth = surface(
    new THREE.BoxGeometry(depthM, DOCK_HEIGHT, widthM),
    COLORS.concrete,
    { cast: false },
  );
  plinth.position.set(depthM / 2, DOCK_HEIGHT / 2, 0);
  group.add(plinth);

  // ------------------------------------------------------------- dock face
  const wallDepth = 0.3;
  const doorHeight = 3.2;
  const doorTop = DOCK_HEIGHT + doorHeight;

  // Far side full width; near side cut back to a pier, so the camera in the
  // yard is never looking at the outside of a wall.
  for (const side of [-1, 1]) {
    const full = halfW - doorHalfWidthZ - 0.5;
    const segmentWidth = side === -1 ? full : 1.6;
    const wall = surface(
      new THREE.BoxGeometry(wallDepth, eavesM, segmentWidth),
      COLORS.wall,
    );
    wall.position.set(0.15, eavesM / 2, side * (doorHalfWidthZ + 0.5 + segmentWidth / 2));
    group.add(wall);
  }

  // spandrel below and above the opening
  const below = surface(
    new THREE.BoxGeometry(wallDepth, DOCK_HEIGHT, doorHalfWidthZ * 2 + 1),
    COLORS.wall,
  );
  below.position.set(0.15, DOCK_HEIGHT / 2, 0);
  group.add(below);

  const above = surface(
    new THREE.BoxGeometry(wallDepth, eavesM - doorTop, doorHalfWidthZ * 2 + 1),
    COLORS.wall,
  );
  above.position.set(0.15, doorTop + (eavesM - doorTop) / 2, 0);
  group.add(above);

  // roller shutter, rolled up above the opening
  const shutter = surface(
    new THREE.CylinderGeometry(0.26, 0.26, doorHalfWidthZ * 2 + 0.5, 18),
    0xb9c0c9,
    { metal: true },
  );
  shutter.rotation.x = Math.PI / 2;
  shutter.position.set(0.42, doorTop + 0.36, 0);
  group.add(shutter);

  // the slats of the shutter, stacked in its curtain box above the head — the
  // opening itself has to stay clear for a pallet on a forklift
  for (let i = 0; i < 4; i += 1) {
    const slat = surface(
      new THREE.BoxGeometry(0.05, 0.1, doorHalfWidthZ * 2 + 0.3),
      0xc7ced6,
      { metal: true, cast: false },
    );
    slat.position.set(0.16, doorTop + 0.13 + i * 0.12, 0);
    group.add(slat);
  }

  // door reveal, so the opening reads as a hole in a thick wall
  for (const side of [-1, 1]) {
    const reveal = surface(new THREE.BoxGeometry(wallDepth, doorHeight, 0.5), 0xdfe3e8);
    reveal.position.set(0.15, DOCK_HEIGHT + doorHeight / 2, side * (doorHalfWidthZ + 0.25));
    group.add(reveal);
  }

  // dock bumpers
  for (const side of [-1, 1]) {
    const bumper = surface(new THREE.BoxGeometry(0.22, 0.5, 0.36), COLORS.rubber);
    bumper.position.set(-0.11, DOCK_HEIGHT - 0.3, side * (doorHalfWidthZ + 0.28));
    group.add(bumper);
  }

  // Striped guard posts either side of the opening, and the traffic light that
  // tells a driver whether the bay is being worked. Both are inside, where a
  // loader stands.
  for (const side of [-1, 1]) {
    const guard = stripedGuard(2.6);
    guard.position.set(0.75, y, side * (doorHalfWidthZ + 0.32));
    group.add(guard);
  }

  const light = dockLight(true);
  light.position.set(0.42, y + 2.2, doorHalfWidthZ + 0.75);
  group.add(light);

  // leveller plate bridging the gap to the trailer, and its hinge kerb
  const leveller = surface(
    new THREE.BoxGeometry(0.85, 0.05, doorHalfWidthZ * 2 - 0.1),
    0x9aa4b2,
    { metal: true },
  );
  leveller.position.set(-0.36, DOCK_HEIGHT - 0.02, 0);
  group.add(leveller);

  const lip = surface(
    new THREE.BoxGeometry(0.3, 0.04, doorHalfWidthZ * 2 - 0.3),
    0x8b949e,
    { metal: true },
  );
  lip.position.set(-0.86, DOCK_HEIGHT - 0.03, 0);
  group.add(lip);

  // Dock light on a swing arm, stowed against the wall rather than swung out.
  // Swung in, the arm hangs across the top corner of the opening — which is
  // exactly where a pallet on raised forks goes through.
  const arm = surface(new THREE.BoxGeometry(0.06, 0.06, 1.1), 0x4b5563, { metal: true });
  arm.position.set(0.1, doorTop - 0.25, -(doorHalfWidthZ + 0.5));
  group.add(arm);

  const head = surface(new THREE.CylinderGeometry(0.13, 0.16, 0.18, 12), 0xf3f4f6);
  head.rotation.x = Math.PI / 2;
  head.position.set(-0.35, doorTop - 0.3, -(doorHalfWidthZ + 0.5));
  group.add(head);

  // a second, closed dock door on the far side — a dock is never a single bay
  const neighbourZ = -(doorHalfWidthZ + 5.2);
  const closedDoor = surface(
    new THREE.BoxGeometry(0.1, doorHeight, 3.0),
    0xeceff2,
    { cast: false },
  );
  closedDoor.position.set(0.05, DOCK_HEIGHT + doorHeight / 2, neighbourZ);
  group.add(closedDoor);

  // the horizontal ribs of a sectional door
  for (let i = 0; i < 7; i += 1) {
    const rib = surface(new THREE.BoxGeometry(0.12, 0.03, 2.9), 0xd3d8de, { cast: false });
    rib.position.set(0.02, DOCK_HEIGHT + 0.3 + i * 0.44, neighbourZ);
    group.add(rib);
  }

  for (const side of [-1, 1]) {
    const guard = stripedGuard(2.6);
    guard.position.set(0.75, y, neighbourZ + side * 1.75);
    group.add(guard);
  }

  const neighbourLight = dockLight(false);
  neighbourLight.position.set(0.42, y + 2.2, neighbourZ + 2.1);
  group.add(neighbourLight);

  for (const side of [-1, 1]) {
    const bumper = surface(new THREE.BoxGeometry(0.22, 0.5, 0.36), COLORS.rubber);
    bumper.position.set(-0.11, DOCK_HEIGHT - 0.3, neighbourZ + side * 1.65);
    group.add(bumper);
  }

  // ----------------------------------------------------------- steel frame
  const columnSpacing = 6.5;
  for (let x = columnSpacing; x <= depthM; x += columnSpacing) {
    for (const side of [-1, 1]) {
      const post = guardedColumn(eavesM);
      post.position.set(x, y, side * (halfW - 0.4));
      group.add(post);
    }

    const beam = surface(
      new THREE.BoxGeometry(0.24, 0.44, widthM - 0.8),
      0xbfc5cd,
      { metal: true },
    );
    beam.position.set(x, eavesM, 0);
    group.add(beam);
  }

  // ------------------------------------------------- roof services
  // Continuous batten runs and a red sprinkler main: between them they are
  // most of what makes a real DC ceiling read the way it does.
  for (const lz of [-8.5, -2.8, 2.8, 8.5]) {
    for (let x = 3; x <= depthM - 2; x += 3.1) {
      const light = stripLight(2.6);
      light.position.set(x, eavesM - 0.85, lz);
      group.add(light);
    }

    const main = sprinklerRun(depthM - 2, 10);
    main.position.set(depthM / 2, eavesM - 0.12, lz + 1.15);
    group.add(main);
  }

  // aisle signs hung over the racking runs
  for (const side of [-1, 1]) {
    const sign = baySign();
    sign.position.set(8.5, y + 4.9, side * (halfW - 5.4));
    group.add(sign);
  }

  // --------------------------------------------------------- floor markings
  group.add(hatchedBand(1.5, 0, widthM - 1.2, y));
  group.add(stripe(0.1, widthM - 0.6, 2.5, 0, y, COLORS.safety, 0.9));

  // pedestrian walkway down the far side, and a crossing back to the dock
  group.add(walkway(depthM - 4, 1.1, depthM / 2 + 1.4, halfW - 2.2, y));
  group.add(walkway(1.1, (halfW - 2.2) * 2, 3.6, 0, y));

  // forklift travel path between the staging lanes and the door
  for (const side of [-1, 1]) {
    group.add(
      stripe(WAREHOUSE.stagingEndX - 2.6, 0.1, WAREHOUSE.stagingEndX / 2 + 1.3,
        side * (WAREHOUSE.laneSpacingZ * 1.5 + 0.9), y, COLORS.paint, 0.55),
    );
  }

  // ------------------------------------------------------------ staging lanes
  const laneZ: number[] = [-WAREHOUSE.laneSpacingZ, 0, WAREHOUSE.laneSpacingZ];
  const laneLength = WAREHOUSE.stagingEndX - WAREHOUSE.stagingStartX;
  const laneCenterX = (WAREHOUSE.stagingStartX + WAREHOUSE.stagingEndX) / 2;

  for (const z of laneZ) {
    for (const side of [-1, 1]) {
      group.add(stripe(laneLength, 0.07, laneCenterX, z + side * 0.72, y, COLORS.safety, 0.75));
    }
    // lane head marker, so a lane reads as a numbered position
    group.add(stripe(0.5, 1.44, WAREHOUSE.stagingStartX - 0.4, z, y, COLORS.safety, 0.5));
  }

  // ---------------------------------------------------------------- racking
  for (const side of [-1, 1]) {
    const rackZ = side * (halfW - 5.4);
    for (let bay = 0; bay < 4; bay += 1) {
      const x = 7 + bay * 4.2;
      const rack = rackBay({ seed: bay + (side + 2) * 7, fill: 0.72 });
      rack.position.set(x, y, rackZ);
      group.add(rack);
    }

    // guard rail along the aisle face of each run
    const rail = guardRail(16);
    rail.rotation.y = Math.PI / 2;
    rail.position.set(13.3, y, rackZ - side * 1.1);
    group.add(rail);
  }

  // ------------------------------------------------------- working clutter
  const stackA = palletStack(9);
  stackA.position.set(2.4, y, -(halfW - 3.2));
  group.add(stackA);

  const stackB = palletStack(6);
  stackB.position.set(3.8, y, -(halfW - 3.2));
  group.add(stackB);

  const truck = palletTruck();
  truck.rotation.y = -Math.PI / 2.4;
  truck.position.set(4.6, y, halfW - 4.6);
  group.add(truck);

  const fire = firePoint();
  fire.position.set(0.35, y, -(doorHalfWidthZ + 2.6));
  group.add(fire);

  // The floor has people on it. A dock with nobody at it is a rendering of a
  // building; two loaders and a checker are what make it a shift.
  const positions: Array<[number, number, number]> = [
    [3.1, 4.4, -0.6],
    [5.4, -4.9, 2.4],
    [11.2, 8.2, -1.9],
  ];
  for (const [wx, wz, yaw] of positions) {
    const person = worker();
    person.position.set(wx, y, wz);
    person.rotation.y = yaw;
    group.add(person);
  }

  return { group, laneZ };
}
