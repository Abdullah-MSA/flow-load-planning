import type { PlacedPallet, Truck } from "../data/types";

interface Props {
  truck: Truck;
  placed: PlacedPallet[];
  /** Only pallets loaded up to this sequence number are drawn */
  visibleUpTo?: number;
  selectedPalletId?: string | null;
  /** The pallet or order the dock should handle next — outlined, not filled */
  highlightOrderId?: string | null;
  highlightPalletId?: string | null;
  /** Colour pallets by weight instead of by order */
  colorBy?: "order" | "weight";
  /** Draw dimension lines, position codes and the scale bar */
  showDimensions?: boolean;
  onSelect?: (palletId: string) => void;
}

/** Millimetres to drawing units */
const SCALE = 0.062;

/** Light-to-dark ramp for the weight overlay */
const WEIGHT_RAMP = ["#DCE7F2", "#A9C3DC", "#6E97C0", "#35699E", "#174A7E"];

function weightColor(weight: number, min: number, max: number): string {
  if (max <= min) return WEIGHT_RAMP[2];
  const ratio = (weight - min) / (max - min);
  return WEIGHT_RAMP[Math.min(WEIGHT_RAMP.length - 1, Math.floor(ratio * WEIGHT_RAMP.length))];
}

/**
 * Plan view of the trailer, drawn to scale.
 *
 * The nose is on the left and the doors on the right, and every pallet is drawn
 * at the footprint it actually occupies — so an American pallet is visibly
 * wider and shallower than a Euro pallet standing next to it, and the empty
 * floor at the door is the real empty floor, not a rounding.
 */
