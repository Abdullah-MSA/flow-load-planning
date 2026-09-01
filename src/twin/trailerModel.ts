/**
 * The vehicle: a standard single-deck curtainsider semi-trailer and the
 * tractor unit coupled to it.
 *
 * Built in the trailer's own frame — x = 0 at the inside face of the
 * headboard, running to x = length at the rear doors; y = 0 on the load floor;
 * z = 0 on the centreline. Everything below the floor (chassis, bogie, landing
 * legs) hangs into negative y and reaches the yard, because the whole rig sits
 * one dock height up.
 *
 * The curtains are on. A trailer permanently open down one side is not a
 * trailer, it is a diagram of one — so the near-side curtain and the roof are
 * built into `body`, which is the group the cutaway slider clips. At cutaway 0
 * the vehicle is a closed box; sliding it peels the near side and the roof back
 * from the doors towards the headboard, which is what a cutaway drawing does.
 * The far curtain is never clipped, so the load always has something to stand
 * against instead of floating in the yard.
 */

import * as THREE from "three";

import { DOCK_HEIGHT } from "./scene";

export interface TrailerParts {
  group: THREE.Group;
  /** The skin the cutaway slider peels back: near curtain and roof */
  body: THREE.Group;
}

const STEEL = 0x0f2a52;
const DECK = 0xd8dde5;
const CHASSIS = 0x4a525e;
const RUBBER = 0x2b2f36;
const PAINT = 0xf3f4f6;
/** Flow's trailers are navy with red branding, not plain white curtains. */
const CURTAIN = 0x16376a;
/** the yellow side guards under a Flow trailer */
const SIDE_GUARD = 0xe0b520;
/** the tractor unit's cab */
const CAB = 0xd8232f;

function mesh(
  geometry: THREE.BufferGeometry,
  color: number,
  options: { metal?: boolean; opacity?: number } = {},
): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: options.metal ? 0.42 : 0.86,
    metalness: options.metal ? 0.45 : 0.05,
    transparent: options.opacity !== undefined,
    opacity: options.opacity ?? 1,
  });
  const node = new THREE.Mesh(geometry, material);
  node.castShadow = true;
  node.receiveShadow = true;
  return node;
}

/**
 * @param lengthM inner load length, nose to doors
 * @param widthM  inner load width
 * @param heightM inner load height
 */
