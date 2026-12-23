import { randomUUID } from "node:crypto";
import {
  accountTypeFromCode,
  normalBalanceOf,
  type AccountType,
  type AuditAction,
  type ChartOfAccounts,
  type ChartOfAccountsImport,
  type ChartOfAccountsRevision,
  type ChartOfAccountsSnapshot,
  type ImportChartOfAccountsResult,
  type SkippedAccount,
} from "@dwd-jev/shared";
import { ConflictError, NotFoundError, ValidationError } from "../errors/AppError.js";
import { inTransaction, type Tx } from "../lib/transaction.js";
import type { IAuditLogRepository } from "../repositories/AuditLogRepository.js";
import type {
  AccountImportRow,
  IChartOfAccountsImportRepository,
} from "../repositories/ChartOfAccountsImportRepository.js";
import type {
  AccountRow,
  IChartOfAccountsRepository,
} from "../repositories/ChartOfAccountsRepository.js";
import type {
  AccountRevisionRow,
  IChartOfAccountsRevisionRepository,
} from "../repositories/ChartOfAccountsRevisionRepository.js";
import type { UserService } from "./UserService.js";
import { toUserRefWithPosition } from "../utils/userRef.js";

// Codes are validated on write, so this only fails on rows written outside the API.
export const accountTypeOf = (accountCode: string): AccountType => {
  const accountType = accountTypeFromCode(accountCode);
  if (!accountType) throw new Error(`Account code ${accountCode} has no account type.`);
  return accountType;
};

const formatAccount = ({
  createdByUser,
  lastUpdatedByUser,
  ...account
}: AccountRow): ChartOfAccounts => {
  const accountType = accountTypeOf(account.accountCode);
  return {
    ...account,
    accountType,
    normalBalance: normalBalanceOf(accountType, account.isContra),
    createdBy: toUserRefWithPosition(createdByUser),
    lastUpdatedBy: toUserRefWithPosition(lastUpdatedByUser),
  };
};

const toSnapshot = ({
  accountCode,
  accountName,
  gso,
  isContra,
}: ChartOfAccountsSnapshot): ChartOfAccountsSnapshot => ({
  accountCode,
  accountName,
  gso,
  // Snapshots saved before contra accounts existed lack it.
  isContra: isContra ?? false,
});

const sameSnapshot = (a: ChartOfAccountsSnapshot, b: ChartOfAccountsSnapshot): boolean =>
  a.accountCode === b.accountCode &&
  a.accountName === b.accountName &&
  a.gso === b.gso &&
  a.isContra === b.isContra;

const describe = ({ accountCode, accountName }: ChartOfAccountsSnapshot): string =>
  `${accountCode} ${accountName}`;

// Older snapshots lack isContra; toSnapshot fills it in.
const formatRevision = ({
  updatedByUser,
  beforeData,
  afterData,
  ...revision
}: AccountRevisionRow): ChartOfAccountsRevision => ({
  ...revision,
  beforeData:
    beforeData === null
      ? null
      : toSnapshot(beforeData as unknown as ChartOfAccountsSnapshot),
  afterData: toSnapshot(afterData as unknown as ChartOfAccountsSnapshot),
  updatedBy: toUserRefWithPosition(updatedByUser),
});

// Built from the create revisions, so later edits don't change what it shows.
const formatImport = ({
  importedByUser,
  revisions,
  skipped,
  ...accountImport
}: AccountImportRow): ChartOfAccountsImport => ({
  ...accountImport,
  importedBy: toUserRefWithPosition(importedByUser),
  added: revisions
    .map(({ chartOfAccountsId, afterData }) => {
      const snapshot = toSnapshot(afterData as unknown as ChartOfAccountsSnapshot);
      return {
        ...snapshot,
        chartOfAccountsId,
        accountType: accountTypeOf(snapshot.accountCode),
      };
    })
    .sort((a, b) => (a.accountCode < b.accountCode ? -1 : 1)),
  skipped: skipped as unknown as SkippedAccount[],
});

export class ChartOfAccountsService {
  constructor(
    private readonly accountRepository: IChartOfAccountsRepository,
    private readonly accountRevisionRepository: IChartOfAccountsRevisionRepository,
    private readonly accountImportRepository: IChartOfAccountsImportRepository,
    private readonly auditLogRepository: IAuditLogRepository,
    private readonly userService: UserService,
  ) {}

  private logAccount(
    action: AuditAction,
    documentId: string,
    description: string,
    actorId: string,
    tx: Tx,
  ): Promise<void> {
    return this.auditLogRepository.create(
      { documentType: "account", documentId, action, description, actorId },
      tx,
    );
  }

