import { useState } from "react";

import { accountInitials, type ACCOUNT } from "../data/dataset";
import {
  draftFromOrder,
  emptyGroup,
  type OrderDraft,
  type PalletGroupDraft,
  updateOrder,
} from "../data/orderEdits";
import { footprintBreaches, truckLimits } from "../data/limits";
import { canSubmit } from "../data/submission";
import { cmToMmOrNull, mmToCmOrNull } from "../data/units";
import type { CompletionStatus, CustomerOrder, PalletType, Truck } from "../data/types";
import {
  PALLET_SPECS,
  PALLET_TYPE_NAMES,
  handlingTags,
  orderCompletion,
} from "../data/types";
import "./CustomerAccount.css";

interface Props {
  account: typeof ACCOUNT;
  orders: CustomerOrder[];
  truck: Truck;
  /** True once the shipment has been handed to Flow */
  submitted: boolean;
  onOrdersChange: (orders: CustomerOrder[]) => void;
  onSubmit: () => void;
}

/** The tag each status wears, so the four read consistently across the screen. */
const STATUS_TAG: Record<CompletionStatus, string> = {
  Incomplete: "tag--warning",
  Ready: "tag--navy",
  Validated: "tag--success",
  Submitted: "tag--coral",
};

const TYPES: PalletType[] = ["A", "E", "C"];

/**
 * Anything the booked trailer itself rules out, on top of what is simply
 * missing.
 *
 * The ceiling is the truck's own inside, not a number written down here, so
 * booking a different trailer moves the limits with it.
 */
function trailerWarnings(order: CustomerOrder, truck: Truck): string[] {
  const limits = truckLimits(truck);
  const seen = new Set<string>();

  for (const pallet of order.pallets) {
    for (const item of footprintBreaches(pallet.footprintMm, pallet.heightMm, limits)) {
      seen.add(item.message);
    }
  }

  return [...seen];
}

interface FieldProps {
  label: string;
  value: number | null;
  suffix?: string;
  readOnly?: boolean;
  min?: number;
  max?: number;
  step?: number;
  /** Marks the field when what it holds is over the trailer's limit */
  over?: boolean;
  onChange?: (value: number | null) => void;
}

function NumberField({
  label,
  value,
  suffix,
  readOnly,
  min = 1,
  max,
  step,
  over,
  onChange,
}: FieldProps) {
  return (
    <label
      className={`field${readOnly ? " field--locked" : ""}${over ? " field--over" : ""}`}
    >
      <span className="field__label">
        {label}
        {suffix && <em>{suffix}</em>}
      </span>
      <input
        className="input"
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={value ?? ""}
        readOnly={readOnly}
        tabIndex={readOnly ? -1 : undefined}
        placeholder={readOnly ? "" : "—"}
        aria-invalid={over || undefined}
        onChange={
          onChange
            ? (event) => {
                const raw = event.target.value.trim();
                onChange(raw === "" ? null : Number(raw));
              }
            : undefined
        }
      />
    </label>
  );
}

/**
 * A dimension field, in centimetres.
 *
 * The draft underneath is millimetres like everything else; this converts on
 * the way in and on the way out so the customer never meets the internal unit
 * and the engine never meets theirs.
 */
interface DimensionFieldProps {
  label: string;
  /** The stored value, in millimetres */
  valueMm: number | null;
  /** The trailer's ceiling for this dimension, in millimetres */
  limitMm: number;
  readOnly?: boolean;
  onChange?: (mm: number | null) => void;
}

function DimensionField({
  label,
  valueMm,
  limitMm,
  readOnly,
  onChange,
}: DimensionFieldProps) {
  return (
    <NumberField
      label={label}
      suffix="cm"
      value={mmToCmOrNull(valueMm)}
      max={mmToCmOrNull(limitMm) ?? undefined}
      step={0.1}
      readOnly={readOnly}
      over={valueMm !== null && valueMm > limitMm}
      onChange={onChange ? (cm) => onChange(cmToMmOrNull(cm)) : undefined}
    />
  );
}

/**
 * Screen 1 — the customer's own account.
 *
 * Shipping paperwork is usually incomplete, and a load plan built on missing
 * dimensions is a guess. This screen is where the gaps get closed: what type of
 * pallet, how many, how tall, how heavy, and for a custom pallet how big.
 *
 * American and Euro footprints are filled in and locked, because they are
 * standards rather than opinions. Only a custom pallet has to be measured.
 */
