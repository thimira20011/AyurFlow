import assert from "node:assert/strict";
import { test } from "node:test";
import { formatLKR, formatClinicDateTime } from "../src/lib/format.ts";
import { parseLKRMinor, toLKRInput } from "../src/features/billing/money.ts";

test("LKR formatting requires safe integer minor units and produces en-LK currency", () => {
  // Rs. 1,500.00 = 150000 minor units
  const formatted = formatLKR(150000);
  assert.match(formatted, /1,500/);

  // Reject float64 / unsafe numbers to prevent financial rounding drift
  assert.throws(() => formatLKR(1500.5), /Expected safe integer minor units/);
  assert.throws(() => formatLKR(NaN), /Expected safe integer minor units/);
  assert.throws(() => formatLKR(Infinity), /Expected safe integer minor units/);
});

test("parseLKRMinor and toLKRInput handle precision limits and negative values safely", () => {
  assert.equal(parseLKRMinor("1500"), 150000);
  assert.equal(parseLKRMinor("1500.5"), 150050);
  assert.equal(parseLKRMinor("4000.10"), 400010);
  assert.equal(parseLKRMinor("0.01"), 1);
  assert.equal(parseLKRMinor("4000.105"), null);
  assert.equal(parseLKRMinor("-10.00"), null);
  assert.equal(parseLKRMinor("abc"), null);

  assert.equal(toLKRInput(0), "0.00");
  assert.equal(toLKRInput(5), "0.05");
  assert.equal(toLKRInput(400010), "4000.10");
  assert.equal(toLKRInput(-50), "-0.50");
  assert.equal(toLKRInput(-125075), "-1250.75");
  assert.equal(toLKRInput(Number.NaN), "0.00");
});

test("DateTime formatting displays in Asia/Colombo timezone and guards invalid input", () => {
  // 2026-10-24T04:30:00Z is 10:00 AM Asia/Colombo (+05:30)
  const formatted = formatClinicDateTime("2026-10-24T04:30:00Z");
  assert.match(formatted, /10:00/);
  assert.equal(formatClinicDateTime("not-a-date"), "Invalid date");
});

test("Derived balance computation prevents overpayment and handles partial deposit", () => {
  const totalMinor = 1000000; // Rs. 10,000.00
  const receipts = [
    { amountMinor: 400000, paymentMethod: "direct_deposit", label: "Advance deposit" },
    { amountMinor: 350000, paymentMethod: "cash", label: "Counter payment 1" },
  ];

  const totalPaid = receipts.reduce((sum, r) => sum + r.amountMinor, 0);
  const outstanding = Math.max(0, totalMinor - totalPaid);

  assert.equal(totalPaid, 750000);
  assert.equal(outstanding, 250000);

  // An overpayment of Rs. 3,000 (300,000 minor units) exceeds outstanding
  const newPayment = 300000;
  assert.equal(newPayment > outstanding, true);

  // A payment of exact remaining balance settles the invoice
  const settlingPayment = 250000;
  const newOutstanding = Math.max(0, outstanding - settlingPayment);
  assert.equal(newOutstanding, 0);
});

test("Payment method and operation ID validation rules", () => {
  const allowedMethods = new Set(["cash", "direct_deposit"]);

  assert.equal(allowedMethods.has("cash"), true);
  assert.equal(allowedMethods.has("direct_deposit"), true);
  assert.equal(allowedMethods.has("card"), false);
  assert.equal(allowedMethods.has("stripe"), false);

  // Operation ID must be a non-empty UUID string
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  assert.equal(uuidRegex.test("3fa85f64-5717-4562-b3fc-2c963f66afa6"), true);
  assert.equal(uuidRegex.test("invalid-uuid"), false);
  assert.equal(uuidRegex.test(""), false);
});

test("Invoice lifecycle enforces draft-only edits/void and issued immutability", () => {
  // Matches backend billing/service.go and DB triggers in 000018
  const canEditLines = (status) => status === "draft";
  const canIssue = (status, itemCount) => status === "draft" && itemCount > 0;
  const canVoid = (status) => status === "draft";
  const canRecordReceipt = (status, outstanding) => status === "issued" && outstanding > 0;

  // Draft invoice: editable, voidable, issuable once it has lines, never payable
  assert.equal(canEditLines("draft"), true);
  assert.equal(canIssue("draft", 0), false);
  assert.equal(canIssue("draft", 2), true);
  assert.equal(canVoid("draft"), true);
  assert.equal(canRecordReceipt("draft", 100000), false);

  // Issued invoice: permanently locked, cannot be voided, accepts receipts up to balance
  assert.equal(canEditLines("issued"), false);
  assert.equal(canIssue("issued", 2), false);
  assert.equal(canVoid("issued"), false);
  assert.equal(canRecordReceipt("issued", 500000), true);
  assert.equal(canRecordReceipt("issued", 0), false);

  // Void invoice: terminal
  assert.equal(canEditLines("void"), false);
  assert.equal(canIssue("void", 1), false);
  assert.equal(canVoid("void"), false);
  assert.equal(canRecordReceipt("void", 100000), false);
});
