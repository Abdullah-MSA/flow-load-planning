import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ACCOUNT, ORDERS, TRUCK, planIdFor } from "../data/dataset";
import { ROLES } from "../data/roles";
import { updateOrder } from "../data/orderEdits";
import { buildSubmission, submittableOrders } from "../data/submission";
import { arrangeLoad } from "../engine/arrangement";
import { planFleet } from "../engine/fleet";
import { completedOrders } from "../engine/fixtures";
import { bestPlan } from "../engine/optimizer";
import type { ScanEvent } from "../engine/verification";
import CustomerAccount from "./CustomerAccount";
import FinalVerification from "./FinalVerification";
import LoadPlan from "./LoadPlan";
import OrderStaging from "./OrderStaging";
import RoleSelect from "./RoleSelect";
import ScanVerification from "./ScanVerification";
import ShipmentSubmitted from "./ShipmentSubmitted";

/**
 * Screens rendered to markup.
 *
 * Server rendering runs the component tree without running effects, which is
 * exactly what is wanted here: the three.js canvases never start, so what is
 * being checked is that each screen is wired to the right data and shows what
 * the route it belongs to is supposed to show — not that WebGL works.
 */

const noop = () => {};
const complete = completedOrders();
const plan = bestPlan(complete, TRUCK)!;
const placed = arrangeLoad(plan, TRUCK);
const planId = planIdFor(TRUCK.id);
const fleet = planFleet(complete, TRUCK);

const scanAll = (): ScanEvent[] =>
  placed.map((item) => ({
    expectedId: item.pallet.id,
    scannedId: item.pallet.id,
    result: "verified" as const,
    sequence: item.loadingSequence,
    at: item.loadingSequence,
  }));

// ------------------------------------------------------------- the way in

describe("role selection", () => {
  const html = renderToStaticMarkup(<RoleSelect onChoose={noop} />);

  it("asks the one question it exists to ask", () => {
    expect(html).toContain("How would you like to continue?");
  });

  it("offers the customer and the dock, and nothing else", () => {
    expect(html).toContain("Customer");
    expect(html).toContain("Flow Staff");
    expect(ROLES).toHaveLength(2);
  });

  it("carries no step indicator, because no route has been chosen", () => {
    expect(html).not.toContain("Orders &amp; Pallets");
    expect(html).not.toContain("AI Load Plan");
  });
});

// ---------------------------------------------------------- customer route

describe("the customer route", () => {
  const incomplete = renderToStaticMarkup(
    <CustomerAccount
      account={ACCOUNT}
      orders={ORDERS}
      truck={TRUCK}
      submitted={false}
      onOrdersChange={noop}
      onSubmit={noop}
    />,
  );

  it("presents the company account rather than a line of text", () => {
    expect(incomplete).toContain("Al Saif Steel Transport");
    expect(incomplete).toContain("Abdullah Saif");
    expect(incomplete).toContain("Steel and iron transportation");
    expect(incomplete).toContain("ACC-4471");
    expect(incomplete).toContain("account__avatar");
  });

  it("shows the custom-pallet order as incomplete, not validated", () => {
    expect(incomplete).toContain("Incomplete");
    expect(incomplete).toContain("Custom pallet data incomplete");
    expect(incomplete).toContain("Dimensions required");
    expect(incomplete).toContain("Weight required");
  });

  it("blocks submission while that order is unfinished", () => {
    expect(incomplete).toContain("Submit Shipment Details");
    // the disabled attribute rides on the submit button
    expect(incomplete).toMatch(/Submit Shipment Details[\s\S]{0,40}$|disabled/);
    expect(incomplete).toContain("disabled");
  });

  it("never offers the old planning wording", () => {
    expect(incomplete).not.toContain("Continue to Initial Plan");
  });

  it("shows no internal operational step anywhere on the screen", () => {
    for (const internal of ["AI Load Plan", "Scan &amp; Verify", "Final Verification"]) {
      expect(incomplete).not.toContain(internal);
    }
  });

  it("releases the button once every order is declared", () => {
    const ready = renderToStaticMarkup(
      <CustomerAccount
        account={ACCOUNT}
        orders={complete}
        truck={TRUCK}
        submitted={false}
        onOrdersChange={noop}
        onSubmit={noop}
      />,
    );
    expect(ready).toContain("Ready to submit");
    expect(ready).not.toContain("disabled");
  });

  it("marks the orders as submitted once they have been handed over", () => {
    const sent = renderToStaticMarkup(
      <CustomerAccount
        account={ACCOUNT}
        orders={complete}
        truck={TRUCK}
        submitted
        onOrdersChange={noop}
        onSubmit={noop}
      />,
    );
    expect(sent).toContain("Submitted");
  });
});

