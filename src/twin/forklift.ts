/**
 * A counterbalance forklift, and the choreography for one load cycle.
 *
 * Built facing +X in its own frame, with the mast and forks at the front and
 * the counterweight at the back. Its origin sits on the floor it drives on, so
 * putting it on the warehouse slab is a matter of setting y to the dock height.
 *
 * The truck never turns around during a run. The staging lanes are laid out
 * behind the dock door, so the driver forks a pallet from the warehouse side,
 * drives straight out through the opening, sets it down in the trailer and
 * reverses back. That is both how a perpendicular dock is actually worked and
 * the reason a pallet's shipping label ends up facing the doors, where the
 * next person to open them can read it.
 */

import * as THREE from "three";

/** Flow runs orange counterbalance trucks, not yellow ones. */
const BODYWORK = 0xe4571f;
const DARK = 0x2b3038;
const STEEL = 0x8b949e;
const RUBBER = 0x2b2f36;

/** How far ahead of the truck's origin the carried pallet sits, in metres */
export const FORK_OFFSET_X = 1.9;

/** Fork height when travelling empty, and when carrying */
export const FORK_LOW = 0.1;
export const FORK_CARRY = 0.3;

export interface ForkliftParts {
  group: THREE.Group;
  /** Raise and lower this to move the forks */
  carriage: THREE.Group;
}

function part(
  geometry: THREE.BufferGeometry,
  color: number,
  metal = false,
): THREE.Mesh {
  const node = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color,
      roughness: metal ? 0.4 : 0.72,
      metalness: metal ? 0.55 : 0.1,
    }),
  );
  node.castShadow = true;
  node.receiveShadow = true;
  return node;
}

export function buildForklift(): ForkliftParts {
  const group = new THREE.Group();

  // ------------------------------------------------------------- body
  const chassis = part(new THREE.BoxGeometry(1.8, 0.56, 1.12), BODYWORK);
  chassis.position.set(-0.05, 0.46, 0);
  group.add(chassis);

  const counterweight = part(new THREE.BoxGeometry(0.85, 0.8, 1.06), BODYWORK);
  counterweight.position.set(-1.05, 0.6, 0);
  group.add(counterweight);

  const skirt = part(new THREE.BoxGeometry(2.5, 0.22, 1.14), DARK);
  skirt.position.set(-0.3, 0.2, 0);
  group.add(skirt);

  // ------------------------------------------------------- operator station
  const deck = part(new THREE.BoxGeometry(0.62, 0.08, 0.72), DARK);
  deck.position.set(-0.2, 0.78, 0);
  group.add(deck);

  const seat = part(new THREE.BoxGeometry(0.42, 0.12, 0.52), 0x23272d);
  seat.position.set(-0.5, 0.9, 0);
  group.add(seat);

  const seatBack = part(new THREE.BoxGeometry(0.12, 0.46, 0.52), 0x23272d);
  seatBack.position.set(-0.72, 1.14, 0);
  group.add(seatBack);

  const column = part(new THREE.CylinderGeometry(0.035, 0.035, 0.42, 10), DARK, true);
  column.rotation.z = 0.32;
  column.position.set(0.1, 1.03, 0);
  group.add(column);

  const wheel = part(new THREE.TorusGeometry(0.15, 0.028, 8, 20), 0x23272d);
  wheel.rotation.set(Math.PI / 2 - 0.32, 0, 0);
  wheel.position.set(0.17, 1.23, 0);
  group.add(wheel);

  // ------------------------------------------------------- overhead guard
  for (const x of [0.42, -0.86]) {
    for (const z of [-0.48, 0.48]) {
      const post = part(new THREE.BoxGeometry(0.06, 1.35, 0.06), DARK, true);
      post.position.set(x, 1.5, z);
      group.add(post);
    }
  }

  const roof = part(new THREE.BoxGeometry(1.5, 0.06, 1.12), DARK, true);
  roof.position.set(-0.22, 2.2, 0);
  group.add(roof);

  // rotating beacon
  const beacon = part(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 10), 0xe3b341);
  beacon.position.set(-0.22, 2.29, 0);
  group.add(beacon);

  // ---------------------------------------------------------------- mast
  for (const z of [-0.44, 0.44]) {
    const rail = part(new THREE.BoxGeometry(0.1, 2.35, 0.11), STEEL, true);
    rail.position.set(1.02, 1.18, z);
    group.add(rail);
  }

  const tiltRam = part(new THREE.CylinderGeometry(0.05, 0.05, 0.75, 10), STEEL, true);
  tiltRam.rotation.z = -0.55;
  tiltRam.position.set(0.68, 0.72, 0.36);
  group.add(tiltRam);

  // --------------------------------------------------------- fork carriage
  const carriage = new THREE.Group();
  carriage.position.set(1.06, FORK_LOW, 0);
  group.add(carriage);

  const backplate = part(new THREE.BoxGeometry(0.07, 0.78, 1.0), STEEL, true);
  backplate.position.set(0, 0.39, 0);
  carriage.add(backplate);

  for (const z of [-0.32, 0.32]) {
    const fork = part(new THREE.BoxGeometry(1.3, 0.045, 0.13), STEEL, true);
    fork.position.set(0.68, 0.025, z);
    carriage.add(fork);

    const heel = part(new THREE.BoxGeometry(0.05, 0.3, 0.13), STEEL, true);
    heel.position.set(0.04, 0.16, z);
    carriage.add(heel);
  }

  // -------------------------------------------------------------- wheels
  const front = new THREE.CylinderGeometry(0.3, 0.3, 0.22, 20);
  front.rotateX(Math.PI / 2);
  for (const z of [-0.52, 0.52]) {
    const tyre = part(front.clone(), RUBBER);
    tyre.position.set(0.62, 0.3, z);
    group.add(tyre);
  }
  front.dispose();

  const rear = new THREE.CylinderGeometry(0.24, 0.24, 0.18, 16);
  rear.rotateX(Math.PI / 2);
  for (const z of [-0.4, 0.4]) {
    const tyre = part(rear.clone(), RUBBER);
    tyre.position.set(-1.05, 0.24, z);
    group.add(tyre);
  }
  rear.dispose();

  return { group, carriage };
}