export function buildTrailer(lengthM: number, widthM: number, heightM: number): TrailerParts {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const halfW = widthM / 2;
  const mid = lengthM / 2;

  // ------------------------------------------------------------- load floor
  const floor = mesh(new THREE.BoxGeometry(lengthM, 0.14, widthM + 0.14), DECK);
  floor.position.set(mid, -0.07, 0);
  floor.castShadow = false;
  group.add(floor);

  // ------------------------------------------------------------ side frames
  for (const side of [-1, 1]) {
    const rail = mesh(new THREE.BoxGeometry(lengthM, 0.22, 0.09), STEEL, { metal: true });
    rail.position.set(mid, 0.11, side * (halfW + 0.05));
    group.add(rail);

    const roofRail = mesh(new THREE.BoxGeometry(lengthM, 0.1, 0.08), STEEL, { metal: true });
    roofRail.position.set(mid, heightM, side * (halfW + 0.05));
    group.add(roofRail);
  }

  // ---------------------------------------------------------------- curtains
  // The far side is permanent; the near side is skin, and comes off with the
  // cutaway so the load can be seen from the yard.
  const curtainHeight = heightM - 0.28;

  const farCurtain = mesh(
    new THREE.BoxGeometry(lengthM, curtainHeight, 0.05),
    CURTAIN,
  );
  farCurtain.position.set(mid, 0.22 + curtainHeight / 2, -(halfW + 0.06));
  group.add(farCurtain);

  const nearCurtain = mesh(
    new THREE.BoxGeometry(lengthM, curtainHeight, 0.05),
    CURTAIN,
  );
  nearCurtain.position.set(mid, 0.22 + curtainHeight / 2, halfW + 0.06);
  body.add(nearCurtain);

  // tensioning straps down the near curtain, at the same pitch as the posts
  const strapBays = Math.max(4, Math.round(lengthM / 2.6));
  for (let i = 0; i < strapBays; i += 1) {
    const strap = mesh(
      new THREE.BoxGeometry(0.05, curtainHeight, 0.02),
      0xd3d9e0,
    );
    strap.position.set(
      (i + 0.5) * (lengthM / strapBays),
      0.22 + curtainHeight / 2,
      halfW + 0.09,
    );
    body.add(strap);
  }

  // roof sheet — skin, so a cutaway opens the trailer from above as well
  const roof = mesh(new THREE.BoxGeometry(lengthM, 0.05, widthM + 0.16), PAINT);
  roof.position.set(mid, heightM + 0.05, 0);
  body.add(roof);

  // curtain posts and roof bows, at the pitch a real trailer uses
  const bays = Math.max(4, Math.round(lengthM / 2.6));
  for (let i = 0; i <= bays; i += 1) {
    const x = (i * lengthM) / bays;

    for (const side of [-1, 1]) {
      const post = mesh(new THREE.BoxGeometry(0.07, heightM, 0.07), STEEL, { metal: true });
      post.position.set(x, heightM / 2, side * (halfW + 0.05));
      group.add(post);
    }

    const bow = mesh(new THREE.BoxGeometry(0.06, 0.06, widthM + 0.14), STEEL, { metal: true });
    bow.position.set(x, heightM, 0);
    group.add(bow);
  }

  // ---------------------------------------------------------------- ends
  const headboard = mesh(new THREE.BoxGeometry(0.09, heightM, widthM + 0.14), 0xc3cad4);
  headboard.position.set(-0.045, heightM / 2, 0);
  group.add(headboard);

  // rear frame around the door opening
  for (const side of [-1, 1]) {
    const pillar = mesh(new THREE.BoxGeometry(0.1, heightM, 0.12), STEEL, { metal: true });
    pillar.position.set(lengthM + 0.05, heightM / 2, side * (halfW + 0.06));
    group.add(pillar);
  }

  // rear doors, swung back against the sides the way they are at a dock
  for (const side of [-1, 1]) {
    const door = mesh(new THREE.BoxGeometry(0.06, heightM, widthM / 2), PAINT, {
      opacity: 0.92,
    });
    door.position.set(lengthM + widthM / 4 - 0.05, heightM / 2, side * (halfW + 0.22));
    door.rotation.y = (side * Math.PI) / 2.3;
    group.add(door);
  }

  // ------------------------------------------------------------- underside
  const beam = mesh(new THREE.BoxGeometry(lengthM, 0.3, widthM * 0.5), CHASSIS);
  beam.position.set(mid, -0.28, 0);
  group.add(beam);

  // kingpin plate, over the fifth wheel
  const plate = mesh(new THREE.BoxGeometry(1.6, 0.12, widthM * 0.82), CHASSIS);
  plate.position.set(1.2, -0.48, 0);
  group.add(plate);

  // rear bogie: three axles on twin wheels
  const wheelGeometry = new THREE.CylinderGeometry(0.52, 0.52, 0.3, 24);
  wheelGeometry.rotateX(Math.PI / 2);
  const wheelY = 0.52 - DOCK_HEIGHT;

  for (let axle = 0; axle < 3; axle += 1) {
    const x = lengthM - 1.4 - axle * 1.35;
    for (const side of [-1, 1]) {
      for (const twin of [0, 0.34]) {
        const wheel = mesh(wheelGeometry.clone(), RUBBER);
        wheel.position.set(x, wheelY, side * (halfW - 0.16 - twin));
        group.add(wheel);
      }
    }
  }
  wheelGeometry.dispose();

  // landing legs, down because the trailer is parked
  for (const side of [-1, 1]) {
    const leg = mesh(new THREE.BoxGeometry(0.14, DOCK_HEIGHT - 0.45, 0.14), CHASSIS);
    leg.position.set(2.9, -0.45 - (DOCK_HEIGHT - 0.45) / 2, side * (halfW - 0.4));
    group.add(leg);

    const foot = mesh(new THREE.BoxGeometry(0.3, 0.06, 0.24), CHASSIS);
    foot.position.set(2.9, -DOCK_HEIGHT + 0.03, side * (halfW - 0.4));
    group.add(foot);
  }

  // Side under-run guards. Yellow, because that is how the fleet runs and it
  // is the one flash of colour under the body line.
  for (const side of [-1, 1]) {
    for (const level of [-0.62, -0.82]) {
      const guard = mesh(new THREE.BoxGeometry(lengthM * 0.52, 0.07, 0.05), SIDE_GUARD);
      guard.position.set(mid + 0.6, level, side * (halfW - 0.02));
      group.add(guard);
    }
  }

  // mud flaps
  for (const side of [-1, 1]) {
    const flap = mesh(new THREE.BoxGeometry(0.04, 0.4, 0.5), RUBBER);
    flap.position.set(lengthM - 0.5, wheelY - 0.42, side * (halfW - 0.3));
    group.add(flap);
  }

  return { group, body };
}

