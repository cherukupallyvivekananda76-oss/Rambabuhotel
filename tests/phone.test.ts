import test from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, PhoneValidationError } from "@/lib/phone";

test("normalizes common Indian input formats to the same E.164 value", () => {
  const expected = "+919876543210";
  assert.equal(normalizePhone("+919876543210"), expected);
  assert.equal(normalizePhone("9876543210"), expected);
  assert.equal(normalizePhone("09876543210"), expected);
});

test("rejects invalid phone input", () => {
  assert.throws(() => normalizePhone("1234"), PhoneValidationError);
  assert.throws(() => normalizePhone("not a number"), PhoneValidationError);
});