export default function TopView({
  truck,
  placed,
  visibleUpTo = Number.MAX_SAFE_INTEGER,
  selectedPalletId,
  highlightOrderId,
  highlightPalletId,
  colorBy = "order",
  showDimensions = false,
  onSelect,
}: Props) {
  const bodyW = truck.innerLengthMm * SCALE;
  const bodyH = truck.innerWidthMm * SCALE;

  const padLeft = 58;
  const padTop = showDimensions ? 40 : 20;
  const width = padLeft + bodyW + 40;
  const height = padTop + bodyH + (showDimensions ? 54 : 26);

  /** Pallet centre in millimetres to a drawing coordinate */
  const px = (xMm: number) => padLeft + xMm * SCALE;
  const py = (yMm: number) => padTop + (yMm + truck.innerWidthMm / 2) * SCALE;

  const weights = placed.map((item) => item.pallet.weightKg);
  const minWeight = Math.min(...weights, 0);
  const maxWeight = Math.max(...weights, 1);

  const lengthM = (truck.innerLengthMm / 1000).toFixed(2);
  const widthM = (truck.innerWidthMm / 1000).toFixed(2);

  const usedMm = placed.reduce(
    (max, item) => Math.max(max, item.position.xCenterMm + item.position.depthMm / 2),
    0,
  );

  return (
    <svg
      className="topview"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Plan view of ${truck.id}`}
    >
      <defs>
        <filter id="cellShadow" x="-30%" y="-30%" width="170%" height="170%">
          <feDropShadow dx="0" dy="0.5" stdDeviation="0.6" floodOpacity="0.25" />
        </filter>
      </defs>

      {/* ------------------------------------------------------------ cab */}
      <path
        d={`M ${padLeft - 42} ${padTop + 3}
            h 28 a 4 4 0 0 1 4 4 v ${bodyH - 14} a 4 4 0 0 1 -4 4 h -28 z`}
        fill="#e5e7eb"
        stroke="#9aa4b2"
        strokeWidth="1"
      />
      <text
        x={padLeft - 28}
        y={padTop + bodyH / 2 + 2.6}
        textAnchor="middle"
        fontSize="6.5"
        fill="#6b7280"
        fontWeight="700"
      >
        CAB
      </text>

      {/* -------------------------------------------------------- trailer */}
      <rect
        x={padLeft - 3}
        y={padTop - 3}
        width={bodyW + 6}
        height={bodyH + 6}
        rx="3"
        fill="#ffffff"
        stroke="#174a7e"
        strokeWidth="1.6"
      />
      <rect
        x={padLeft}
        y={padTop}
        width={bodyW}
        height={bodyH}
        fill="#fafbfc"
        stroke="#e5e7eb"
        strokeWidth="0.5"
      />

      {/* floor still free behind the last row */}
      {usedMm > 0 && usedMm < truck.innerLengthMm && (
        <rect
          x={px(usedMm)}
          y={padTop}
          width={(truck.innerLengthMm - usedMm) * SCALE}
          height={bodyH}
          fill="#f3f4f6"
          stroke="#e5e7eb"
          strokeWidth="0.4"
          strokeDasharray="2 1.6"
        />
      )}

      {/* ------------------------------------------------------- pallets */}
      {placed.map((item) => {
        if (item.loadingSequence > visibleUpTo) return null;

        const selected = item.pallet.id === selectedPalletId;
        const isNext = item.pallet.id === highlightPalletId;
        const inOrder = item.order.id === highlightOrderId;
        const dim = Boolean(selectedPalletId) && !selected && !inOrder;

        const fill =
          colorBy === "weight"
            ? weightColor(item.pallet.weightKg, minWeight, maxWeight)
            : item.order.color;

        // a pallet carried above another is drawn smaller, inside the one below it
        const upper = item.position.level === 2 ? 0.62 : 1;
        const w = item.position.depthMm * SCALE * upper;
        const h = item.position.acrossMm * SCALE * upper;
        const x = px(item.position.xCenterMm) - w / 2;
        const y = py(item.position.yCenterMm) - h / 2;

        return (
          <g
            key={item.pallet.id}
            className={`topview__pallet${onSelect ? " topview__pallet--clickable" : ""}`}
            onClick={onSelect ? () => onSelect(item.pallet.id) : undefined}
            opacity={dim ? 0.5 : 1}
          >
            <rect x={x} y={y} width={w} height={h} rx="1.2" fill={fill} filter="url(#cellShadow)" />

            {/* deck boards, so a block reads as a pallet */}
            <g opacity="0.3">
              {[0.24, 0.5, 0.76].map((t) => (
                <line
                  key={t}
                  x1={x + w * 0.08}
                  y1={y + h * t}
                  x2={x + w * 0.92}
                  y2={y + h * t}
                  stroke="#ffffff"
                  strokeWidth="0.6"
                />
              ))}
            </g>

            {/* fork entry openings on the door-facing edge */}
            <g opacity="0.18">
              {[0.3, 0.62].map((t) => (
                <rect
                  key={t}
                  x={x + w * 0.15}
                  y={y + h * t}
                  width={w * 0.7}
                  height={h * 0.1}
                  fill="#000000"
                  rx="0.5"
                />
              ))}
            </g>

            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              rx="1.2"
              fill="none"
              stroke={
                selected || isNext ? "#111827" : inOrder ? "#f43f46" : upper < 1 ? "#111827" : "#ffffff"
              }
              strokeWidth={selected || isNext || inOrder ? 1.6 : 0.6}
              strokeDasharray={isNext && !selected ? "3 2" : undefined}
            />

            {w > 16 && (
              <text
                x={x + w / 2}
                y={y + h / 2 + 2.2}
                textAnchor="middle"
                fontSize="6"
                fontWeight="700"
                fill="#ffffff"
                opacity="0.94"
                pointerEvents="none"
              >
                {item.pallet.id}
              </text>
            )}

            {/* One text node: an SVG title with several children is rendered
                as markup by the browser rather than shown as a tooltip. */}
            <title>
              {`${item.pallet.id} · ${item.order.id} · ${item.position.code} · ` +
                `${item.pallet.footprintMm.lengthMm}×${item.pallet.footprintMm.widthMm}×` +
                `${item.pallet.heightMm} mm · ${item.pallet.weightKg} kg`}
            </title>
          </g>
        );
      })}

      {/* ---------------------------------------------------- row markers */}
      {showDimensions &&
        [...new Map(placed.map((item) => [item.position.row, item.position])).values()].map(
          (position) => (
            <text
              key={position.row}
              x={px(position.xCenterMm)}
              y={padTop - 6}
              textAnchor="middle"
              fontSize="6"
              fill="#9aa4b2"
              fontWeight="600"
            >
              R{position.row}
            </text>
          ),
        )}

      {/* ------------------------------------------------ dimension lines */}
      {showDimensions && (
        <g className="topview__dims">
          <g stroke="#6b7280" strokeWidth="0.6">
            <line x1={padLeft} y1={padTop - 22} x2={padLeft + bodyW} y2={padTop - 22} />
            <line x1={padLeft} y1={padTop - 26} x2={padLeft} y2={padTop - 18} />
            <line x1={padLeft + bodyW} y1={padTop - 26} x2={padLeft + bodyW} y2={padTop - 18} />
          </g>
          <rect x={padLeft + bodyW / 2 - 24} y={padTop - 28} width="48" height="11" rx="2" fill="#ffffff" />
          <text
            x={padLeft + bodyW / 2}
            y={padTop - 20}
            textAnchor="middle"
            fontSize="7.5"
            fontWeight="700"
            fill="#174a7e"
          >
            {lengthM} m
          </text>

          <g stroke="#6b7280" strokeWidth="0.6">
            <line x1={padLeft + bodyW + 14} y1={padTop} x2={padLeft + bodyW + 14} y2={padTop + bodyH} />
            <line x1={padLeft + bodyW + 10} y1={padTop} x2={padLeft + bodyW + 18} y2={padTop} />
            <line
              x1={padLeft + bodyW + 10}
              y1={padTop + bodyH}
              x2={padLeft + bodyW + 18}
              y2={padTop + bodyH}
            />
          </g>
          <text
            x={padLeft + bodyW + 21}
            y={padTop + bodyH / 2 + 2.6}
            fontSize="7.5"
            fontWeight="700"
            fill="#174a7e"
          >
            {widthM} m
          </text>

          {/* floor actually used */}
          {usedMm > 0 && (
            <>
              <g stroke="#f43f46" strokeWidth="0.6">
                <line x1={padLeft} y1={padTop + bodyH + 11} x2={px(usedMm)} y2={padTop + bodyH + 11} />
                <line x1={padLeft} y1={padTop + bodyH + 8} x2={padLeft} y2={padTop + bodyH + 14} />
                <line x1={px(usedMm)} y1={padTop + bodyH + 8} x2={px(usedMm)} y2={padTop + bodyH + 14} />
              </g>
              <text
                x={px(usedMm) + 5}
                y={padTop + bodyH + 14}
                fontSize="7"
                fontWeight="700"
                fill="#f43f46"
              >
                {(usedMm / 1000).toFixed(2)} m loaded
              </text>
            </>
          )}

          {/* scale bar, five metres */}
          <g transform={`translate(${padLeft}, ${padTop + bodyH + 28})`}>
            {[0, 1, 2, 3, 4].map((i) => (
              <rect
                key={i}
                x={i * 1000 * SCALE}
                y={0}
                width={1000 * SCALE}
                height="3"
                fill={i % 2 ? "#ffffff" : "#174a7e"}
                stroke="#174a7e"
                strokeWidth="0.4"
              />
            ))}
            <text x="0" y="10" fontSize="6" fill="#6b7280" fontWeight="600">
              0
            </text>
            <text
              x={5000 * SCALE}
              y="10"
              textAnchor="end"
              fontSize="6"
              fill="#6b7280"
              fontWeight="600"
            >
              5 m
            </text>
          </g>
        </g>
      )}

      {/* ------------------------------------------------------ direction */}
      <text x={padLeft} y={height - 4} fontSize="7" fill="#6b7280" fontWeight="700">
        NOSE — loaded first
      </text>
      <text
        x={padLeft + bodyW}
        y={height - 4}
        textAnchor="end"
        fontSize="7"
        fill="#f43f46"
        fontWeight="700"
      >
        DOOR — unloaded first
      </text>
    </svg>
  );
}
