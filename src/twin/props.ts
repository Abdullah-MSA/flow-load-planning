/**
 * The fittings that make a warehouse read as a working one.
 *
 * A slab with pallets on it is a diagram. What tells you this is a building
 * people work in is everything around the pallets: racking with stock still in
 * it, columns holding the roof up, high-bay lights, painted walkways, bollards
 * where a forklift would otherwise hit something expensive, a fire point on the
 * wall, a hand pallet truck left where somebody finished with it.
 *
 * All of it is built here rather than in the two scenes, so the dock and the
 * staging view furnish themselves from the same kit and look like the same
 * building. Nothing in this module touches a canvas — the scene tests build
 * these in Node, where there is no DOM.
 *
 * Everything is built with its origin on the floor it stands on, so a caller
 * places it by setting y to that floor's height and nothing else.
 */

import * as THREE from "three";

/**
 * The palette of a Flow building, taken from the real one.
 *
 * The racking is red on galvanised uprights, not the blue-on-orange this
 * started as; the columns are bare concrete with a striped kerb rather than
 * painted steel; the fittings are the ones that actually hang in a distribution
 * centre — strip lights, a red sprinkler main, black-and-yellow door guards.
 */
export const COLORS = {
  concrete: 0xd9dde3,
  /** polished slab — lighter and cooler than raw concrete */
  floor: 0xdfe3e8,
  asphalt: 0x6f7681,
  wall: 0xe8ebef,
  steel: 0x174a7e,
  /** galvanised rack upright */
  rackPost: 0xa8b2bd,
  /** Flow red, the beam colour through the whole estate */
  rackBeam: 0xd0202f,
  safety: 0xe3b341,
  rubber: 0x2b2f36,
  paint: 0xf7f8fa,
  guard: 0xd8b02a,
  timber: 0xb98a52,
  carton: 0xc8a97e,
  /** stretch wrap — near white, the way a wrapped pallet actually looks */
  wrap: 0xeef1f4,
  fire: 0xc4322f,
  lamp: 0xfdf6e3,
  /** sprinkler main and its droppers */
  sprinkler: 0xb3202c,
  /** the navy of a Flow trailer */
  flowNavy: 0x16376a,
  flowRed: 0xe8112d,
  hiVis: 0xd6e548,
  skin: 0xc98d63,
} as const;

export function surface(
  geometry: THREE.BufferGeometry,
  color: number,
  options: { metal?: boolean; cast?: boolean; opacity?: number } = {},
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color,
      roughness: options.metal ? 0.45 : 0.9,
      metalness: options.metal ? 0.4 : 0.03,
      transparent: options.opacity !== undefined,
      opacity: options.opacity ?? 1,
    }),
  );
  mesh.castShadow = options.cast ?? true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * A strip of floor paint, laid just above the slab so it never z-fights.
 *
 * Unlit on purpose: paint on a concrete floor does not pick up a highlight,
 * and a lit material makes markings crawl as the camera moves.
 */