/**
 * The tractor unit, coupled at the kingpin.
 *
 * Sits ahead of the trailer nose in the trailer's own frame, so it travels
 * with the rig wherever the rig is placed.
 */
export function buildTractor(widthM: number): THREE.Group {
  const group = new THREE.Group();
  const halfW = widthM / 2;
  const wheelY = 0.55 - DOCK_HEIGHT;

  // chassis rails running forward from the fifth wheel
  const rails = mesh(new THREE.BoxGeometry(4.6, 0.24, widthM * 0.6), CHASSIS);
  rails.position.set(-1.5, -0.62, 0);
  group.add(rails);

  // fifth wheel coupling
  const coupling = mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.1, 20), CHASSIS, {
    metal: true,
  });
  coupling.position.set(0.9, -0.52, 0);
  group.add(coupling);

  // sleeper cab
  const cab = mesh(new THREE.BoxGeometry(2.5, 2.25, widthM * 0.98), CAB);
  cab.position.set(-2.5, -0.5 + 2.25 / 2 - 0.12, 0);
  group.add(cab);

  // windscreen and grille, so it reads as the front of a truck
  const screen = mesh(new THREE.BoxGeometry(0.08, 0.85, widthM * 0.82), 0x2f4358, {
    metal: true,
  });
  screen.position.set(-3.72, 1.42, 0);
  group.add(screen);

  const grille = mesh(new THREE.BoxGeometry(0.1, 0.6, widthM * 0.86), 0x2b2f36);
  grille.position.set(-3.76, 0.4, 0);
  group.add(grille);

  const bumper = mesh(new THREE.BoxGeometry(0.22, 0.32, widthM * 0.98), 0x4b5563);
  bumper.position.set(-3.82, -0.02, 0);
  group.add(bumper);

  // exhaust stack
  const stack = mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.1, 12), 0x8b949e, {
    metal: true,
  });
  stack.position.set(-1.35, 0.85, halfW - 0.12);
  group.add(stack);

  // steer and drive axles
  const wheelGeometry = new THREE.CylinderGeometry(0.55, 0.55, 0.32, 24);
  wheelGeometry.rotateX(Math.PI / 2);
  for (const [x, twin] of [
    [-3.1, false],
    [0.35, true],
    [1.65, true],
  ] as Array<[number, boolean]>) {
    for (const side of [-1, 1]) {
      for (const offset of twin ? [0, 0.34] : [0]) {
        const wheel = mesh(wheelGeometry.clone(), RUBBER);
        wheel.position.set(x, wheelY, side * (halfW - 0.16 - offset));
        group.add(wheel);
      }
    }
  }
  wheelGeometry.dispose();

  return group;
}

/** A one-metre reference grid on the load floor. */
export function buildFloorGrid(lengthM: number, widthM: number): THREE.LineSegments {
  const points: number[] = [];
  const halfW = widthM / 2;

  for (let x = 0; x <= lengthM + 0.001; x += 1) {
    points.push(x, 0.002, -halfW, x, 0.002, halfW);
  }
  for (let z = -halfW; z <= halfW + 0.001; z += widthM / 2) {
    points.push(0, 0.002, z, lengthM, 0.002, z);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color: 0x9aa4b2, transparent: true, opacity: 0.32 }),
  );
}