  // The unique index still catches a race; this gives the clearer message.
  private async assertCodeAvailable(
    accountCode: string,
    tx: Tx,
    exceptId?: string,
  ): Promise<void> {
    const [existing] = await this.accountRepository.findByCodes([accountCode], tx);
    if (!existing || existing.id === exceptId) return;
    throw new ConflictError(
      existing.deactivatedAt
        ? "Account code belongs to an inactive account. Reactivate it instead."
        : "Account code is already in use.",
      "accountCode",
    );
  }

  private async assertGsoAvailable(
    gso: string,
    tx: Tx,
    exceptId?: string,
  ): Promise<void> {
    const [existing] = await this.accountRepository.findByGsos([gso], tx);
    if (!existing || existing.id === exceptId) return;
    throw new ConflictError(
      existing.deactivatedAt
        ? "GSO belongs to an inactive account."
        : "GSO is already in use.",
      "gso",
    );
  }

  private async lockAccount(id: string, tx: Tx): Promise<AccountRow> {
    const account = await this.accountRepository.findByIdForUpdate(id, tx);
    if (!account) throw new NotFoundError("Account not found.");
    return account;
  }

  async listAccounts(includeInactive: boolean): Promise<ChartOfAccounts[]> {
    const accounts = await this.accountRepository.findMany(includeInactive);
    return accounts.map(formatAccount);
  }

  async getAccountById(id: string, includeInactive: boolean): Promise<ChartOfAccounts> {
    const account = await this.accountRepository.findById(id, { includeInactive });
    if (!account) throw new NotFoundError("Account not found.");
    return formatAccount(account);
  }

  async getAccountRevision(id: string): Promise<ChartOfAccountsRevision> {
    const revision = await this.accountRevisionRepository.findById(id);
    if (!revision) throw new NotFoundError("Account revision not found.");
    return formatRevision(revision);
  }

  async createAccount(
    input: ChartOfAccountsSnapshot,
    createdBy: string,
    password: string,
  ): Promise<ChartOfAccounts> {
    await this.userService.confirmPassword(createdBy, password, "administrator");

    return inTransaction(async (tx) => {
      const data = toSnapshot(input);
      await this.assertCodeAvailable(data.accountCode, tx);
      if (data.gso) await this.assertGsoAvailable(data.gso, tx);

      const account = await this.accountRepository.create(data, createdBy, tx);
      const revision = await this.accountRevisionRepository.create(
        {
          chartOfAccountsId: account.id,
          beforeData: null,
          afterData: data,
          updatedBy: createdBy,
        },
        tx,
      );
      await this.logAccount(
        "create",
        revision.id,
        `Added account ${describe(data)}`,
        createdBy,
        tx,
      );
      return formatAccount(account);
    });
  }

  // Like the methods below, checks the password before taking the lock, so
  // bcrypt doesn't hold it.
  async updateAccount(
    id: string,
    input: ChartOfAccountsSnapshot,
    updatedBy: string,
    password: string,
  ): Promise<ChartOfAccounts> {
    await this.userService.confirmPassword(updatedBy, password, "administrator");

    return inTransaction(async (tx) => {
      const current = await this.lockAccount(id, tx);
      if (current.deactivatedAt) {
        throw new ConflictError("This account is inactive. Reactivate it first.");
      }

      const before = toSnapshot(current);
      const after = toSnapshot(input);
      if (sameSnapshot(before, after)) return formatAccount(current);

      if (after.accountCode !== before.accountCode) {
        await this.assertCodeAvailable(after.accountCode, tx, id);
      }
      if (after.gso && after.gso !== before.gso) {
        await this.assertGsoAvailable(after.gso, tx, id);
      }
      if (
        accountTypeOf(after.accountCode) !== accountTypeOf(before.accountCode) &&
        (await this.accountRepository.isUsedByEntries(id, tx))
      ) {
        throw new ValidationError(
          "This account is used by JEVs, so its type can't change. Add a new account instead.",
          "accountCode",
        );
      }

      const account = await this.accountRepository.update(id, after, updatedBy, tx);
      const revision = await this.accountRevisionRepository.create(
        { chartOfAccountsId: id, beforeData: before, afterData: after, updatedBy },
        tx,
      );
      const renamed =
        before.accountCode !== after.accountCode ||
        before.accountName !== after.accountName;
      const description = renamed
        ? `Updated account ${describe(after)} (was ${describe(before)})`
        : `Updated account ${describe(after)}`;
      await this.logAccount("update", revision.id, description, updatedBy, tx);
      return formatAccount(account);
    });
  }

