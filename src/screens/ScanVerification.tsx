import { useEffect, useMemo, useRef, useState } from "react";

import { findForeignPallet, findSupervisor } from "../data/dataset";
import type { PlacedPallet, Truck } from "../data/types";
import {
  MANUAL_REASONS,
  confirmations,
  type ManualReason,
  type ScanEvent,
} from "../engine/verification";
import "./ScanVerification.css";

interface Props {
  truck: Truck;
  planId: string;
  placed: PlacedPallet[];
  events: ScanEvent[];
  onScan: (event: ScanEvent) => void;
  onBack: () => void;
  onReviewFinalLoad: () => void;
}

/** What the scanner was shown, once the system has worked out what it is. */
type Outcome =
  | { kind: "verified"; palletId: string }
  | {
      kind: "foreign";
      palletId: string;
      orderId: string;
      planId: string;
      truckId: string;
    }
  | { kind: "outOfSequence"; palletId: string; positionCode: string; step: number }
  | { kind: "unknown"; palletId: string }
  | null;

/**
 * A drawn Code-128-ish symbol for a pallet ID.
 *
 * It is a picture, not a working barcode — nothing reads it back. Its job is to
 * tell a loader holding a scanner what they are looking for, in the form the
 * label on the pallet takes, so the screen and the pallet match. The widths
 * come from the ID itself so every pallet gets its own distinct pattern.
 */
function Barcode({ value }: { value: string }) {
  const bars = useMemo(() => {
    const seed = value.toUpperCase();
    const widths: number[] = [];
    for (let i = 0; i < 34; i += 1) {
      const code = seed.charCodeAt(i % seed.length) + i * 7;
      widths.push(1 + (code % 3));
    }
    return widths;
  }, [value]);

  return (
    <div className="barcode" aria-hidden="true">
      <div className="barcode__bars">
        {bars.map((width, index) => (
          <span
            key={index}
            className={index % 2 ? "barcode__gap" : "barcode__bar"}
            style={{ width: `${width * 2}px` }}
          />
        ))}
      </div>
      <div className="barcode__value">{value}</div>
    </div>
  );
}

/**
 * Operations, step 3 — the dock.
 *
 * One pallet at a time: what to fetch, where it goes, and whether the thing in
 * the loader's hands is actually it. Everything else that a planner cares about
 * is deliberately absent — the person using this screen is standing next to a
 * trailer with a scanner, not reading a report.
 *
 * A wrong pallet is never confirmed. It is named, traced to the plan and truck
 * it does belong to, and the expected pallet is put back in front of the loader.
 *
 * The manual route stays, because labels do get torn off, but it is not a way
 * round the scanner: it takes a supervisor PIN and a reason, and it is recorded
 * as a manual confirmation everywhere afterwards — never as a scan.
 */
