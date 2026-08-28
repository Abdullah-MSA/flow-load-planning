/**
 * Editing an order on the account screen.
 *
 * Shipping paperwork arrives incomplete far more often than it arrives
 * complete, so the customer has to be able to finish it: how many pallets, of
 * what type, how tall, how heavy, and — for a custom pallet — how big.
 *
 * Edits are described as a *draft* rather than applied to pallets one at a
 * time. A customer declares "nine Euro pallets, 1 450 mm, 720 kg each", not
 * nine separate records, and rebuilding the pallets from that declaration keeps
 * the order internally consistent no matter what is changed.
 *
 * An order may carry more than one kind of pallet, so a draft is a list of
 * groups: three American and two custom is a perfectly ordinary consignment.
 */

import type { CustomerOrder, Footprint, Pallet, PalletType } from "./types";
import { standardFootprint } from "./types";

export interface PalletGroupDraft {
  type: PalletType;
  count: number;
  /** Custom pallets only — A and E use their standard footprint */
  lengthMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  weightKg: number | null;
}

export interface OrderDraft {
  groups: PalletGroupDraft[];
}

const sameGroup = (a: Pallet, b: Pallet): boolean =>
  a.type === b.type &&
  a.heightMm === b.heightMm &&
  a.weightKg === b.weightKg &&
  a.footprintMm?.lengthMm === b.footprintMm?.lengthMm &&
  a.footprintMm?.widthMm === b.footprintMm?.widthMm;

/** Read an order back as the declaration that would produce it. */
export function draftFromOrder(order: CustomerOrder): OrderDraft {
  const groups: PalletGroupDraft[] = [];
  let previous: Pallet | null = null;

  for (const pallet of order.pallets) {
    if (previous && sameGroup(previous, pallet)) {
      groups[groups.length - 1].count += 1;
    } else {
      groups.push({
        type: pallet.type,
        count: 1,
        lengthMm: pallet.footprintMm?.lengthMm ?? null,
        widthMm: pallet.footprintMm?.widthMm ?? null,
        heightMm: pallet.heightMm,
        weightKg: pallet.weightKg,
      });
    }
    previous = pallet;
  }

  return { groups: groups.length ? groups : [emptyGroup("E")] };
}

export const emptyGroup = (type: PalletType): PalletGroupDraft => ({
  type,
  count: 1,
  lengthMm: standardFootprint(type)?.lengthMm ?? null,
  widthMm: standardFootprint(type)?.widthMm ?? null,
  heightMm: null,
  weightKg: null,
});

/**
 * The footprint a group implies.
 *
 * A and E are looked up — a Euro pallet is 1 200 x 800 whatever anyone types —
 * and only a custom pallet takes the declared numbers.
 */
export function draftFootprint(group: PalletGroupDraft): Footprint | null {
  if (group.type !== "C") return standardFootprint(group.type);
  if (group.lengthMm === null || group.widthMm === null) return null;
  if (group.lengthMm <= 0 || group.widthMm <= 0) return null;
  return { lengthMm: group.lengthMm, widthMm: group.widthMm };
}

/** Rebuild an order's pallets from a declaration. IDs are assigned later. */
export function applyDraft(order: CustomerOrder, draft: OrderDraft): CustomerOrder {
  const pallets: Pallet[] = [];
  let indexInOrder = 0;

  for (const group of draft.groups) {
    const footprintMm = draftFootprint(group);
    const count = Math.max(0, Math.floor(group.count));

    for (let i = 0; i < count; i += 1) {
      indexInOrder += 1;
      pallets.push({
        id: "",
        orderId: order.id,
        type: group.type,
        indexInOrder,
        footprintMm,
        heightMm: group.heightMm && group.heightMm > 0 ? group.heightMm : null,
        weightKg: group.weightKg && group.weightKg > 0 ? group.weightKg : null,
        stackable: order.handling.stackable,
        handlingLabel: order.pallets[0]?.handlingLabel ?? "Standard",
      });
    }
  }

  return { ...order, pallets, palletCount: pallets.length };
}

/**
 * Number every pallet in the shipment.
 *
 * The counter runs across all orders, so the number alone identifies a pallet
 * and the type letter in front of it tells a loader how much floor it eats:
 * E01 … E15, A16 … A25, C26, C27.
 */
export function renumberPallets(orders: CustomerOrder[]): CustomerOrder[] {
  let palletNumber = 0;

  return orders.map((order) => ({
    ...order,
    pallets: order.pallets.map((pallet) => {
      palletNumber += 1;
      return {
        ...pallet,
        id: `${pallet.type}${String(palletNumber).padStart(2, "0")}`,
      };
    }),
  }));
}

/** Apply a draft to one order and renumber the whole shipment behind it. */
export function updateOrder(
  orders: CustomerOrder[],
  orderId: string,
  draft: OrderDraft,
): CustomerOrder[] {
  return renumberPallets(
    orders.map((order) => (order.id === orderId ? applyDraft(order, draft) : order)),
  );
}