  async deactivateAccount(
    id: string,
    deactivatedBy: string,
    password: string,
  ): Promise<ChartOfAccounts> {
    await this.userService.confirmPassword(deactivatedBy, password, "administrator");

    return inTransaction(async (tx) => {
      const current = await this.lockAccount(id, tx);
      if (current.deactivatedAt) {
        throw new ConflictError("This account is already inactive.");
      }
      const account = await this.accountRepository.deactivate(id, deactivatedBy, tx);
      await this.logAccount(
        "deactivate",
        id,
        `Deactivated account ${describe(account)}`,
        deactivatedBy,
        tx,
      );
      return formatAccount(account);
    });
  }

  // The code stayed taken while inactive, so it can't clash here.
  async reactivateAccount(
    id: string,
    reactivatedBy: string,
    password: string,
  ): Promise<ChartOfAccounts> {
    await this.userService.confirmPassword(reactivatedBy, password, "administrator");

    return inTransaction(async (tx) => {
      const current = await this.lockAccount(id, tx);
      if (!current.deactivatedAt) {
        throw new ConflictError("This account is already active.");
      }
      const account = await this.accountRepository.reactivate(id, reactivatedBy, tx);
      await this.logAccount(
        "reactivate",
        id,
        `Reactivated account ${describe(account)}`,
        reactivatedBy,
        tx,
      );
      return formatAccount(account);
    });
  }

  // Adds only the codes that aren't in the chart yet. Existing accounts are
  // never changed, and inactive ones are not reactivated.
  async importAccounts(
    rows: ChartOfAccountsSnapshot[],
    importedBy: string,
    password: string,
  ): Promise<ImportChartOfAccountsResult> {
    await this.userService.confirmPassword(importedBy, password, "administrator");

    return inTransaction(async (tx) => {
      const existing = await this.accountRepository.findByCodes(
        rows.map((row) => row.accountCode),
        tx,
      );
      const existingByCode = new Map(existing.map((row) => [row.accountCode, row]));

      const accounts: (ChartOfAccountsSnapshot & { id: string })[] = [];
      const skipped: SkippedAccount[] = [];
      for (const row of rows) {
        const match = existingByCode.get(row.accountCode);
        if (match) {
          const { accountCode, accountName } = row;
          const reason = match.deactivatedAt ? "inactive" : "exists";
          skipped.push({ accountCode, accountName, reason });
        } else {
          accounts.push({ id: randomUUID(), ...toSnapshot(row) });
        }
      }
      if (accounts.length === 0) return { importId: null, added: [], skipped };
      await this.assertImportGsosAvailable(rows, accounts, tx);

      // One insert order for every import, so overlapping imports can't deadlock.
      accounts.sort((a, b) => (a.accountCode < b.accountCode ? -1 : 1));
      await this.accountRepository.createMany(accounts, importedBy, tx);
      const { id: importId } = await this.accountImportRepository.create(
        { importedBy, addedCount: accounts.length, skipped },
        tx,
      );
      await this.accountRevisionRepository.createManyForImport(
        importId,
        accounts,
        importedBy,
        tx,
      );

      const noun = accounts.length === 1 ? "account" : "accounts";
      const suffix = skipped.length > 0 ? ` (${skipped.length} skipped)` : "";
      await this.logAccount(
        "import",
        importId,
        `Imported ${accounts.length} ${noun}${suffix}`,
        importedBy,
        tx,
      );

      const added = await this.accountRepository.findByImportId(importId, tx);
      return { importId, added: added.map(formatAccount), skipped };
    });
  }

  // Names the first row, in file order, whose GSO another account already has.
  // The GSOs of skipped rows aren't checked.
  private async assertImportGsosAvailable(
    rows: ChartOfAccountsSnapshot[],
    accounts: ChartOfAccountsSnapshot[],
    tx: Tx,
  ): Promise<void> {
    const gsos = accounts.flatMap(({ gso }) => (gso ? [gso] : []));
    if (gsos.length === 0) return;

    const taken = await this.accountRepository.findByGsos(gsos, tx);
    if (taken.length === 0) return;

    const codeByGso = new Map(taken.map((row) => [row.gso, row.accountCode]));
    const added = new Set(accounts.map((account) => account.accountCode));
    for (const [index, { accountCode, gso }] of rows.entries()) {
      const usedBy = gso && added.has(accountCode) ? codeByGso.get(gso) : undefined;
      if (usedBy) {
        throw new ConflictError(
          `Row ${index + 1}: GSO ${gso} is already used by account ${usedBy}.`,
        );
      }
    }
  }

  async getAccountImport(id: string): Promise<ChartOfAccountsImport> {
    const accountImport = await this.accountImportRepository.findById(id);
    if (!accountImport) throw new NotFoundError("Account import not found.");
    return formatImport(accountImport);
  }
}
