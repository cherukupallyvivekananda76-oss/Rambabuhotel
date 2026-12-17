import { parsePhoneNumber } from "libphonenumber-js";

export class PhoneValidationError extends Error {
  constructor() {
    super("Enter a valid phone number.");
    this.name = "PhoneValidationError";
  }
}

/** Normalize Indian national input and international input to a single E.164 key. */
export function normalizePhone(input: string): string {
  const value = input.trim().replace(/[().\s-]/g, "");
  if (!value || !/^\+?[\d]+$/.test(value)) throw new PhoneValidationError();
  try {
    const parsed = parsePhoneNumber(value, "IN");
    if (!parsed.isValid()) throw new PhoneValidationError();
    return parsed.number;
  } catch {
    throw new PhoneValidationError();
  }
}
