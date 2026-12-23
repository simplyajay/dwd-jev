import { z } from "zod";
import {
  ACCOUNT_TYPE_NORMAL_BALANCE,
  AccountTypeSchema,
  EntryTypeSchema,
  ImportSkipReasonSchema,
  type AccountType,
  type EntryType,
} from "../enums.js";
import { ConfirmPasswordInputSchema, UserRefWithPositionSchema } from "./user.js";

const ACCOUNT_TYPE_BY_FIRST_DIGIT: Record<string, AccountType> = {
  "1": "asset",
  "2": "liability",
  "3": "equity",
  "4": "revenue",
  "5": "expense",
};

// Null when the code's first character isn't 1 to 5.
export const accountTypeFromCode = (accountCode: string): AccountType | null =>
  ACCOUNT_TYPE_BY_FIRST_DIGIT[accountCode.charAt(0)] ?? null;

// A contra account takes the side opposite its type's, e.g. a credit for
// Allowance for Impairment (an asset).
export const normalBalanceOf = (
  accountType: AccountType,
  isContra: boolean,
): EntryType => {
  const normal = ACCOUNT_TYPE_NORMAL_BALANCE[accountType];
  if (!isContra) return normal;
  return normal === "debit" ? "credit" : "debit";
};

// Uppercase letters and digits after a leading 1 to 5, optionally grouped by
// single hyphens: "10101010", "1-01-01-010" or "40202090-99A".
const ACCOUNT_CODE_PATTERN = /^[1-5](?:-?[0-9A-Z])*$/;

export const ChartOfAccountsSchema = z.object({
  id: z.uuid(),
  accountCode: z.string(),
  accountName: z.string(),
  gso: z.string().nullable(),
  isContra: z.boolean(),
  accountType: AccountTypeSchema,
  // From accountType and isContra.
  normalBalance: EntryTypeSchema,
  createdAt: z.coerce.date(),
  createdBy: UserRefWithPositionSchema,
  lastUpdatedAt: z.coerce.date(),
  lastUpdatedBy: UserRefWithPositionSchema,
  // Both null while the account is active.
  deactivatedAt: z.coerce.date().nullable(),
  deactivatedBy: z.uuid().nullable(),
});
export type ChartOfAccounts = z.infer<typeof ChartOfAccountsSchema>;

const ChartOfAccountsFieldsSchema = z.object({
  accountCode: z
    .string({ error: "Please enter account code." })
    .trim()
    .toUpperCase()
    .min(1, { error: "Please enter account code.", abort: true })
    .regex(
      ACCOUNT_CODE_PATTERN,
      "Account code must start with 1 to 5 and contain only letters, digits and single hyphens.",
    ),
  accountName: z
    .string({ error: "Please enter account name." })
    .trim()
    .min(1, "Please enter account name."),
  // Unique when set. Leaving it out (or blank) clears it.
  gso: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .transform((gso) => gso || null),
  // Leaving it out means false, also on update.
  isContra: z.boolean({ error: "Contra must be true or false." }).default(false),
});

// Create and update both take the full account plus the admin's password.
export const CreateChartOfAccountsInputSchema = ChartOfAccountsFieldsSchema.extend(
  ConfirmPasswordInputSchema.shape,
);
export type CreateChartOfAccountsInput = z.infer<typeof CreateChartOfAccountsInputSchema>;

export const UpdateChartOfAccountsInputSchema = CreateChartOfAccountsInputSchema;
export type UpdateChartOfAccountsInput = z.infer<typeof UpdateChartOfAccountsInputSchema>;

// Content only; the type is derived from accountCode.
export const ChartOfAccountsSnapshotSchema = z.object({
  accountCode: z.string(),
  accountName: z.string(),
  gso: z.string().nullable(),
  // Missing from snapshots saved before contra accounts existed.
  isContra: z.boolean().default(false),
});
export type ChartOfAccountsSnapshot = z.infer<typeof ChartOfAccountsSnapshotSchema>;

