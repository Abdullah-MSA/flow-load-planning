/**
 * The trailer itself: chassis, bogie, curtain posts, roof rails, headboard and
 * rear doors. Drawn as a cutaway so the load stays visible from every angle.
 */

import * as THREE from "three";

export const INNER_HEIGHT = 2.7; // metres of usable height

export interface TrailerParts {
  group: THREE.Group;
  floor: THREE.Mesh;
}

const STEEL = 0x174a7e;
const DECK = 0xd8dde5;
const CHASSIS = 0x5b6472;
const RUBBER = 0x2b2f36;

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

export function buildTrailer(lengthM: number, widthM: number): TrailerParts {
  const group = new THREE.Group();
  const halfL = lengthM / 2;
  const halfW = widthM / 2;

  // ------------------------------------------------------------- deck
  const floor = mesh(new THREE.BoxGeometry(lengthM, 0.14, widthM + 0.14), DECK);
  floor.position.y = -0.07;
  floor.castShadow = false;
  group.add(floor);

  // side rails
  for (const side of [-1, 1]) {
    const rail = mesh(new THREE.BoxGeometry(lengthM, 0.22, 0.09), STEEL, { metal: true });
    rail.position.set(0, 0.11, side * (halfW + 0.05));
    group.add(rail);

    const roofRail = mesh(new THREE.BoxGeometry(lengthM, 0.1, 0.08), STEEL, { metal: true });
    roofRail.position.set(0, INNER_HEIGHT, side * (halfW + 0.05));
    group.add(roofRail);
  }

  // curtain posts every five slots
  const postCount = Math.floor(lengthM / 5);
  for (let i = 0; i <= postCount; i += 1) {
    const x = -halfL + (i * lengthM) / postCount;
    for (const side of [-1, 1]) {
      const post = mesh(new THREE.BoxGeometry(0.07, INNER_HEIGHT, 0.07), STEEL, {
        metal: true,
      });
      post.position.set(x, INNER_HEIGHT / 2, side * (halfW + 0.05));
      group.add(post);
    }
  }

  // roof bows
  for (let i = 0; i <= postCount; i += 1) {
    const bow = mesh(new THREE.BoxGeometry(0.06, 0.06, widthM + 0.14), STEEL, {
      metal: true,
    });
    bow.position.set(-halfL + (i * lengthM) / postCount, INNER_HEIGHT, 0);
    group.add(bow);
  }

  // ------------------------------------------------------- headboard
  const headboard = mesh(
    new THREE.BoxGeometry(0.09, INNER_HEIGHT, widthM + 0.14),
    0xc3cad4,
  );
  headboard.position.set(-halfL - 0.04, INNER_HEIGHT / 2, 0);
  group.add(headboard);

  // ------------------------------------------------- rear doors, open
  for (const side of [-1, 1]) {
    const door = mesh(new THREE.BoxGeometry(0.06, INNER_HEIGHT, widthM / 2), 0xe3e7ec, {
      opacity: 0.9,
    });
    door.position.set(halfL + widthM / 4 - 0.1, INNER_HEIGHT / 2, side * (halfW + 0.2));
    door.rotation.y = (side * Math.PI) / 2.4;
    group.add(door);
  }

  // ---------------------------------------------------------- chassis
  const beam = mesh(new THREE.BoxGeometry(lengthM, 0.3, widthM * 0.5), CHASSIS);
  beam.position.y = -0.28;
  group.add(beam);

  // king pin plate at the nose
  const plate = mesh(new THREE.BoxGeometry(1.4, 0.12, widthM * 0.8), CHASSIS);
  plate.position.set(-halfL + 1.2, -0.48, 0);
  group.add(plate);

  // rear bogie: three axles, twin wheels
  const wheelGeometry = new THREE.CylinderGeometry(0.52, 0.52, 0.3, 22);
  wheelGeometry.rotateX(Math.PI / 2);
  for (let axle = 0; axle < 3; axle += 1) {
    const x = halfL - 1.3 - axle * 1.35;
    for (const side of [-1, 1]) {
      for (const twin of [0, 0.34]) {
        const wheel = mesh(wheelGeometry.clone(), RUBBER);
        wheel.position.set(x, -0.52, side * (halfW - 0.15 - twin));
        group.add(wheel);
      }
    }
  }

  // landing legs
  for (const side of [-1, 1]) {
    const leg = mesh(new THREE.BoxGeometry(0.12, 0.7, 0.12), CHASSIS);
    leg.position.set(-halfL + 2.6, -0.75, side * (halfW - 0.35));
    group.add(leg);
  }

  // mud flaps
  for (const side of [-1, 1]) {
    const flap = mesh(new THREE.BoxGeometry(0.04, 0.4, 0.5), RUBBER);
    flap.position.set(halfL - 0.4, -0.85, side * (halfW - 0.3));
    group.add(flap);
  }

  return { group, floor };
}

/** A 1 m reference grid on the trailer floor. */
export function buildFloorGrid(lengthM: number, widthM: number): THREE.LineSegments {
  const points: number[] = [];
  const halfL = lengthM / 2;
  const halfW = widthM / 2;

  for (let x = -halfL; x <= halfL + 0.001; x += 1) {
    points.push(x, 0.002, -halfW, x, 0.002, halfW);
  }
  for (let z = -halfW; z <= halfW + 0.001; z += 1.2) {
    points.push(-halfL, 0.002, z, halfL, 0.002, z);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color: 0x9aa4b2, transparent: true, opacity: 0.35 }),
  );
}