export default function ScanVerification({
  truck,
  planId,
  placed,
  events,
  onScan,
  onBack,
  onReviewFinalLoad,
}: Props) {
  const [entry, setEntry] = useState("");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [confirming, setConfirming] = useState(false);
  const [pin, setPin] = useState("");
  const [reason, setReason] = useState<ManualReason | "">("");
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const done = useMemo(() => confirmations(events).length, [events]);
  const total = placed.length;
  const current = placed[done] ?? null;
  const complete = done >= total;

  // the scanner gun types into whatever has focus, so the field must always have it
  useEffect(() => {
    if (!complete && !confirming) inputRef.current?.focus();
  }, [done, complete, confirming, outcome]);

  const record = (result: ScanEvent["result"], scannedId: string, extra: Partial<ScanEvent> = {}) => {
    if (!current) return;
    onScan({
      expectedId: current.pallet.id,
      scannedId,
      result,
      sequence: current.loadingSequence,
      at: Date.now(),
      ...extra,
    });
  };

  const submit = (raw: string) => {
    if (!current) return;
    const id = raw.trim().toUpperCase();
    if (!id) return;

    setEntry("");

    if (id === current.pallet.id.toUpperCase()) {
      setOutcome({ kind: "verified", palletId: id });
      record("verified", id);
      window.setTimeout(() => setOutcome(null), 900);
      return;
    }

    record("mismatch", id);

    const foreign = findForeignPallet(id);
    if (foreign) {
      setOutcome({
        kind: "foreign",
        palletId: id,
        orderId: foreign.orderId,
        planId: foreign.planId,
        truckId: foreign.truckId,
      });
      return;
    }

    const elsewhere = placed.find((item) => item.pallet.id.toUpperCase() === id);
    if (elsewhere) {
      setOutcome({
        kind: "outOfSequence",
        palletId: id,
        positionCode: elsewhere.position.code,
        step: elsewhere.loadingSequence,
      });
      return;
    }

    setOutcome({ kind: "unknown", palletId: id });
  };

  const openOverride = () => {
    setPin("");
    setReason("");
    setOverrideError(null);
    setConfirming(true);
  };

  const confirmManually = () => {
    if (!current) return;

    const supervisor = findSupervisor(pin);
    if (!supervisor) {
      setOverrideError("PIN not recognised");
      return;
    }
    if (!reason) {
      setOverrideError("Select a reason");
      return;
    }

    record("manual", current.pallet.id, {
      orderId: current.order.id,
      truckId: truck.id,
      supervisor: `${supervisor.id} ${supervisor.name}`,
      reason,
    });
    setConfirming(false);
    setOutcome(null);
  };

  const progress = total ? Math.round((done / total) * 100) : 0;

  return (
    <main className="page page--narrow">
      <div className="page__head">
        <div>
          <h1 className="page__title">Scan &amp; Verify</h1>
          <p className="page__subtitle">
            {planId} · Truck {truck.id} · {truck.destination}
          </p>
        </div>
        <div className="page__actions">
          <button className="btn btn--secondary" onClick={onBack}>
            Back to Load Plan
          </button>
          <button
            className="btn btn--primary btn--lg"
            onClick={onReviewFinalLoad}
            disabled={!complete}
          >
            Review Final Load
          </button>
        </div>
      </div>

      <div className="scanprogress">
        <span className="scanprogress__track">
          <span className="scanprogress__fill" style={{ width: `${progress}%` }} />
        </span>
        <span className="scanprogress__count">
          <strong>{done}</strong> / {total} loaded
        </span>
      </div>

      {complete ? (
        <section className="card scandone">
          <div className="card__body">
            <div className="scandone__icon">✓</div>
            <h2 className="scandone__title">All {total} pallets loaded</h2>
            <button className="btn btn--primary btn--lg" onClick={onReviewFinalLoad}>
              Review Final Load
            </button>
          </div>
        </section>
      ) : (
        current && (
          <section className="card scan">
            <div className="scan__strip" style={{ background: current.order.color }} />

            <div className="scan__grid">
              {/* ------------------------------------------------- the target */}
              <div className="scan__target">
                <div className="scan__step">
                  Step {done + 1} of {total}
                </div>
                <div className="scan__expected">{current.pallet.id}</div>

                <dl className="scan__facts">
                  <div>
                    <dt>Order</dt>
                    <dd>{current.order.id}</dd>
                  </div>
                  <div>
                    <dt>Truck</dt>
                    <dd>{truck.id}</dd>
                  </div>
                  <div>
                    <dt>Position</dt>
                    <dd className="coral">{current.position.code}</dd>
                  </div>
                </dl>

                <Barcode value={current.pallet.id} />
              </div>

              {/* ------------------------------------------------ the scanner */}
              <div className="scan__reader">
                <div
                  className={`scanner${
                    outcome
                      ? outcome.kind === "verified"
                        ? " scanner--ok"
                        : " scanner--wrong"
                      : ""
                  }`}
                >
                  <span className="scanner__corner scanner__corner--tl" />
                  <span className="scanner__corner scanner__corner--tr" />
                  <span className="scanner__corner scanner__corner--bl" />
                  <span className="scanner__corner scanner__corner--br" />
                  <span className="scanner__line" />

                  <span className="scanner__glyph" aria-hidden="true">
                    <svg viewBox="0 0 40 40" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
                      <path d="M6 6h5M34 6h-5M6 34h5M34 34h-5" />
                      <path d="M13 12v16M17 12v16M21 12v11M25 12v16M29 12v16" />
                    </svg>
                  </span>
                  <span className="scanner__prompt">Scan the pallet barcode</span>
                </div>

                <form
                  className="scan__form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    submit(entry);
                  }}
                >
                  <input
                    ref={inputRef}
                    className="input scan__input"
                    value={entry}
                    onChange={(event) => setEntry(event.target.value)}
                    placeholder="Scan or type pallet ID"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Scan pallet"
                  />
                  <button className="btn btn--primary" type="submit">
                    Verify
                  </button>
                </form>

                <button className="scan__override" onClick={openOverride}>
                  Confirm manually
                </button>
              </div>
            </div>

            {/* ------------------------------------------------------ result */}
            {outcome?.kind === "verified" && (
              <div className="result result--ok">
                <strong>Pallet verified</strong>
                <span>{outcome.palletId}</span>
              </div>
            )}

            {outcome && outcome.kind !== "verified" && (
              <div className="result result--wrong">
                <div className="result__headline">
                  Wrong pallet scanned: <b>{outcome.palletId}</b>
                </div>

                {outcome.kind === "foreign" && (
                  <div className="result__line">
                    <span>Belongs to</span>
                    <b>
                      {outcome.planId} · Truck {outcome.truckId}
                    </b>
                    <span>{outcome.orderId}</span>
                  </div>
                )}

                {outcome.kind === "outOfSequence" && (
                  <div className="result__line">
                    <span>On this plan at</span>
                    <b>{outcome.positionCode}</b>
                    <span>due at step {outcome.step}</span>
                  </div>
                )}

                {outcome.kind === "unknown" && (
                  <div className="result__line">
                    <span>Not on any active plan at this hub</span>
                  </div>
                )}

                <div className="result__line result__line--expected">
                  <span>Expected</span>
                  <b>{current.pallet.id}</b>
                  <span>
                    {current.order.id} · Position {current.position.code}
                  </span>
                </div>

                <button
                  className="btn btn--secondary btn--sm"
                  onClick={() => {
                    setOutcome(null);
                    inputRef.current?.focus();
                  }}
                >
                  Try Again
                </button>
              </div>
            )}
          </section>
        )
      )}

      {/* ------------------------------------------- supervisor authorisation */}
      {confirming && current && (
        <div className="modal" role="dialog" aria-modal="true">
          <div className="modal__box">
            <h3 className="modal__title">Manual verification</h3>
            <p className="modal__text">
              {current.pallet.id} · {current.order.id} · {truck.id} ·{" "}
              {current.position.code}
            </p>

            <label className="field">
              <span className="field__label">Supervisor PIN</span>
              <input
                className="input"
                type="password"
                inputMode="numeric"
                autoFocus
                value={pin}
                maxLength={6}
                onChange={(event) => {
                  setPin(event.target.value);
                  setOverrideError(null);
                }}
              />
            </label>

            <label className="field mt-8">
              <span className="field__label">Reason</span>
              <select
                className="input"
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value as ManualReason);
                  setOverrideError(null);
                }}
              >
                <option value="">Select a reason</option>
                {MANUAL_REASONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            {overrideError && <div className="modal__error">{overrideError}</div>}

            <div className="modal__actions">
              <button className="btn btn--secondary" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button
                className="btn btn--primary"
                onClick={confirmManually}
                disabled={!pin || !reason}
              >
                Authorise
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
