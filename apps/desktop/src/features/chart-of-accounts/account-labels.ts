import { ACCOUNT_TYPE_LABELS, type AccountType, type EntryType } from "@dwd-jev/shared";

export const SIDE_LABELS: Record<EntryType, string> = { debit: "Debit", credit: "Credit" };

/** The type as a table shows it, e.g. "Asset · Contra". */
export const accountTypeText = ({
  accountType,
  isContra,
}: {
  accountType: AccountType;
  isContra: boolean;
}) =>
  isContra ? `${ACCOUNT_TYPE_LABELS[accountType]} · Contra` : ACCOUNT_TYPE_LABELS[accountType];
