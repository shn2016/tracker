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

  if (/^[0-9][0-9,\s]*(?:\.[0-9]{1,2})?$/.test(text)) {
    return roundPrice(Number(text.replace(/[,\s]/g, "")));
  }

  const cents = text.match(/\b(\d{1,2})\s*c\b/i);
  if (cents) {
    return roundPrice(Number(cents[1]) / 100);
  }

  const money = text.match(
    /(?:A?\$|AUD\s*)\s*([0-9][0-9,\s]*(?:\.[0-9]{1,2})?)|([0-9][0-9,\s]*(?:\.[0-9]{1,2})?)\s*(?:AUD|dollars?)/i,
  );

  const raw = money?.[1] ?? money?.[2];
  if (!raw) {
    return null;
  }

  const normalized = raw.replace(/[,\s]/g, "");
  const parsed = Number(normalized);

  return Number.isFinite(parsed) ? roundPrice(parsed) : null;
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
