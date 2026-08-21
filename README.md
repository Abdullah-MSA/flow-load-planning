# Flow — AI Load Planning

Truck load planning for a logistics operation, run before the goods are physically
loaded.

A customer order is spread across several pallets. A truck holds a fixed number of
pallet slots. The system chooses **which pallet slots to fill**, under one rule: if an
order contributes any pallet, it contributes all of them. Splitting an order across two
trucks means the pallets that arrive first sit waiting at the hub until the rest catch
up — so the engine never does it.

**Complete Orders. Optimal Load. Zero Splits.**

## Running it

Double-click **`Start Flow.cmd`**. It pulls anything pushed from another machine,
installs dependencies the first time, starts the dev server, opens the browser,
and from then on commits and pushes every change to GitHub every three minutes.
Close the window to stop.

**`Save to GitHub.cmd`** saves immediately with a message of your own, for when
you do not want to wait for the timer.

Underneath, the usual commands work too:

```bash
npm install
npm run dev      # http://localhost:5173
npm run test     # engine tests
npm run build    # production build
```

Node.js lives at `%LOCALAPPDATA%
ode-portable` and is already on your PATH.

## Why the engine is not greedy

Truck T-104 holds 70 pallets. Ten orders are ready, sized 18, 15, 12, 10, 8, 7, 5, 22,
14 and 9 pallets.

| Approach | Selection | Pallets | Utilization |
| --- | --- | --- | --- |
| Greedy, largest order first | 22 + 18 + 15 + 9 | 64 | 91% — six slots wasted |
| **Exhaustive search** | **18 + 15 + 12 + 10 + 8 + 7** | **70** | **100%** |

Several different combinations reach exactly 70, so filling the truck is not enough to
decide. The engine keeps every combination that fills the most slots and then ranks them
on order priority and dispatch deadline. `Regenerate Plan` shows the runner-up.

`src/engine/optimizer.ts` enumerates all 2^n subsets — exact and instant for a planning
batch of this size, and it hands back ranked alternatives for free.

Operational limits are part of the selection, not a report printed afterwards: an
order needing 2-8 °C is only eligible for a refrigerated trailer, and one needing
air flow only for a curtainsider. Ask T-108, the closed box trailer, for a plan and
it leaves both of those orders behind.

## The five screens

| Step | Screen | What it does |
| --- | --- | --- |
| 1 | Orders & Trucks | Ready orders with their pallets, available trucks, T-104 marked `Recommended`. Expand any order to see its Pallet IDs. |
| 2 | AI Load Plan | The recommended combination as six grouped orders, the deferred order, three reasons, seven constraint checks. |
| 3 | Digital Twin | Scale plan view with dimension lines, and a realistic 3D trailer. Camera presets, exploded view, cutaway, measuring tool, axle loads, 9-second loading simulation. |
| 4 | Loading Execution | One complete order per step — six steps, not seventy. Live twin, scan the order or confirm manually, a wrong-order demo, jump to any step. |
| 5 | Final Verification | Result figures, seven verification checks, trace any order's pallets in the truck, confirm dispatch. |

## Telling the orders apart

The 3D twin is deliberately not colour-coded: real pallets are natural wood
carrying kraft cartons under clear stretch wrap, and a trailer full of rainbow
blocks would be a diagram, not a twin. Orders are told apart the way they are on
a dock:

- a **printed shipping label** on the door-facing side of every stack, carrying
  the order number, pallet number, position code and a barcode
- a **coloured tape band** around the top of each stack — the practice
  warehouses already use to mark a consignment
- the **block itself**: the optimiser gives each order one contiguous run of
  slots, so a customer's pallets always stand together

Selection is shown with an outline — black for one pallet, coral for a whole
order — since colour is no longer free to carry that meaning.

The plan view keeps its colours. It is a drawing, and drawings are meant to be
colour-coded.

## Layout inside the truck

Two rows, **A** and **B**, running 35 slots deep from the nose to the door:
`A1 … A35`, `B1 … B35` — 70 pallet slots.

Loading fills the nose first and works towards the door, so unloading sequence is the
reverse: the last pallet in is the first one out.

Pallet IDs run continuously across orders in order sequence — `ORD-1001` is
`PLT-001…018`, `ORD-1002` is `PLT-019…033`, and so on.

## Project structure

```
src/
  data/        types.ts, dataset.ts — orders, pallets, trucks
  engine/      optimizer.ts (which orders), arrangement.ts (where each pallet goes)
               optimizer.test.ts — 23 tests
  twin/        TopView.tsx     scale plan view with dimension lines
               ThreeView.tsx   Three.js scene, camera, interaction
               palletModel.ts  wooden deck, cartons, wrap, tape, label
               trailerModel.ts chassis, bogie, curtain posts, doors
               dimensions.ts   in-scene measurement lines and labels
  screens/     one file plus one stylesheet per screen
  styles/      global.css, shared.css
legacy/        the earlier Arabic Python system, kept for reference
```

## Working data set

The system ships with a worked example: ten ready customer orders for Hub JED-02
and three trucks, one of them already in transit to another hub. The figures are
illustrative rather than drawn from a live warehouse, and they exercise every path
in the engine — an exact 70-slot fill, a deferred order, competing combinations
that force the priority tie-break, and a trailer that cannot take the chilled and
ventilated orders.

Point `src/data/dataset.ts` at a real order feed and nothing else has to change.

## Identity

Coral `#F43F46` for actions, key figures and the active step. Navy `#174A7E` for
headings, body text and structure. White and light gray `#F3F4F6` for surfaces. Green
for success only, amber for warnings.
