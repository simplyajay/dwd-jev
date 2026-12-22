import type { ChartOfAccounts } from "@dwd-jev/shared";

/** An account a picker offers; JEV rows offer only active ones. */
export type AccountOption = Pick<ChartOfAccounts, "id" | "accountCode" | "accountName" | "gso"> & {
  /** Only where inactive accounts are offered, e.g. the ledger. */
  inactive?: true;
};

/** The active accounts in code order. */
export function accountOptions(active: ChartOfAccounts[]): AccountOption[] {
  return active
    .map(({ id, accountCode, accountName, gso }) => ({ id, accountCode, accountName, gso }))
    .sort((a, b) => a.accountCode.localeCompare(b.accountCode));
}

const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");
// Codes match with or without their hyphens, in any letter case.
const bareCode = (text: string) => text.replaceAll("-", "").trim().toLowerCase();

/** Accounts whose code or name contains the text, keeping their order (the chart page skips GSO). */
export function searchChart<T extends Pick<ChartOfAccounts, "id" | "accountCode" | "accountName">>(
  accounts: T[],
  text: string,
): T[] {
  const found = new Set(
    matchAccounts(
      accounts.map(({ id, accountCode, accountName }) => ({
        id,
        accountCode,
        accountName,
        gso: null,
      })),
      text,
    ).map((option) => option.id),
  );
  return accounts.filter((account) => found.has(account.id));
}

/** Accounts whose code, name or GSO contains the text; those starting with it come first. */
export function matchAccounts(options: AccountOption[], text: string): AccountOption[] {
  const query = normalize(text);
  if (!query) return options;
  const code = bareCode(query);
  const words = query.split(" ");

  const starting: AccountOption[] = [];
  const containing: AccountOption[] = [];
  for (const option of options) {
    const optionCode = bareCode(option.accountCode);
    const name = normalize(option.accountName);
    const gso = normalize(option.gso ?? "");
    if ((code && optionCode.startsWith(code)) || name.startsWith(query) || gso.startsWith(query)) {
      starting.push(option);
    } else if (
      (code && optionCode.includes(code)) ||
      words.every((word) => name.includes(word)) ||
      gso.includes(query)
    ) {
      containing.push(option);
    }
  }
  return [...starting, ...containing];
}
