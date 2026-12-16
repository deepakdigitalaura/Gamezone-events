// @vitest-environment node
import { expect, it } from "vitest";
import { dueNow, stripeEnabled } from "./stripe.server";

it("charges the deposit first, then the balance", () => {
  // Full payment: everything at once.
  expect(dueNow({ total: 500, amountPaid: 0, depositDue: 0 })).toBe(500);
  // Deposit plan: deposit now, rest later, nothing once it's settled.
  expect(dueNow({ total: 500, amountPaid: 0, depositDue: 150 })).toBe(150);
  expect(dueNow({ total: 500, amountPaid: 150, depositDue: 150 })).toBe(350);
  expect(dueNow({ total: 500, amountPaid: 500, depositDue: 150 })).toBe(0);
  // A deposit bigger than the total never overcharges.
  expect(dueNow({ total: 100, amountPaid: 0, depositDue: 150 })).toBe(100);
  expect(dueNow({ total: 99.99, amountPaid: 33.33, depositDue: 0 })).toBe(66.66);
});

it("stays off until the key exists", () => {
  expect(stripeEnabled()).toBe(!!process.env["STRIPE_SECRET_KEY"]);
});
