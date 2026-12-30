import { z } from "zod";

export const RoleSchema = z.enum(["administrator", "user"]);
export type Role = z.infer<typeof RoleSchema>;

export const StatusSchema = z.enum(["awaiting_approval", "active", "inactive"]);
export type Status = z.infer<typeof StatusSchema>;

export const EntryTypeSchema = z.enum(["debit", "credit"]);
export type EntryType = z.infer<typeof EntryTypeSchema>;

export const JournalTypeSchema = z.enum(["crj", "cdj", "gj", "ckdj", "msij"]);
export type JournalType = z.infer<typeof JournalTypeSchema>;

export const JOURNAL_TYPE_LABELS: Record<JournalType, string> = {
  crj: "Cash Receipts Journal",
  cdj: "Cash Disbursement Journal",
  gj: "General Journal",
  ckdj: "Check Disbursement Journal",
  msij: "Materials and Supplies Issuance Journal",
};

// Short codes as printed in ledger references, e.g. "CkDJ 05".
export const JOURNAL_TYPE_CODES: Record<JournalType, string> = {
  crj: "CRJ",
  cdj: "CDJ",
  gj: "GJ",
  ckdj: "CkDJ",
  msij: "MSIJ",
};

// How a CkDJ disbursement was paid: check, or cash through the bank (ADA).
export const CkdjModeSchema = z.enum(["check", "cash"]);
export type CkdjMode = z.infer<typeof CkdjModeSchema>;

export const CKDJ_MODE_LABELS: Record<CkdjMode, string> = {
  check: "Check",
  cash: "Cash",
};

export const DocumentCodeSchema = z.enum(["po", "bur", "or", "inv", "ar", "rcd", "ris", "lr"]);
export type DocumentCode = z.infer<typeof DocumentCodeSchema>;

export const DOCUMENT_CODE_LABELS: Record<DocumentCode, string> = {
  po: "Purchase Order",
  bur: "Budget Utilization Report",
  or: "Official Receipt",
  inv: "Invoice",
  ar: "Acknowledgement Receipt",
  rcd: "Report on Collection and Deposits",
  ris: "Requisition and Issue Slip",
  lr: "Liquidation Report",
};

// JEVs are deleted for good; accounts are deactivated and can be reactivated.
export const AuditActionSchema = z.enum([
  "create",
  "update",
  "delete",
  "deactivate",
  "reactivate",
  "import",
]);
export type AuditAction = z.infer<typeof AuditActionSchema>;

// Not a DB enum (see AuditLog in schema.prisma); add new document types here.
export const DocumentTypeSchema = z.enum(["jev", "account"]);
export type DocumentType = z.infer<typeof DocumentTypeSchema>;

// Temporary names. The type is derived from the account code's first digit.
export const AccountTypeSchema = z.enum([
  "asset",
  "liability",
  "equity",
  "revenue",
  "expense",
]);
export type AccountType = z.infer<typeof AccountTypeSchema>;

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  asset: "Asset",
  liability: "Liability",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expense",
};

export const ImportSkipReasonSchema = z.enum(["exists", "inactive"]);
export type ImportSkipReason = z.infer<typeof ImportSkipReasonSchema>;

// The side that increases the account's balance.
export const ACCOUNT_TYPE_NORMAL_BALANCE: Record<AccountType, EntryType> = {
  asset: "debit",
  liability: "credit",
  equity: "credit",
  revenue: "credit",
  expense: "debit",
};
