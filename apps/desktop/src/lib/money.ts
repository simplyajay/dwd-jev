// Form amounts are pesos as JS numbers (what the API takes); responses send cents.

const PESO_FORMAT = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatPesos(pesos: number): string {
  return PESO_FORMAT.format(pesos);
}

/** Typed text as pesos rounded to centavos; undefined when empty or not a number. */
export function parsePesos(text: string): number | undefined {
  const cleaned = text.replace(/,/g, "").trim();
  if (cleaned === "") return undefined;
  const value = Number(cleaned);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : undefined;
}

/** API cents as pesos, e.g. 500030n -> 5000.3. */
export function centsToPesos(cents: bigint): number {
  return Number(cents) / 100;
}

export function formatCents(cents: bigint): string {
  return formatPesos(centsToPesos(cents));
}

/** A balance signed toward the account's normal side: the other side shows in brackets. */
export function formatBalanceCents(cents: bigint): string {
  return cents < 0n ? `(${formatCents(-cents)})` : formatCents(cents);
}