describe("the handover receipt", () => {
  const submission = buildSubmission(ACCOUNT.id, submittableOrders(complete), 1, 0);
  const html = renderToStaticMarkup(
    <ShipmentSubmitted account={ACCOUNT} submission={submission} onEdit={noop} />,
  );

  it("confirms the shipment reached Flow", () => {
    expect(html).toContain("Shipment submitted to Flow");
  });

  it("quotes the reference, the order count and the status", () => {
    expect(html).toContain("SHP-4471-01");
    expect(html).toContain("Orders submitted");
    expect(html).toContain("Received by Flow");
  });

  it("does not push the customer into the internal workflow", () => {
    expect(html).not.toContain("Generate AI Load Plan");
    expect(html).not.toContain("Start Physical Loading");
  });
});

// ------------------------------------------------------------- staff route

describe("operations — orders and pallets", () => {
  const submission = buildSubmission(ACCOUNT.id, submittableOrders(complete), 1, 0);
  const html = renderToStaticMarkup(
    <OrderStaging
      orders={complete}
      truck={TRUCK}
      submission={submission}
      onGenerate={noop}
    />,
  );

  it("shows the shipment the customer submitted", () => {
    expect(html).toContain("SHP-4471-01");
    expect(html).toContain("5 orders received");
  });

  it("lists every order with its id, pallet count, types and status", () => {
    for (const order of complete) {
      expect(html).toContain(order.id);
    }
    expect(html).toContain("9 pallets");
    expect(html).toContain("Validated");
    expect(html).toContain("orderlist__summary");
  });

  it("keeps the 3D staging view and the order list side by side", () => {
    expect(html).toContain("staging__stage");
    expect(html).toContain("staging__side");
    expect(html).toContain("threeview");
  });

  it("does not lay every pallet id out before anything is clicked", () => {
    expect(html).not.toContain("palletchip");
  });

  it("says so plainly when nothing has been submitted yet", () => {
    const waiting = renderToStaticMarkup(
      <OrderStaging orders={complete} truck={TRUCK} submission={null} onGenerate={noop} />,
    );
    expect(waiting).toContain("Awaiting customer submission");
  });
});

describe("operations — the load plan", () => {
  const html = renderToStaticMarkup(
    <LoadPlan
      plan={plan}
      truck={TRUCK}
      placed={placed}
      planId={planId}
      fleet={fleet}
      activeTruck={0}
      onSelectTruck={noop}
      onBack={noop}
      onStartLoading={noop}
    />,
  );

  it("leads on pallets, rows, complete orders and split orders", () => {
    expect(html).toContain("Pallets");
    expect(html).toContain("Rows");
    expect(html).toContain("Complete Orders");
    expect(html).toContain("Split Orders");
  });

  it("states the pallet and row counts separately, not as a fraction", () => {
    expect(html).toContain(">27<");
    expect(html).toContain("27 pallets · 11 rows");
    expect(html).not.toContain("/11 rows");
  });

  it("hides the deferred figure when nothing was deferred", () => {
    expect(html).not.toContain("deferred</span>");
  });

  it("reports the plan as validated and unlocks physical loading", () => {
    expect(html).toContain("Plan Validated");
    // the button itself carries no disabled attribute (the playback controls do,
    // which is why this looks at the button rather than the whole page)
    expect(html).toContain('<button class="btn btn--primary btn--lg">Start Physical Loading');
    expect(html).not.toContain("checks to resolve");
    expect(html).not.toContain("planblocks");
  });
});