export function stripe(
  lengthX: number,
  lengthZ: number,
  x: number,
  z: number,
  y: number,
  color: number,
  opacity = 1,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(lengthX, lengthZ),
    new THREE.MeshBasicMaterial({
      color,
      transparent: opacity < 1,
      opacity,
      toneMapped: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y + 0.004, z);
  return mesh;
}

/** A pedestrian walkway: a green field with a white line down each edge. */
export function walkway(
  lengthX: number,
  widthZ: number,
  x: number,
  z: number,
  y: number,
): THREE.Group {
  const group = new THREE.Group();
  group.add(stripe(lengthX, widthZ, x, z, y, 0x2f6d4f, 0.26));
  for (const side of [-1, 1]) {
    group.add(stripe(lengthX, 0.09, x, z + (side * widthZ) / 2, y, COLORS.paint, 0.9));
  }
  return group;
}

/** A hatched keep-clear band — the diagonal stripes along a dock edge. */
export function hatchedBand(
  x: number,
  z: number,
  lengthZ: number,
  y: number,
  count = 26,
): THREE.Group {
  const group = new THREE.Group();
  for (let i = 0; i < count; i += 1) {
    const offset = -lengthZ / 2 + (i * lengthZ) / (count - 1);
    const hatch = stripe(1.5, 0.16, x, z + offset, y, COLORS.safety, 0.85);
    hatch.rotation.z = Math.PI / 5;
    group.add(hatch);
  }
  return group;
}

/**
 * A stored pallet: timber deck, blocks, and a wrapped load on top.
 *
 * Deliberately plainer than the shipment pallets — this is background stock,
 * and it must not compete with the pallets the plan is about.
 */
export function storedPallet(heightM = 1.1, alongM = 1.2, acrossM = 0.8): THREE.Group {
  const group = new THREE.Group();

  const deck = surface(new THREE.BoxGeometry(alongM, 0.09, acrossM), COLORS.timber);
  deck.position.y = 0.1;
  group.add(deck);

  for (const dx of [-alongM / 2 + 0.1, 0, alongM / 2 - 0.1]) {
    const block = surface(new THREE.BoxGeometry(0.16, 0.1, acrossM), COLORS.timber);
    block.position.set(dx, 0.05, 0);
    group.add(block);
  }

  const load = surface(
    new THREE.BoxGeometry(alongM - 0.08, heightM - 0.16, acrossM - 0.06),
    COLORS.carton,
  );
  load.position.y = 0.15 + (heightM - 0.16) / 2;
  group.add(load);

  // stretch wrap catches the light differently from the cartons under it
  const wrap = surface(
    new THREE.BoxGeometry(alongM - 0.04, (heightM - 0.16) * 0.55, acrossM - 0.02),
    COLORS.wrap,
    { opacity: 0.35, cast: false },
  );
  wrap.position.y = 0.15 + (heightM - 0.16) * 0.4;
  group.add(wrap);

  return group;
}

export interface RackOptions {
  /** How many storage levels above the floor */
  levels?: number;
  bayWidthM?: number;
  depthM?: number;
  /** 0-1 — how much of the racking still has stock in it */
  fill?: number;
  /** Deterministic variation, so a rack looks the same on every render */
  seed?: number;
}

/**
 * One bay of adjustable pallet racking, with stock on the beams.
 *
 * Racking is what makes a building read as a warehouse rather than a shed, and
 * a rack with nothing in it reads as a warehouse that has closed down. The fill
 * pattern is derived from the seed so a bay never flickers between frames.
 */
export function rackBay(options: RackOptions = {}): THREE.Group {
  const {
    levels = 3,
    bayWidthM = 3.4,
    depthM = 1.1,
    fill = 0.7,
    seed = 1,
  } = options;

  const group = new THREE.Group();
  const levelHeights = Array.from({ length: levels }, (_, i) => 1.5 + i * 1.5);
  const topM = levelHeights[levels - 1] + 0.6;

  for (const dx of [-bayWidthM / 2, bayWidthM / 2]) {
    const post = surface(new THREE.BoxGeometry(0.12, topM, 0.12), COLORS.rackPost, {
      metal: true,
    });
    post.position.set(dx, topM / 2, 0);
    group.add(post);

    // diagonal bracing between the two frames of the upright
    for (const dz of [-depthM / 2 + 0.1, depthM / 2 - 0.1]) {
      const foot = surface(new THREE.BoxGeometry(0.12, 0.1, 0.1), COLORS.rackPost, {
        metal: true,
      });
      foot.position.set(dx, 0.05, dz);
      group.add(foot);
    }
  }

  levelHeights.forEach((level, index) => {
    for (const dz of [-depthM / 2 + 0.08, depthM / 2 - 0.08]) {
      const beam = surface(new THREE.BoxGeometry(bayWidthM, 0.1, 0.09), COLORS.rackBeam, {
        metal: true,
      });
      beam.position.set(0, level, dz);
      group.add(beam);
    }

    // two pallet spaces per beam level, filled from a stable pseudo-random draw
    for (const slot of [-1, 1]) {
      const draw = Math.abs(Math.sin((seed + index * 3.1 + slot * 1.7) * 12.9898)) % 1;
      if (draw > fill) continue;

      const unit = storedPallet(0.95 + draw * 0.35);
      unit.position.set((slot * bayWidthM) / 4, level + 0.06, 0);
      group.add(unit);
    }
  });

  return group;
}

/** A structural column — a steel section on a concrete base. */
export function column(heightM: number): THREE.Group {
  const group = new THREE.Group();

  const shaft = surface(new THREE.BoxGeometry(0.26, heightM, 0.26), COLORS.steel, {
    metal: true,
  });
  shaft.position.y = heightM / 2;
  group.add(shaft);

  // protective kerb round the base, painted so it is seen from a cab
  const kerb = surface(new THREE.BoxGeometry(0.46, 0.32, 0.46), COLORS.guard);
  kerb.position.y = 0.16;
  group.add(kerb);

  return group;
}

/**
 * A high-bay light: the fitting, and a bright face under it.
 *
 * The face is unlit so it reads as switched on from any angle without paying
 * for a real light source per fixture.
 */
export function highBayLight(): THREE.Group {
  const group = new THREE.Group();

  const body = surface(new THREE.CylinderGeometry(0.24, 0.34, 0.2, 14), 0x9aa4b2, {
    metal: true,
  });
  group.add(body);

  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.3, 18),
    new THREE.MeshBasicMaterial({ color: COLORS.lamp, toneMapped: false }),
  );
  lens.rotation.x = Math.PI / 2;
  lens.position.y = -0.101;
  group.add(lens);

  const stem = surface(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8), 0x6b7280, {
    metal: true,
  });
  stem.position.y = 0.35;
  group.add(stem);

  return group;
}