// beforeData is null on the revision written when the account is created.
export const ChartOfAccountsRevisionSchema = z.object({
  id: z.uuid(),
  chartOfAccountsId: z.uuid(),
  beforeData: ChartOfAccountsSnapshotSchema.nullable(),
  afterData: ChartOfAccountsSnapshotSchema,
  updatedBy: UserRefWithPositionSchema,
  updatedAt: z.coerce.date(),
  // Set when the account was added by an import.
  importId: z.uuid().nullable(),
});
export type ChartOfAccountsRevision = z.infer<typeof ChartOfAccountsRevisionSchema>;

export const MAX_IMPORT_ACCOUNTS = 5000;

export const ImportChartOfAccountsRowSchema = ChartOfAccountsFieldsSchema;
// What the desktop sends per row, before trimming.
export type ImportChartOfAccountsRow = z.input<typeof ImportChartOfAccountsRowSchema>;

// Stops at the first bad row and names it, so a broken file gives one message.
// Row 1 is the first item in the array.
const ImportRowsSchema = z
  .array(z.unknown(), { error: "Please provide the accounts to import." })
  .min(1, "There are no accounts to import.")
  .max(
    MAX_IMPORT_ACCOUNTS,
    `An import can have up to ${MAX_IMPORT_ACCOUNTS.toLocaleString("en-US")} accounts.`,
  )
  .transform((rows, ctx) => {
    const rowByCode = new Map<string, number>();
    const rowByGso = new Map<string, number>();
    const accounts: ChartOfAccountsSnapshot[] = [];

    for (const [index, row] of rows.entries()) {
      const fail = (message: string, path: PropertyKey[] = []) => {
        ctx.addIssue({
          code: "custom",
          path: [index, ...path],
          message: `Row ${index + 1}: ${message}`,
        });
        return z.NEVER;
      };

      const result = ImportChartOfAccountsRowSchema.safeParse(row);
      if (!result.success) {
        const [issue] = result.error.issues;
        return fail(issue?.message ?? "Invalid account.", issue?.path);
      }

      const { accountCode, gso } = result.data;
      const firstRow = rowByCode.get(accountCode);
      if (firstRow !== undefined) {
        return fail(`Account code ${accountCode} is already in row ${firstRow}.`, [
          "accountCode",
        ]);
      }
      rowByCode.set(accountCode, index + 1);

      if (gso) {
        const gsoRow = rowByGso.get(gso);
        if (gsoRow !== undefined) {
          return fail(`GSO ${gso} is already in row ${gsoRow}.`, ["gso"]);
        }
        rowByGso.set(gso, index + 1);
      }

      accounts.push(result.data);
    }

    return accounts;
  });

export const ImportChartOfAccountsInputSchema = z.object({
  accounts: ImportRowsSchema,
  ...ConfirmPasswordInputSchema.shape,
});
export type ImportChartOfAccountsInput = z.infer<typeof ImportChartOfAccountsInputSchema>;

// A row whose code was already in the chart; the name is the one in the file.
export const SkippedAccountSchema = z.object({
  accountCode: z.string(),
  accountName: z.string(),
  reason: ImportSkipReasonSchema,
});
export type SkippedAccount = z.infer<typeof SkippedAccountSchema>;

// importId is null when every row was skipped, since nothing is recorded.
export const ImportChartOfAccountsResultSchema = z.object({
  importId: z.uuid().nullable(),
  added: z.array(ChartOfAccountsSchema),
  skipped: z.array(SkippedAccountSchema),
});
export type ImportChartOfAccountsResult = z.infer<
  typeof ImportChartOfAccountsResultSchema
>;

// The accounts are as they were when imported, not as they are now.
export const ChartOfAccountsImportSchema = z.object({
  id: z.uuid(),
  importedBy: UserRefWithPositionSchema,
  importedAt: z.coerce.date(),
  addedCount: z.number().int(),
  skippedCount: z.number().int(),
  added: z.array(
    ChartOfAccountsSnapshotSchema.extend({
      chartOfAccountsId: z.uuid(),
      accountType: AccountTypeSchema,
    }),
  ),
  skipped: z.array(SkippedAccountSchema),
});
export type ChartOfAccountsImport = z.infer<typeof ChartOfAccountsImportSchema>;