// ------------------------------------------------------------ choreography

export interface Keyframe {
  /** Normalised time within one load cycle */
  t: number;
  x: number;
  z: number;
  /** Yaw in radians — PI faces the dock, 0 faces into the warehouse */
  yaw: number;
  fork: number;
}

export interface Pose {
  x: number;
  z: number;
  yaw: number;
  fork: number;
  /** True once the forks are high enough to be carrying the pallet */
  carrying: boolean;
}

/**
 * One complete run: fetch a staged pallet, drive it out to the trailer, set it
 * down, reverse back.
 *
 * @param stagingX  where the pallet is waiting
 * @param stagingZ
 * @param targetX   where it has to end up, in world space
 * @param targetZ
 * @param homeX     where the truck waits between runs
 * @param homeZ
 */
export function loadCycle(
  stagingX: number,
  stagingZ: number,
  targetX: number,
  targetZ: number,
  homeX: number,
  homeZ: number,
): Keyframe[] {
  const facing = Math.PI; // pointing at the dock throughout
  const pickX = stagingX + FORK_OFFSET_X;
  const placeX = targetX + FORK_OFFSET_X;
  const doorX = 3.0; // lined up with the opening before going through

  return [
    { t: 0.0, x: homeX, z: homeZ, yaw: facing, fork: FORK_LOW },
    { t: 0.16, x: pickX, z: stagingZ, yaw: facing, fork: FORK_LOW },
    { t: 0.26, x: pickX, z: stagingZ, yaw: facing, fork: FORK_CARRY },
    { t: 0.44, x: doorX, z: targetZ, yaw: facing, fork: FORK_CARRY },
    { t: 0.64, x: placeX, z: targetZ, yaw: facing, fork: FORK_CARRY },
    { t: 0.74, x: placeX, z: targetZ, yaw: facing, fork: FORK_LOW },
    { t: 0.88, x: doorX, z: targetZ, yaw: facing, fork: FORK_LOW },
    { t: 1.0, x: homeX, z: homeZ, yaw: facing, fork: FORK_LOW },
  ];
}

/** Where the truck is, part way through a cycle. */
export function poseAt(frames: Keyframe[], t: number): Pose {
  const clamped = Math.min(1, Math.max(0, t));

  let a = frames[0];
  let b = frames[frames.length - 1];
  for (let i = 0; i < frames.length - 1; i += 1) {
    if (clamped >= frames[i].t && clamped <= frames[i + 1].t) {
      a = frames[i];
      b = frames[i + 1];
      break;
    }
  }

  const span = b.t - a.t;
  const raw = span > 0 ? (clamped - a.t) / span : 0;
  // ease each leg, so the truck does not start and stop dead
  const k = raw * raw * (3 - 2 * raw);

  return {
    x: a.x + (b.x - a.x) * k,
    z: a.z + (b.z - a.z) * k,
    yaw: a.yaw + (b.yaw - a.yaw) * k,
    fork: a.fork + (b.fork - a.fork) * k,
    // the pallet is on the forks from the moment they lift to the moment they drop
    carrying: clamped >= 0.26 && clamped < 0.74,
  };
}

/** The point where a carried pallet sits, given a pose. */
export function carriedPalletPosition(pose: Pose): { x: number; z: number; lift: number } {
  return {
    x: pose.x + Math.cos(pose.yaw) * FORK_OFFSET_X,
    z: pose.z - Math.sin(pose.yaw) * FORK_OFFSET_X,
    lift: pose.fork,
  };
}