/** A safety bollard: yellow post, black band, concrete foot. */
export function bollard(heightM = 1.05): THREE.Group {
  const group = new THREE.Group();

  const post = surface(new THREE.CylinderGeometry(0.09, 0.09, heightM, 12), COLORS.guard);
  post.position.y = heightM / 2;
  group.add(post);

  const band = surface(
    new THREE.CylinderGeometry(0.095, 0.095, 0.14, 12),
    COLORS.rubber,
    { cast: false },
  );
  band.position.y = heightM - 0.22;
  group.add(band);

  const base = surface(new THREE.CylinderGeometry(0.17, 0.19, 0.08, 12), COLORS.concrete);
  base.position.y = 0.04;
  group.add(base);

  return group;
}

/** A run of guard rail, protecting racking or a walkway. */
export function guardRail(lengthM: number): THREE.Group {
  const group = new THREE.Group();

  for (const level of [0.32, 0.72]) {
    const rail = surface(new THREE.BoxGeometry(lengthM, 0.11, 0.06), COLORS.guard);
    rail.position.y = level;
    group.add(rail);
  }

  const posts = Math.max(2, Math.round(lengthM / 1.6) + 1);
  for (let i = 0; i < posts; i += 1) {
    const post = surface(new THREE.BoxGeometry(0.09, 0.85, 0.09), COLORS.guard);
    post.position.set(-lengthM / 2 + (i * lengthM) / (posts - 1), 0.42, 0);
    group.add(post);
  }

  return group;
}

