import { z } from "zod";
import {
  AccountTypeSchema,
  CkdjModeSchema,
  EntryTypeSchema,
  type CkdjMode,
  JournalTypeSchema,
  type JournalType,
} from "../enums.js";
import { strictQuery } from "../query.js";

// Order of the journal rows within a month.
export const LEDGER_JOURNAL_ORDER: readonly JournalType[] = [
  "crj",
  "ckdj",
  "cdj",
  "msij",
  "gj",
];

// CkDJ is split into one row per mode, in this order.
export const LEDGER_CKDJ_MODE_ORDER: readonly CkdjMode[] = ["check", "cash"];

const ledgerAccountId = z.uuid({
  error: (issue) => (issue.input ? "Invalid account id." : "Please select an account."),
});

const ledgerYear = z.coerce
  .number({ error: "Please enter a valid year." })
  .int("Please enter a valid year.")
  .min(1000, "Please enter a valid year.")
  .max(9999, "Please enter a valid year.");

export const LedgerQuerySchema = strictQuery({
  chartOfAccountsId: ledgerAccountId,
  year: ledgerYear,
});
export type LedgerQuery = z.infer<typeof LedgerQuerySchema>;

// The JEVs behind one month and journal row. The beginning-balance JEV is left
// out; open it by the beginningBalance.jevId of the ledger instead.
// ckdjMode narrows a CkDJ row to one mode; without it both are listed.
export const LedgerEntriesQuerySchema = strictQuery({
  chartOfAccountsId: ledgerAccountId,
  year: ledgerYear,
  month: z.coerce
    .number({ error: "Month must be 1 to 12." })
    .int("Month must be 1 to 12.")
    .min(1, "Month must be 1 to 12.")
    .max(12, "Month must be 1 to 12."),
  journalType: z.enum(JournalTypeSchema.options, { error: "Invalid journal type." }),
  ckdjMode: z.enum(CkdjModeSchema.options, { error: "Invalid CkDJ mode." }).optional(),
}).superRefine((query, ctx) => {
  if (query.ckdjMode && query.journalType !== "ckdj") {
    ctx.addIssue({
      code: "custom",
      path: ["ckdjMode"],
      message: "ckdjMode only applies to CkDJ.",
    });
  }
});
export type LedgerEntriesQuery = z.infer<typeof LedgerEntriesQuerySchema>;

// Amounts are in cents. Balances are signed toward the account's normal
// side: negative means the balance is on the other side.
const cents = z.coerce.bigint();

export const LedgerAccountSchema = z.object({
  id: z.uuid(),
  accountCode: z.string(),
  accountName: z.string(),
  accountType: AccountTypeSchema,
  isContra: z.boolean(),
  normalBalance: EntryTypeSchema,
  deactivatedAt: z.coerce.date().nullable(),
});
export type LedgerAccount = z.infer<typeof LedgerAccountSchema>;

export const LedgerBeginningBalanceSchema = z.object({
  jevId: z.uuid(),
  debit: cents,
  credit: cents,
  balance: cents,
});
export type LedgerBeginningBalance = z.infer<typeof LedgerBeginningBalanceSchema>;

export const LedgerRowSchema = z.object({
  journalType: JournalTypeSchema,
  // Set on CkDJ rows only.
  ckdjMode: CkdjModeSchema.nullable(),
  entryType: EntryTypeSchema,
  amount: cents,
});
export type LedgerRow = z.infer<typeof LedgerRowSchema>;

export const LedgerMonthSchema = z.object({
  month: z.number().int(),
  rows: z.array(LedgerRowSchema),
  debitTotal: cents,
  creditTotal: cents,
  // Balance at the end of the month.
  balance: cents,
});
export type LedgerMonth = z.infer<typeof LedgerMonthSchema>;

// One account for one year. Each year starts from its beginning-balance JEV;
// earlier years are never added in.
export const LedgerSchema = z.object({
  account: LedgerAccountSchema,
  year: z.number().int(),
  beginningBalance: LedgerBeginningBalanceSchema.nullable(),
  // Only months with entries.
  months: z.array(LedgerMonthSchema),
  // For the year, including the beginning balance.
  debitTotal: cents,
  creditTotal: cents,
  balance: cents,
});
export type Ledger = z.infer<typeof LedgerSchema>;

export const LedgerEntrySchema = z.object({
  jevId: z.uuid(),
  jevNumber: z.string(),
  jevDate: z.iso.date(),
  description: z.string(),
  debit: cents,
  credit: cents,
});
export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;
