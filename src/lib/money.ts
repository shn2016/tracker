// Digits with optional comma grouping ("2,278") and up to 2 decimals, and the amount
// must not run straight into more digits: "$2,278 18V" is 2278 (not 227818) and
// "$37.999" is rejected rather than truncated.
// A single space is allowed only right after a grouping comma or right before the
// decimal point, because pages often split a price across elements: "$2," + "278" or
// "$2,278" + ".99" (the text is whitespace-collapsed before matching).
const AMOUNT = String.raw`(\d{1,3}(?:, ?\d{3})+|\d+)(?: ?\.(\d{1,2}))?(?!\d|[.,]\d)`;
const CURRENCY_AMOUNT = new RegExp(
  String.raw`(?:A?\$|\bAUD)\s*${AMOUNT}|(?<![\d.,])${AMOUNT}\s*(?:AUD|dollars?)\b`,
  "gi",
);

/**
 * Parses one price from machine values ("449.00", 3599) or display text ("$1,299.95").
 *
 * Returns null rather than guessing when the text is ambiguous, e.g. "Was $45.99 Now
 * $37.99" or "$24.74 Save 50c": callers fall back to other price sources, and a failed
 * check is better than recording the wrong price.
 */
export function parseMoney(input: unknown): number | null {
  if (typeof input === "number" && Number.isFinite(input)) {
    return roundPrice(input);
  }

  if (typeof input !== "string") {
    return null;
  }

  const text = input.replace(/\s+/g, " ").trim();
  if (!text) {
    return null;
  }

  // Machine-formatted values (JSON-LD, meta content): a bare number, nothing else.
  if (/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(text)) {
    return roundPrice(Number(text.replace(/,/g, "")));
  }

  // A price shown in cents only counts when that's the whole text ("99c"), never a
  // fragment like "60c per tablet" next to the real price.
  const cents = text.match(/^(\d{1,2})\s*c$/i);
  if (cents) {
    return roundPrice(Number(cents[1]) / 100);
  }

  const amounts = new Set<number>();
  const centsFragments = text.match(/(?<![\d.,$])\d{1,2}\s*c\b/gi) ?? [];
  for (const match of text.matchAll(CURRENCY_AMOUNT)) {
    const whole = match[1] ?? match[3];
    const fraction = match[1] !== undefined ? match[2] : match[4];
    amounts.add(roundPrice(Number(`${whole.replace(/[, ]/g, "")}.${fraction ?? "0"}`)));
  }

  if (amounts.size !== 1 || centsFragments.length) {
    return null;
  }

  return amounts.values().next().value ?? null;
}

export function formatCurrency(value: number, currency = "AUD"): string {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency,
  }).format(value);
}

export function roundPrice(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