/** Wall-mounted fire point: backboard, extinguishers, and a sign panel. */
export function firePoint(): THREE.Group {
  const group = new THREE.Group();

  const board = surface(new THREE.BoxGeometry(0.06, 0.9, 0.8), COLORS.fire, { cast: false });
  board.position.y = 0.75;
  group.add(board);

  for (const dz of [-0.2, 0.2]) {
    const bottle = surface(
      new THREE.CylinderGeometry(0.09, 0.09, 0.55, 12),
      COLORS.fire,
    );
    bottle.position.set(0.12, 0.6, dz);
    group.add(bottle);

    const neck = surface(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 8), 0x3b4149, {
      metal: true,
    });
    neck.position.set(0.12, 0.93, dz);
    group.add(neck);
  }

  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.3),
    new THREE.MeshBasicMaterial({ color: COLORS.fire, toneMapped: false }),
  );
  sign.rotation.y = -Math.PI / 2;
  sign.position.set(-0.032, 1.55, 0);
  group.add(sign);

  return group;
}

/**
 * A hanging bay sign — the plates that tell a driver which aisle they are in.
 *
 * No lettering: text on a plate this size is unreadable at any camera distance
 * the twin uses, and a canvas texture per sign is a cost with nothing to show
 * for it.
 */
export function baySign(color = COLORS.steel): THREE.Group {
  const group = new THREE.Group();

  const plate = surface(new THREE.BoxGeometry(0.05, 0.42, 1.1), color, { cast: false });
  group.add(plate);

  for (const dz of [-0.4, 0.4]) {
    const chain = surface(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6), 0x6b7280, {
      metal: true,
    });
    chain.position.set(0, 0.46, dz);
    group.add(chain);
  }

  return group;
}

/** A hand pallet truck, parked. Built facing +X, origin on the floor. */
export function palletTruck(): THREE.Group {
  const group = new THREE.Group();

  for (const dz of [-0.28, 0.28]) {
    const fork = surface(new THREE.BoxGeometry(1.15, 0.07, 0.16), 0x8b949e, { metal: true });
    fork.position.set(0.45, 0.09, dz);
    group.add(fork);

    const roller = surface(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 10), COLORS.rubber);
    roller.rotation.x = Math.PI / 2;
    roller.position.set(0.95, 0.06, dz);
    group.add(roller);
  }

  const body = surface(new THREE.BoxGeometry(0.34, 0.26, 0.66), COLORS.rackPost, {
    metal: true,
  });
  body.position.set(-0.2, 0.16, 0);
  group.add(body);

  const handle = surface(new THREE.CylinderGeometry(0.035, 0.035, 1.0, 10), 0x3b4149, {
    metal: true,
  });
  handle.rotation.z = 0.34;
  handle.position.set(-0.42, 0.62, 0);
  group.add(handle);

  const grip = surface(new THREE.BoxGeometry(0.1, 0.1, 0.42), COLORS.rubber);
  grip.position.set(-0.6, 1.05, 0);
  group.add(grip);

  for (const dz of [-0.24, 0.24]) {
    const wheel = surface(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 12), COLORS.rubber);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(-0.24, 0.13, dz);
    group.add(wheel);
  }

  return group;
}

/** A stack of empty pallets, the kind that lives beside every dock. */
export function palletStack(count = 8): THREE.Group {
  const group = new THREE.Group();

  for (let i = 0; i < count; i += 1) {
    const deck = surface(new THREE.BoxGeometry(1.2, 0.055, 0.8), COLORS.timber);
    deck.position.y = 0.1 + i * 0.145;
    group.add(deck);

    for (const dx of [-0.5, 0, 0.5]) {
      const block = surface(new THREE.BoxGeometry(0.14, 0.09, 0.8), COLORS.timber);
      block.position.set(dx, 0.045 + i * 0.145, 0);
      group.add(block);
    }
  }

  return group;
}

/** A traffic cone — what a yard uses to close a bay or mark a spill. */
export function trafficCone(heightM = 0.62): THREE.Group {
  const group = new THREE.Group();

  const base = surface(new THREE.BoxGeometry(0.34, 0.05, 0.34), 0x2b2f36);
  base.position.y = 0.025;
  group.add(base);

  const body = surface(
    new THREE.ConeGeometry(0.15, heightM, 14),
    0xe2622a,
  );
  body.position.y = heightM / 2 + 0.04;
  group.add(body);

  // the reflective collar
  const collar = surface(
    new THREE.CylinderGeometry(0.107, 0.12, 0.1, 14),
    COLORS.paint,
    { cast: false },
  );
  collar.position.y = heightM * 0.58;
  group.add(collar);

  return group;
}