describe("operations — scan and verify", () => {
  const html = renderToStaticMarkup(
    <ScanVerification
      truck={TRUCK}
      planId={planId}
      placed={placed}
      events={[]}
      onScan={noop}
      onBack={noop}
      onReviewFinalLoad={noop}
    />,
  );

  it("looks like a barcode workflow rather than a text box", () => {
    expect(html).toContain("Scan the pallet barcode");
    expect(html).toContain("scanner__line");
    expect(html).toContain("scanner__corner");
    expect(html).toContain("barcode__bars");
  });

  it("puts the expected pallet, order, truck and position in front of the loader", () => {
    const first = placed[0];
    expect(html).toContain(first.pallet.id);
    expect(html).toContain(first.order.id);
    expect(html).toContain(TRUCK.id);
    expect(html).toContain(first.position.code);
    expect(html).toContain(`Step 1 of ${placed.length}`);
  });

  it("keeps manual entry available as a fallback", () => {
    expect(html).toContain("Scan or type pallet ID");
    expect(html).toContain("Confirm manually");
  });
});

describe("operations — final verification", () => {
  it("blocks dispatch while pallets are outstanding", () => {
    const html = renderToStaticMarkup(
      <FinalVerification
        plan={plan}
        truck={TRUCK}
        planId={planId}
        placed={placed}
        events={[]}
        onBack={noop}
      />,
    );
    expect(html).toContain("Dispatch blocked");
    expect(html).toContain("Confirm Dispatch");
    expect(html).toContain("disabled");
    expect(html).toContain("Outstanding");
  });

  it("distinguishes scanned, manually verified and outstanding", () => {
    const events = scanAll();
    events[0] = {
      ...events[0],
      result: "manual",
      orderId: placed[0].order.id,
      truckId: TRUCK.id,
      supervisor: "SUP-207 R. Haddad",
      reason: "Damaged label",
    };

    const html = renderToStaticMarkup(
      <FinalVerification
        plan={plan}
        truck={TRUCK}
        planId={planId}
        placed={placed}
        events={events}
        onBack={noop}
      />,
    );

    expect(html).toContain("Scanned");
    expect(html).toContain("Manually Verified");
    expect(html).toContain("Outstanding");
    expect(html).toContain("Manual verifications");
    expect(html).toContain("SUP-207 R. Haddad");
    expect(html).toContain("Damaged label");
    expect(html).toContain("Ready for Dispatch");
  });

  it("hides the deferred figure when nothing was deferred", () => {
    const html = renderToStaticMarkup(
      <FinalVerification
        plan={plan}
        truck={TRUCK}
        planId={planId}
        placed={placed}
        events={scanAll()}
        onBack={noop}
      />,
    );
    expect(html).not.toContain("Deferred Orders");
    expect(html).toContain("Split Orders");
  });
});

// ------------------------------------------------------- units and limits

describe("the customer asks in centimetres", () => {
  const html = renderToStaticMarkup(
    <CustomerAccount
      account={ACCOUNT}
      orders={ORDERS}
      truck={TRUCK}
      submitted={false}
      onOrdersChange={noop}
      onSubmit={noop}
    />,
  );

  it("labels every dimension in cm, never mm", () => {
    expect(html).toContain("Length");
    expect(html).toContain("Width");
    expect(html).toContain("Height");
    expect(html).toContain("<em>cm</em>");
    expect(html).not.toContain("<em>mm</em>");
  });

  it("shows a stored millimetre value as centimetres", () => {
    // 1500 x 1150 x 1900 mm, weight still missing so the card opens itself
    const measured = updateOrder(complete, "ORD-1005", {
      groups: [
        { type: "C", count: 2, lengthMm: 1500, widthMm: 1150, heightMm: 1900, weightKg: null },
      ],
    });
    const open = renderToStaticMarkup(
      <CustomerAccount
        account={ACCOUNT}
        orders={measured}
        truck={TRUCK}
        submitted={false}
        onOrdersChange={noop}
        onSubmit={noop}
      />,
    );
    expect(open).toContain('value="150"');
    expect(open).toContain('value="115"');
    expect(open).toContain('value="190"');
    expect(open).not.toContain('value="1500"');
    expect(open).not.toContain('value="1900"');
  });

  it("caps each field at the booked trailer's own inside", () => {
    expect(html).toContain(`max="${TRUCK.innerLengthMm / 10}"`);
    expect(html).toContain(`max="${TRUCK.innerWidthMm / 10}"`);
    expect(html).toContain(`max="${TRUCK.innerHeightMm / 10}"`);
  });
});