export default function CustomerAccount({
  account,
  orders,
  truck,
  submitted,
  onOrdersChange,
  onSubmit,
}: Props) {
  const completion = orders.map(orderCompletion);
  const warnings = orders.map((order) => trailerWarnings(order, truck));
  const blocked = !canSubmit(orders) || warnings.some((list) => list.length > 0);

  const limits = truckLimits(truck);
  const ready = completion.filter((item) => item.status !== "Incomplete").length;
  const outstanding = orders.length - ready;
  const totalPallets = orders.reduce((sum, order) => sum + order.palletCount, 0);

  // Orders with something to fix open themselves — that is the work this screen
  // exists for. A pallet too big for the booked trailer counts: naming the
  // breach without opening the field that causes it leaves the customer
  // clicking around looking for it.
  const [open, setOpen] = useState<string[]>(() =>
    orders
      .filter(
        (order) =>
          orderCompletion(order).status === "Incomplete" ||
          trailerWarnings(order, truck).length > 0,
      )
      .map((order) => order.id),
  );

  /**
   * What the customer has typed, held here rather than read back off the order.
   *
   * A custom pallet only gets a footprint once it has both a length and a
   * width, so a draft rebuilt from the order after every keystroke would throw
   * away the length the moment it was entered — the field would blank itself
   * while the customer was still reaching for the width. Keeping the typing
   * here lets a half-finished measurement stay on screen.
   */
  const [drafts, setDrafts] = useState<Record<string, OrderDraft>>(() =>
    Object.fromEntries(orders.map((order) => [order.id, draftFromOrder(order)])),
  );

  const draftFor = (order: CustomerOrder): OrderDraft =>
    drafts[order.id] ?? draftFromOrder(order);

  const toggle = (id: string) =>
    setOpen((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );

  const edit = (order: CustomerOrder, mutate: (draft: OrderDraft) => void) => {
    const draft: OrderDraft = {
      groups: draftFor(order).groups.map((group) => ({ ...group })),
    };
    mutate(draft);
    setDrafts((current) => ({ ...current, [order.id]: draft }));
    onOrdersChange(updateOrder(orders, order.id, draft));
  };

  const setGroup = (
    order: CustomerOrder,
    index: number,
    patch: Partial<PalletGroupDraft>,
  ) =>
    edit(order, (draft) => {
      const group = { ...draft.groups[index], ...patch };

      // switching to a standard type fills its footprint back in
      if (patch.type && patch.type !== "C") {
        group.lengthMm = PALLET_SPECS[patch.type].lengthMm;
        group.widthMm = PALLET_SPECS[patch.type].widthMm;
      } else if (patch.type === "C") {
        group.lengthMm = null;
        group.widthMm = null;
      }

      draft.groups[index] = group;
    });

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <h1 className="page__title">Shipment Details</h1>
          <p className="page__subtitle">
            Complete the pallet data required to plan this shipment
          </p>
        </div>
        <div className="page__actions">
          <button className="btn btn--primary btn--lg" onClick={onSubmit} disabled={blocked}>
            Submit Shipment Details
          </button>
        </div>
      </div>

      <section className="account card">
        <div className="card__body account__body">
          <div className="account__identity">
            <span className="account__avatar" aria-hidden="true">
              {accountInitials(account.company)}
            </span>
            <div>
              <div className="account__company">{account.company}</div>
              <div className="account__name">{account.contact}</div>
              <div className="account__activity">{account.activity}</div>
            </div>
          </div>

          <dl className="account__facts">
            <div>
              <dt>Account</dt>
              <dd>{account.id}</dd>
            </div>
            <div>
              <dt>Destination</dt>
              <dd>{orders[0]?.destination ?? "—"}</dd>
            </div>
            <div>
              <dt>Shipment</dt>
              <dd>
                {orders.length} orders · {totalPallets} pallets
              </dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <span
                  className={`tag ${
                    submitted
                      ? STATUS_TAG.Submitted
                      : blocked
                        ? STATUS_TAG.Incomplete
                        : STATUS_TAG.Validated
                  }`}
                >
                  {submitted
                    ? "Submitted"
                    : blocked
                      ? `${outstanding} order${outstanding === 1 ? "" : "s"} incomplete`
                      : "Ready to submit"}
                </span>
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="section-title mt-24">
        Orders
        <span className="section-title__count">
          {blocked ? "Data required before submission" : "Ready to submit"}
        </span>
      </div>

      <div className="orders">
        {orders.map((order, index) => {
          const status = completion[index];
          const trailerIssues = warnings[index];
          const issues = [...status.issues, ...trailerIssues];
          const expanded = open.includes(order.id);
          const draft = draftFor(order);
          const ok = issues.length === 0;
          const displayStatus: CompletionStatus = !ok
            ? "Incomplete"
            : submitted
              ? "Submitted"
              : status.status;

          return (
            <section className="card ordercard" key={order.id}>
              <button
                className="ordercard__head"
                onClick={() => toggle(order.id)}
                aria-expanded={expanded}
              >
                <span className="row gap-10">
                  <span className="row-marker" style={{ background: order.color }} />
                  <span className="ordercard__id">{order.id}</span>
                </span>

                <span className="ordercard__meta">
                  <span>{order.destination}</span>
                  <span className="ordercard__dot">·</span>
                  <span>
                    <strong>{order.palletCount}</strong> pallets
                  </span>
                  <span className="ordercard__dot">·</span>
                  <span>{order.dispatchDeadline}</span>
                </span>

                <span className="row gap-10">
                  <span className={`tag ${STATUS_TAG[displayStatus]}`}>{displayStatus}</span>
                  <span className={`ordercard__chev${expanded ? " is-open" : ""}`}>›</span>
                </span>
              </button>

              {!expanded && !ok && (
                <div className="ordercard__issues ordercard__issues--collapsed">
                  {issues.map((issue) => (
                    <span className="issue" key={issue}>
                      {issue}
                    </span>
                  ))}
                </div>
              )}

              {expanded && (
                <div className="ordercard__body">
                  <div className="ordercard__handling">
                    {handlingTags(order.handling).map((tag) => (
                      <span className="tag tag--neutral" key={tag}>
                        {tag}
                      </span>
                    ))}
                  </div>

                  {draft.groups.map((group, groupIndex) => {
                    const standard = group.type !== "C";
                    return (
                      <div className="palletgroup" key={groupIndex}>
                        <label className="field">
                          <span className="field__label">Pallet type</span>
                          <select
                            className="input"
                            value={group.type}
                            onChange={(event) =>
                              setGroup(order, groupIndex, {
                                type: event.target.value as PalletType,
                              })
                            }
                          >
                            {TYPES.map((type) => (
                              <option key={type} value={type}>
                                {type} — {PALLET_TYPE_NAMES[type]}
                              </option>
                            ))}
                          </select>
                        </label>

                        <NumberField
                          label="Pallets"
                          value={group.count}
                          onChange={(value) =>
                            setGroup(order, groupIndex, { count: value ?? 0 })
                          }
                        />
                        <DimensionField
                          label="Length"
                          valueMm={group.lengthMm}
                          limitMm={limits.maxLengthMm}
                          readOnly={standard}
                          onChange={
                            standard
                              ? undefined
                              : (mm) => setGroup(order, groupIndex, { lengthMm: mm })
                          }
                        />
                        <DimensionField
                          label="Width"
                          valueMm={group.widthMm}
                          limitMm={limits.maxWidthMm}
                          readOnly={standard}
                          onChange={
                            standard
                              ? undefined
                              : (mm) => setGroup(order, groupIndex, { widthMm: mm })
                          }
                        />
                        <DimensionField
                          label="Height"
                          valueMm={group.heightMm}
                          limitMm={limits.maxHeightMm}
                          onChange={(mm) => setGroup(order, groupIndex, { heightMm: mm })}
                        />
                        <NumberField
                          label="Weight"
                          suffix="kg each"
                          value={group.weightKg}
                          onChange={(value) => setGroup(order, groupIndex, { weightKg: value })}
                        />

                        {draft.groups.length > 1 && (
                          <button
                            className="palletgroup__remove"
                            title="Remove this pallet type"
                            onClick={() =>
                              edit(order, (d) => {
                                d.groups.splice(groupIndex, 1);
                              })
                            }
                          >
                            ×
                          </button>
                        )}
                      </div>
                    );
                  })}

                  <div className="ordercard__foot">
                    <button
                      className="btn btn--ghost btn--sm"
                      onClick={() =>
                        edit(order, (d) => {
                          d.groups.push(emptyGroup("E"));
                        })
                      }
                    >
                      + Add pallet type
                    </button>

                    <div className="ordercard__issues">
                      {ok ? (
                        <span className="issue issue--ok">Ready to submit</span>
                      ) : (
                        issues.map((issue) => (
                          <span className="issue" key={issue}>
                            {issue}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </main>
  );
}