/**
 * A yard lamp on a column.
 *
 * The head is unlit geometry with a bright face, like the high bays inside —
 * a real light per lamp buys nothing at this camera distance and costs a draw
 * call each.
 */
export function yardLamp(heightM = 7.5): THREE.Group {
  const group = new THREE.Group();

  const column = surface(
    new THREE.CylinderGeometry(0.11, 0.16, heightM, 12),
    0x8b949e,
    { metal: true },
  );
  column.position.y = heightM / 2;
  group.add(column);

  const base = surface(new THREE.CylinderGeometry(0.3, 0.34, 0.35, 12), COLORS.concrete);
  base.position.y = 0.17;
  group.add(base);

  const arm = surface(new THREE.BoxGeometry(1.15, 0.09, 0.09), 0x8b949e, { metal: true });
  arm.position.set(0.55, heightM - 0.12, 0);
  group.add(arm);

  const head = surface(new THREE.BoxGeometry(0.7, 0.16, 0.42), 0x6b7280, { metal: true });
  head.position.set(1.05, heightM - 0.24, 0);
  group.add(head);

  const lens = new THREE.Mesh(
    new THREE.PlaneGeometry(0.6, 0.34),
    new THREE.MeshBasicMaterial({ color: COLORS.lamp, toneMapped: false }),
  );
  lens.rotation.x = Math.PI / 2;
  lens.position.set(1.05, heightM - 0.33, 0);
  group.add(lens);

  return group;
}

/**
 * A linear strip light.
 *
 * What a modern DC actually runs: continuous runs of LED battens, not the
 * round high bays this scene started with. They read as lines across the roof
 * rather than dots, which is most of why a real warehouse ceiling looks the
 * way it does.
 */
export function stripLight(lengthM = 2.4): THREE.Group {
  const group = new THREE.Group();

  const body = surface(new THREE.BoxGeometry(lengthM, 0.09, 0.16), 0xdfe3e8, { cast: false });
  group.add(body);

  const lens = new THREE.Mesh(
    new THREE.PlaneGeometry(lengthM - 0.08, 0.12),
    new THREE.MeshBasicMaterial({ color: COLORS.lamp, toneMapped: false }),
  );
  lens.rotation.x = Math.PI / 2;
  lens.position.y = -0.048;
  group.add(lens);

  for (const dx of [-lengthM / 2 + 0.2, lengthM / 2 - 0.2]) {
    const rod = surface(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 6), 0x9aa4b2, {
      metal: true,
      cast: false,
    });
    rod.position.set(dx, 0.25, 0);
    group.add(rod);
  }

  return group;
}

/**
 * The sprinkler main, with droppers.
 *
 * Red pipe under the roof is the single most recognisable thing about the
 * ceiling of a warehouse, and it costs two cylinders per bay.
 */
export function sprinklerRun(lengthM: number, drops = 8): THREE.Group {
  const group = new THREE.Group();

  const main = surface(
    new THREE.CylinderGeometry(0.05, 0.05, lengthM, 10),
    COLORS.sprinkler,
    { cast: false },
  );
  main.rotation.z = Math.PI / 2;
  group.add(main);

  for (let i = 0; i < drops; i += 1) {
    const x = -lengthM / 2 + ((i + 0.5) * lengthM) / drops;

    const drop = surface(
      new THREE.CylinderGeometry(0.02, 0.02, 0.22, 6),
      COLORS.sprinkler,
      { cast: false },
    );
    drop.position.set(x, -0.11, 0);
    group.add(drop);

    const head = surface(new THREE.ConeGeometry(0.05, 0.08, 8), 0xb9c0c9, {
      metal: true,
      cast: false,
    });
    head.position.set(x, -0.25, 0);
    group.add(head);
  }

  return group;
}