describe("a pallet bigger than the trailer", () => {
  const oversized = updateOrder(complete, "ORD-1005", {
    groups: [
      {
        type: "C",
        count: 1,
        lengthMm: 1500,
        widthMm: 1150,
        heightMm: TRUCK.innerHeightMm + 500,
        weightKg: 900,
      },
    ],
  });

  const html = renderToStaticMarkup(
    <CustomerAccount
      account={ACCOUNT}
      orders={oversized}
      truck={TRUCK}
      submitted={false}
      onOrdersChange={noop}
      onSubmit={noop}
    />,
  );

  it("says which dimension is over, in centimetres", () => {
    expect(html).toContain("exceeds truck height");
    expect(html).toContain(`${TRUCK.innerHeightMm / 10} cm`);
  });

  it("marks the offending field", () => {
    expect(html).toContain("field--over");
  });

  it("refuses to let the shipment be submitted", () => {
    expect(html).toContain("disabled");
  });
});

describe("a shipment spread over two trailers", () => {
  const crowded = updateOrder(complete, "ORD-1005", {
    groups: [
      { type: "C", count: 4, lengthMm: 1500, widthMm: 1150, heightMm: 1900, weightKg: 1180 },
    ],
  });
  const twoTruckFleet = planFleet(crowded, TRUCK);
  const first = twoTruckFleet.loads[0];

  const html = renderToStaticMarkup(
    <LoadPlan
      plan={first.plan}
      truck={first.truck}
      placed={arrangeLoad(first.plan, first.truck)}
      planId={planIdFor(first.truck.id)}
      fleet={twoTruckFleet}
      activeTruck={0}
      onSelectTruck={noop}
      onBack={noop}
      onStartLoading={noop}
    />,
  );

  it("offers a switch between the two trailers", () => {
    expect(html).toContain("Truck T-04");
    expect(html).toContain("Truck T-05");
    expect(html).toContain('aria-label="Truck"');
  });

  it("shows only the pallets on the trailer being looked at", () => {
    const second = twoTruckFleet.loads[1];
    for (const item of arrangeLoad(second.plan, second.truck)) {
      expect(html).not.toContain(`>${item.pallet.id}<`);
    }
  });

  it("says where the order truck one turned down actually went", () => {
    expect(html).toContain("ORD-1005");
    expect(html).toContain("Moved whole to the second trailer");
  });

  it("shows no truck switch when one trailer carried everything", () => {
    const single = renderToStaticMarkup(
      <LoadPlan
        plan={plan}
        truck={TRUCK}
        placed={placed}
        planId={planId}
        fleet={fleet}
        activeTruck={0}
        onSelectTruck={noop}
        onBack={noop}
        onStartLoading={noop}
      />,
    );
    expect(single).not.toContain('aria-label="Truck"');
  });
});

describe("the customer's own mark", () => {
  const html = renderToStaticMarkup(
    <CustomerAccount
      account={ACCOUNT}
      orders={ORDERS}
      truck={TRUCK}
      submitted={false}
      onOrdersChange={noop}
      onSubmit={noop}
    />,
  );

  it("stands in for the company by name, not by initials", () => {
    expect(html).toContain('aria-label="Al Saif Steel Transport"');
    expect(html).not.toContain(">AS<");
  });

  it("borrows nothing from Flow's own palette", () => {
    const mark = html.split('role="img"')[1].split("</svg>")[0];
    for (const flowColour of ["#F43F46", "#f43f46", "coral"]) {
      expect(mark).not.toContain(flowColour);
    }
  });
});
