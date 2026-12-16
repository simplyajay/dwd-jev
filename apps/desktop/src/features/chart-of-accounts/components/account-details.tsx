import {
  ACCOUNT_TYPE_LABELS,
  accountTypeFromCode,
  type ChartOfAccountsSnapshot,
} from "@dwd-jev/shared";
import type { ReactNode } from "react";
import { DetailItem } from "@/components/detail-item";
import { JevSection } from "@/features/jev/components/jev-section";

interface AccountDetailsProps {
  title: string;
  account: ChartOfAccountsSnapshot;
  /** The other version of an update, to mark what differs. */
  compareTo?: ChartOfAccountsSnapshot;
  /** More fields, after the account's own. */
  children?: ReactNode;
}

/** An account, read-only. GSO shows only when the account has one, or had one. */
export function AccountDetails({ title, account, compareTo, children }: AccountDetailsProps) {
  const other = compareTo ?? account;
  const type = accountTypeFromCode(account.accountCode);

  return (
    <JevSection title={title}>
      <div className="grid grid-cols-3 gap-4">
        <DetailItem
          label="Account code"
          changed={account.accountCode !== other.accountCode}
          className="tabular-nums"
        >
          {account.accountCode}
        </DetailItem>
        <DetailItem label="Account name" changed={account.accountName !== other.accountName}>
          {account.accountName}
        </DetailItem>
        <DetailItem label="Type" changed={type !== accountTypeFromCode(other.accountCode)}>
          {type ? ACCOUNT_TYPE_LABELS[type] : "—"}
        </DetailItem>
        {(account.gso || other.gso) && (
          <DetailItem label="GSO" changed={account.gso !== other.gso}>
            {account.gso ?? "—"}
          </DetailItem>
        )}
        {children}
      </div>
    </JevSection>
  );
}
