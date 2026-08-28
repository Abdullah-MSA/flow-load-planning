/**
 * Who is using the system.
 *
 * Not authentication — a fork. The customer declares a shipment; Flow plans and
 * loads it. They share the same order data and nothing else, so each route is
 * described here once and read by the shell, the header and the step bar.
 */

export type Role = "customer" | "staff";

export interface RoleOption {
  id: Role;
  /** What the role-selection screen calls it */
  name: string;
  /** One line, the difference between the two routes */
  hint: string;
  /** The compact indicator in the header */
  badge: string;
}

export const ROLES: RoleOption[] = [
  {
    id: "customer",
    name: "Customer",
    hint: "Declare and submit shipment details",
    badge: "Customer Portal",
  },
  {
    id: "staff",
    name: "Flow Staff",
    hint: "Plan, load and verify the shipment",
    badge: "Flow Operations",
  },
];

export const roleBadge = (role: Role): string =>
  ROLES.find((option) => option.id === role)?.badge ?? "";

/** The customer sees the two screens that belong to them, and no others. */
export const CUSTOMER_STEPS = ["Shipment Details", "Shipment Submitted"] as const;

/** The internal workflow, which starts where the customer's ends. */
export const STAFF_STEPS = [
  "Orders & Pallets",
  "AI Load Plan",
  "Scan & Verify",
  "Final Verification",
] as const;
