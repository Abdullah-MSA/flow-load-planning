/**
 * Dimension lines drawn inside the 3D scene, the way they appear on a
 * technical drawing: an arrowed line with tick marks and a floating label.
 */

import * as THREE from "three";

const LINE_COLOR = 0x4b5563;

/** A canvas-backed sprite, so text always faces the camera and stays crisp. */
export function makeLabel(text: string, color = "#174A7E", scale = 1): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const fontSize = 52;
  context.font = `700 ${fontSize}px Inter, sans-serif`;

  const padding = 22;
  const width = context.measureText(text).width + padding * 2;
  canvas.width = width;
  canvas.height = fontSize + padding * 2;

  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.roundRect(0, 0, canvas.width, canvas.height, 16);
  ctx.fill();
  ctx.strokeStyle = "rgba(23,74,126,0.18)";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = `700 ${fontSize}px Inter, sans-serif`;
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(text, padding, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;

  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }),
  );
  const unit = 0.0042 * scale;
  sprite.scale.set(canvas.width * unit, canvas.height * unit, 1);
  sprite.renderOrder = 10;
  return sprite;
}

/** A measured span between two points, with end ticks and a label. */
export function makeDimension(
  from: THREE.Vector3,
  to: THREE.Vector3,
  label: string,
  tickAxis: THREE.Vector3 = new THREE.Vector3(0, 1, 0),
): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.LineBasicMaterial({
    color: LINE_COLOR,
    transparent: true,
    opacity: 0.8,
  });

  const tick = tickAxis.clone().normalize().multiplyScalar(0.12);
  const points = [
    from,
    to,
    from.clone().sub(tick),
    from.clone().add(tick),
    to.clone().sub(tick),
    to.clone().add(tick),
  ];

  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  group.add(new THREE.LineSegments(geometry, material));

  const sprite = makeLabel(label);
  sprite.position.copy(from.clone().add(to).multiplyScalar(0.5)).add(tick.clone().multiplyScalar(2.4));
  group.add(sprite);

  return group;
}

/** Length, width and height callouts around the trailer body. */
export function buildTrailerDimensions(
  lengthM: number,
  widthM: number,
  heightM: number,
): THREE.Group {
  const group = new THREE.Group();
  const halfL = lengthM / 2;
  const halfW = widthM / 2;
  const offset = halfW + 0.75;

  group.add(
    makeDimension(
      new THREE.Vector3(-halfL, 0.02, offset),
      new THREE.Vector3(halfL, 0.02, offset),
      `${lengthM.toFixed(2)} m`,
      new THREE.Vector3(0, 0, 1),
    ),
  );

  group.add(
    makeDimension(
      new THREE.Vector3(halfL + 0.75, 0.02, -halfW),
      new THREE.Vector3(halfL + 0.75, 0.02, halfW),
      `${widthM.toFixed(2)} m`,
      new THREE.Vector3(1, 0, 0),
    ),
  );

  group.add(
    makeDimension(
      new THREE.Vector3(-halfL - 0.55, 0, -halfW),
      new THREE.Vector3(-halfL - 0.55, heightM, -halfW),
      `${heightM.toFixed(2)} m`,
      new THREE.Vector3(1, 0, 0),
    ),
  );

  return group;
}