/**
 * A structural column as a DC actually has one: bare concrete, with a
 * black-and-yellow striped kerb round the bottom where forklifts pass.
 */
export function guardedColumn(heightM: number): THREE.Group {
  const group = new THREE.Group();

  const shaft = surface(new THREE.BoxGeometry(0.44, heightM, 0.44), 0xc9ced5);
  shaft.position.y = heightM / 2;
  group.add(shaft);

  // the hazard stripes, as alternating blocks round the base
  const bandY = 0.55;
  for (let i = 0; i < 6; i += 1) {
    const band = surface(
      new THREE.BoxGeometry(0.47, bandY / 6, 0.47),
      i % 2 ? COLORS.rubber : COLORS.guard,
      { cast: false },
    );
    band.position.y = (i + 0.5) * (bandY / 6);
    group.add(band);
  }

  return group;
}

/**
 * The traffic light beside a dock door.
 *
 * Red means the trailer is chocked and the bay is being worked; it is the
 * detail that says a dock is in use rather than just built.
 */
export function dockLight(red = true): THREE.Group {
  const group = new THREE.Group();

  const box = surface(new THREE.BoxGeometry(0.14, 0.62, 0.24), 0x2b2f36, { cast: false });
  group.add(box);

  for (const [i, on] of [[0, red], [1, !red]] as Array<[number, boolean]>) {
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.075, 12),
      new THREE.MeshBasicMaterial({
        color: on ? (i === 0 ? 0xff2d2d : 0x2fbf5f) : 0x3a3f47,
        toneMapped: false,
      }),
    );
    lens.rotation.y = -Math.PI / 2;
    lens.position.set(-0.075, 0.15 - i * 0.3, 0);
    group.add(lens);
  }

  return group;
}

/** A black-and-yellow striped guard post, the kind flanking every dock door. */
export function stripedGuard(heightM = 2.6): THREE.Group {
  const group = new THREE.Group();
  const bands = Math.round(heightM / 0.32);

  for (let i = 0; i < bands; i += 1) {
    const band = surface(
      new THREE.BoxGeometry(0.16, heightM / bands, 0.16),
      i % 2 ? COLORS.rubber : COLORS.guard,
    );
    band.position.y = (i + 0.5) * (heightM / bands);
    group.add(band);
  }

  return group;
}

/**
 * A worker, in the hi-vis a Flow floor runs in.
 *
 * Blocky on purpose: a figure detailed enough to look at is a figure detailed
 * enough to look wrong, and at the distance the twin is watched from what
 * registers is a person-shaped thing in a yellow vest standing where people
 * stand.
 */
export function worker(): THREE.Group {
  const group = new THREE.Group();

  const legs = surface(new THREE.BoxGeometry(0.34, 0.82, 0.24), 0x2f3a4a);
  legs.position.y = 0.41;
  group.add(legs);

  const vest = surface(new THREE.BoxGeometry(0.44, 0.6, 0.28), COLORS.hiVis);
  vest.position.y = 1.12;
  group.add(vest);

  // the reflective band across the back
  const band = surface(new THREE.BoxGeometry(0.45, 0.07, 0.29), COLORS.paint, { cast: false });
  band.position.y = 1.08;
  group.add(band);

  for (const dz of [-0.28, 0.28]) {
    const arm = surface(new THREE.BoxGeometry(0.13, 0.52, 0.13), COLORS.flowRed);
    arm.position.set(0, 1.14, dz);
    group.add(arm);
  }

  const head = surface(new THREE.BoxGeometry(0.2, 0.22, 0.2), COLORS.skin);
  head.position.y = 1.53;
  group.add(head);

  const helmet = surface(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), COLORS.paint);
  helmet.position.y = 1.63;
  group.add(helmet);

  return group;
}
