import type { PlacedPallet, Truck } from "../data/types";

interface Props {
  truck: Truck;
  placed: PlacedPallet[];
  /** Only pallets loaded up to this sequence number are drawn (used by the simulation) */
  visibleUpTo?: number;
  selectedPalletId?: string | null;
  /** Order the loading team should place next — its whole block is outlined */
  highlightOrderId?: string | null;
  /** Colour pallets by weight instead of by order */
  colorBy?: "order" | "weight";
  /** Draw dimension lines, position codes and the scale bar */
  showDimensions?: boolean;
  onSelect?: (palletId: string) => void;
}

/** Real trailer footprint in centimetres — a 13.6 m curtainsider */
const SLOT_LENGTH_CM = 100; // along the trailer
const SLOT_WIDTH_CM = 120; // across the trailer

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
 * Two rows, A and B, running from the nose on the left to the door on the
 * right. One cell is one pallet slot at its real 100 x 120 cm footprint, with
 * the deck boards and fork openings drawn so a block reads as a pallet.
 */
export default function TopView({
  truck,
  placed,
  visibleUpTo = Number.MAX_SAFE_INTEGER,
  selectedPalletId,
  highlightOrderId,
  colorBy = "order",
  showDimensions = false,
  onSelect,
}: Props) {
  const columns = Math.ceil(truck.palletCapacity / 2);

  // 1 cm of trailer = 0.26 units of the drawing
  const scale = 0.26;
  const cellW = SLOT_LENGTH_CM * scale;
  const cellH = SLOT_WIDTH_CM * scale;
  const gap = 1.4;

  const padLeft = 74;
  const padTop = showDimensions ? 44 : 24;
  const bodyW = columns * cellW;
  const bodyH = 2 * cellH;
  const width = padLeft + bodyW + 34;
  const height = padTop + bodyH + (showDimensions ? 62 : 32);

  const x = (index: number) => padLeft + (index - 1) * cellW;
  const y = (row: "A" | "B") => padTop + (row === "A" ? 0 : cellH);

  const weights = placed.map((item) => item.pallet.weightKg);
  const minWeight = Math.min(...weights, 0);
  const maxWeight = Math.max(...weights, 1);

  const lengthM = ((columns * SLOT_LENGTH_CM) / 100).toFixed(2);
  const widthM = ((2 * SLOT_WIDTH_CM) / 100).toFixed(2);

  return (
    <svg
      className="topview"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Plan view of ${truck.id}`}
    >
      <defs>
        {/* fork entry openings, drawn once and reused by every pallet */}
        <pattern id="forkSlots" width={cellW} height={cellH} patternUnits="userSpaceOnUse">
          <rect
            x={cellW * 0.16}
            y={cellH * 0.3}
            width={cellW * 0.68}
            height={cellH * 0.12}
            fill="#000"
            opacity="0.16"
            rx="0.6"
          />
          <rect
            x={cellW * 0.16}
            y={cellH * 0.58}
            width={cellW * 0.68}
            height={cellH * 0.12}
            fill="#000"
            opacity="0.16"
            rx="0.6"
          />
        </pattern>
        <filter id="cellShadow" x="-30%" y="-30%" width="170%" height="170%">
          <feDropShadow dx="0" dy="0.5" stdDeviation="0.6" floodOpacity="0.25" />
        </filter>
      </defs>

      {/* ------------------------------------------------------------ cab */}
      <path
        d={`M ${padLeft - 48} ${padTop + 4}
            h 32 a 5 5 0 0 1 5 5 v ${bodyH - 18} a 5 5 0 0 1 -5 5 h -32 z`}
        fill="#e5e7eb"
        stroke="#9aa4b2"
        strokeWidth="1"
      />
      <text
        x={padLeft - 31}
        y={padTop + bodyH / 2 + 3}
        textAnchor="middle"
        fontSize="7"
        fill="#6b7280"
        fontWeight="700"
      >
        CAB
      </text>

      {/* -------------------------------------------------------- trailer */}
      <rect
        x={padLeft - 3.5}
        y={padTop - 3.5}
        width={bodyW + 7}
        height={bodyH + 7}
        rx="3"
        fill="#ffffff"
        stroke="#174a7e"
        strokeWidth="1.8"
      />

      {/* empty slots */}
      {Array.from({ length: columns }, (_, i) => i + 1).flatMap((index) =>
        (["A", "B"] as const).map((row) => (
          <rect
            key={`slot-${row}${index}`}
            x={x(index) + gap / 2}
            y={y(row) + gap / 2}
            width={cellW - gap}
            height={cellH - gap}
            rx="1.5"
            fill="#fafbfc"
            stroke="#e5e7eb"
            strokeWidth="0.5"
            strokeDasharray="2 1.6"
          />
        )),
      )}

      {/* ------------------------------------------------------- pallets */}
      {placed.map((item) => {
        if (item.loadingSequence > visibleUpTo) return null;

        const selected = item.pallet.id === selectedPalletId;
        const inNextOrder = item.order.id === highlightOrderId;
        const dim = Boolean(selectedPalletId) && !selected;
        const fill =
          colorBy === "weight"
            ? weightColor(item.pallet.weightKg, minWeight, maxWeight)
            : item.order.color;

        const px = x(item.position.index) + gap / 2;
        const py = y(item.position.row) + gap / 2;
        const pw = cellW - gap;
        const ph = cellH - gap;

        return (
          <g
            key={item.pallet.id}
            className={`topview__pallet${onSelect ? " topview__pallet--clickable" : ""}`}
            onClick={onSelect ? () => onSelect(item.pallet.id) : undefined}
            opacity={dim ? 0.55 : 1}
          >
            <rect
              x={px}
              y={py}
              width={pw}
              height={ph}
              rx="1.5"
              fill={fill}
              filter="url(#cellShadow)"
            />
            {/* deck boards */}
            <g opacity="0.32">
              {[0.22, 0.5, 0.78].map((t) => (
                <line
                  key={t}
                  x1={px + pw * 0.08}
                  y1={py + ph * t}
                  x2={px + pw * 0.92}
                  y2={py + ph * t}
                  stroke="#ffffff"
                  strokeWidth="0.7"
                />
              ))}
            </g>
            {/* fork openings */}
            <rect x={px} y={py} width={pw} height={ph} rx="1.5" fill="url(#forkSlots)" />

            <rect
              x={px}
              y={py}
              width={pw}
              height={ph}
              rx="1.5"
              fill="none"
              stroke={selected ? "#111827" : inNextOrder ? "#f43f46" : "#ffffff"}
              strokeWidth={selected || inNextOrder ? 1.8 : 0.7}
              strokeDasharray={inNextOrder && !selected ? "3 2" : undefined}
            />

            {showDimensions && pw > 18 && (
              <text
                x={px + pw / 2}
                y={py + ph / 2 + 2.4}
                textAnchor="middle"
                fontSize="6.4"
                fontWeight="700"
                fill="#ffffff"
                opacity="0.92"
                pointerEvents="none"
              >
                {item.position.code}
              </text>
            )}

            <title>
              {item.pallet.id} · {item.order.id} · {item.position.code} ·{" "}
              {item.pallet.weightKg} kg ·{" "}
              {item.pallet.dimensions.length}×{item.pallet.dimensions.width}×
              {item.pallet.dimensions.height} cm
            </title>
          </g>
        );
      })}

      {/* ---------------------------------------------------- row labels */}
      {(["A", "B"] as const).map((row) => (
        <text
          key={row}
          x={padLeft - 11}
          y={y(row) + cellH / 2 + 3.2}
          textAnchor="middle"
          fontSize="9.5"
          fontWeight="800"
          fill="#174a7e"
        >
          {row}
        </text>
      ))}

      {/* -------------------------------------------------- column ruler */}
      {Array.from({ length: columns }, (_, i) => i + 1)
        .filter((index) => index === 1 || index % 5 === 0)
        .map((index) => (
          <text
            key={`ruler-${index}`}
            x={x(index) + cellW / 2}
            y={padTop - 7}
            textAnchor="middle"
            fontSize="7"
            fill="#9aa4b2"
            fontWeight="600"
          >
            {index}
          </text>
        ))}

      {/* ------------------------------------------------ dimension lines */}
      {showDimensions && (
        <g className="topview__dims">
          {/* overall length */}
          <g stroke="#6b7280" strokeWidth="0.6">
            <line x1={padLeft} y1={padTop - 24} x2={padLeft + bodyW} y2={padTop - 24} />
            <line x1={padLeft} y1={padTop - 28} x2={padLeft} y2={padTop - 20} />
            <line
              x1={padLeft + bodyW}
              y1={padTop - 28}
              x2={padLeft + bodyW}
              y2={padTop - 20}
            />
          </g>
          <rect
            x={padLeft + bodyW / 2 - 26}
            y={padTop - 30}
            width="52"
            height="12"
            rx="2"
            fill="#ffffff"
          />
          <text
            x={padLeft + bodyW / 2}
            y={padTop - 21}
            textAnchor="middle"
            fontSize="8"
            fontWeight="700"
            fill="#174a7e"
          >
            {lengthM} m
          </text>

          {/* overall width */}
          <g stroke="#6b7280" strokeWidth="0.6">
            <line
              x1={padLeft + bodyW + 14}
              y1={padTop}
              x2={padLeft + bodyW + 14}
              y2={padTop + bodyH}
            />
            <line
              x1={padLeft + bodyW + 10}
              y1={padTop}
              x2={padLeft + bodyW + 18}
              y2={padTop}
            />
            <line
              x1={padLeft + bodyW + 10}
              y1={padTop + bodyH}
              x2={padLeft + bodyW + 18}
              y2={padTop + bodyH}
            />
          </g>
          <text
            x={padLeft + bodyW + 21}
            y={padTop + bodyH / 2 + 3}
            fontSize="8"
            fontWeight="700"
            fill="#174a7e"
          >
            {widthM} m
          </text>

          {/* one pallet, called out */}
          <g stroke="#f43f46" strokeWidth="0.6">
            <line
              x1={padLeft}
              y1={padTop + bodyH + 12}
              x2={padLeft + cellW}
              y2={padTop + bodyH + 12}
            />
            <line
              x1={padLeft}
              y1={padTop + bodyH + 9}
              x2={padLeft}
              y2={padTop + bodyH + 15}
            />
            <line
              x1={padLeft + cellW}
              y1={padTop + bodyH + 9}
              x2={padLeft + cellW}
              y2={padTop + bodyH + 15}
            />
          </g>
          <text
            x={padLeft + cellW + 6}
            y={padTop + bodyH + 15}
            fontSize="7.5"
            fontWeight="700"
            fill="#f43f46"
          >
            1 pallet slot — {SLOT_LENGTH_CM} × {SLOT_WIDTH_CM} cm
          </text>

          {/* scale bar */}
          <g transform={`translate(${padLeft + bodyW - 5 * cellW}, ${padTop + bodyH + 30})`}>
            {[0, 1, 2, 3, 4].map((i) => (
              <rect
                key={i}
                x={i * cellW}
                y={0}
                width={cellW}
                height="3.2"
                fill={i % 2 ? "#ffffff" : "#174a7e"}
                stroke="#174a7e"
                strokeWidth="0.4"
              />
            ))}
            <text x="0" y="11" fontSize="6.5" fill="#6b7280" fontWeight="600">
              0
            </text>
            <text
              x={5 * cellW}
              y="11"
              textAnchor="end"
              fontSize="6.5"
              fill="#6b7280"
              fontWeight="600"
            >
              5 m
            </text>
          </g>
        </g>
      )}

      {/* ------------------------------------------------------ direction */}
      <text
        x={padLeft}
        y={height - 6}
        fontSize="7.5"
        fill="#6b7280"
        fontWeight="700"
      >
        NOSE — loaded first
      </text>
      <text
        x={padLeft + bodyW}
        y={height - 6}
        textAnchor="end"
        fontSize="7.5"
        fill="#f43f46"
        fontWeight="700"
      >
        DOOR — unloaded first
      </text>
    </svg>
  );
}
