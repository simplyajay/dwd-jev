import type { Prisma } from "@prisma/client";
import type { ChartOfAccountsSnapshot } from "@dwd-jev/shared";
import { prisma } from "../lib/prisma.js";
import type { DbClient, Tx } from "../lib/transaction.js";
import { USER_REF_WITH_POSITION_SELECT } from "../utils/userRef.js";
import {
  isUniqueViolation,
  withUniqueConflict,
  type UniqueFieldMap,
} from "../utils/prismaErrors.js";
import { ConflictError } from "../errors/AppError.js";

const ACCOUNT_INCLUDE = {
  createdByUser: { select: USER_REF_WITH_POSITION_SELECT },
  lastUpdatedByUser: { select: USER_REF_WITH_POSITION_SELECT },
} satisfies Prisma.ChartOfAccountsInclude;

export type AccountRow = Prisma.ChartOfAccountsGetPayload<{
  include: typeof ACCOUNT_INCLUDE;
}>;

const ACCOUNT_UNIQUE_FIELDS: UniqueFieldMap = {
  accountCode: {
    label: "Account code",
    targets: ["account_code", "chart_of_accounts_account_code_key"],
  },
  gso: { label: "GSO", targets: ["chart_of_accounts_gso_key"] },
};

const ACCOUNT_CODE_SELECT = {
  id: true,
  accountCode: true,
  gso: true,
  deactivatedAt: true,
} satisfies Prisma.ChartOfAccountsSelect;

export interface FindAccountOptions {
  client?: DbClient;
  includeInactive?: boolean;
}

export interface AccountCodeRow {
  id: string;
  accountCode: string;
  gso: string | null;
  deactivatedAt: Date | null;
}

export interface IChartOfAccountsRepository {
  findMany(includeInactive: boolean): Promise<AccountRow[]>;
  findById(id: string, options?: FindAccountOptions): Promise<AccountRow | null>;
  // Includes inactive accounts, since their codes stay taken.
  findByCodes(accountCodes: string[], tx: Tx): Promise<AccountCodeRow[]>;
  // Includes inactive accounts, since their GSOs stay taken too.
  findByGsos(gsos: string[], tx: Tx): Promise<AccountCodeRow[]>;
  create(data: ChartOfAccountsSnapshot, createdBy: string, tx: Tx): Promise<AccountRow>;
  // Rejects the whole batch if another transaction took one of the codes or GSOs.
  createMany(
    accounts: (ChartOfAccountsSnapshot & { id: string })[],
    createdBy: string,
    tx: Tx,
  ): Promise<void>;
  // Sorted by code.
  findByImportId(importId: string, tx: Tx): Promise<AccountRow[]>;
  // Locks the row, active or not, until tx ends.
  findByIdForUpdate(id: string, tx: Tx): Promise<AccountRow | null>;
  // update, deactivate and reactivate expect the caller to hold that lock.
  update(
    id: string,
    data: ChartOfAccountsSnapshot,
    updatedBy: string,
    tx: Tx,
  ): Promise<AccountRow>;
  deactivate(id: string, deactivatedBy: string, tx: Tx): Promise<AccountRow>;
  reactivate(id: string, reactivatedBy: string, tx: Tx): Promise<AccountRow>;
  // Counts entries of soft-deleted JEVs too.
  isUsedByEntries(id: string, tx: Tx): Promise<boolean>;
  // FOR SHARE, so the accounts can't be edited or deactivated until tx ends.
  // Returns the found ids with whether each is inactive.
  lockForUse(ids: string[], tx: Tx): Promise<Map<string, boolean>>;
}

export class PrismaChartOfAccountsRepository implements IChartOfAccountsRepository {
  findMany(includeInactive: boolean): Promise<AccountRow[]> {
    return prisma.chartOfAccounts.findMany({
      where: includeInactive ? {} : { deactivatedAt: null },
      include: ACCOUNT_INCLUDE,
      orderBy: { accountCode: "asc" },
    });
  }

  findById(
    id: string,
    { client = prisma, includeInactive = false }: FindAccountOptions = {},
  ): Promise<AccountRow | null> {
    return client.chartOfAccounts.findFirst({
      where: { id, ...(includeInactive ? {} : { deactivatedAt: null }) },
      include: ACCOUNT_INCLUDE,
    });
  }

  findByCodes(accountCodes: string[], tx: Tx): Promise<AccountCodeRow[]> {
    return tx.chartOfAccounts.findMany({
      where: { accountCode: { in: accountCodes } },
      select: ACCOUNT_CODE_SELECT,
    });
  }

  findByGsos(gsos: string[], tx: Tx): Promise<AccountCodeRow[]> {
    return tx.chartOfAccounts.findMany({
      where: { gso: { in: gsos } },
      select: ACCOUNT_CODE_SELECT,
    });
  }

  create(data: ChartOfAccountsSnapshot, createdBy: string, tx: Tx): Promise<AccountRow> {
    return withUniqueConflict(ACCOUNT_UNIQUE_FIELDS, () =>
      tx.chartOfAccounts.create({
        data: { ...data, createdBy, lastUpdatedBy: createdBy },
        include: ACCOUNT_INCLUDE,
      }),
    );
  }

  async createMany(
    accounts: (ChartOfAccountsSnapshot & { id: string })[],
    createdBy: string,
    tx: Tx,
  ): Promise<void> {
    try {
      await tx.chartOfAccounts.createMany({
        data: accounts.map((account) => ({
          ...account,
          createdBy,
          lastUpdatedBy: createdBy,
        })),
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ConflictError(
        "Another change to the chart happened at the same time. Try again.",
      );
    }
  }

  findByImportId(importId: string, tx: Tx): Promise<AccountRow[]> {
    return tx.chartOfAccounts.findMany({
      where: { revisions: { some: { importId } } },
      include: ACCOUNT_INCLUDE,
      orderBy: { accountCode: "asc" },
    });
  }

  async findByIdForUpdate(id: string, tx: Tx): Promise<AccountRow | null> {
    await tx.$queryRaw`
      SELECT id FROM chart_of_accounts WHERE id = ${id}::uuid FOR UPDATE
    `;
    return this.findById(id, { client: tx, includeInactive: true });
  }

  update(
    id: string,
    data: ChartOfAccountsSnapshot,
    updatedBy: string,
    tx: Tx,
  ): Promise<AccountRow> {
    return withUniqueConflict(ACCOUNT_UNIQUE_FIELDS, () =>
      tx.chartOfAccounts.update({
        where: { id },
        data: { ...data, lastUpdatedBy: updatedBy },
        include: ACCOUNT_INCLUDE,
      }),
    );
  }

  // Both also set lastUpdatedBy, since Prisma bumps lastUpdatedAt on any update.
  deactivate(id: string, deactivatedBy: string, tx: Tx): Promise<AccountRow> {
    return tx.chartOfAccounts.update({
      where: { id },
      data: { deactivatedAt: new Date(), deactivatedBy, lastUpdatedBy: deactivatedBy },
      include: ACCOUNT_INCLUDE,
    });
  }

  reactivate(id: string, reactivatedBy: string, tx: Tx): Promise<AccountRow> {
    return tx.chartOfAccounts.update({
      where: { id },
      data: { deactivatedAt: null, deactivatedBy: null, lastUpdatedBy: reactivatedBy },
      include: ACCOUNT_INCLUDE,
    });
  }

  async isUsedByEntries(id: string, tx: Tx): Promise<boolean> {
    const entry = await tx.accountingEntry.findFirst({
      where: { chartOfAccountsId: id },
      select: { id: true },
    });
    return entry !== null;
  }

  async lockForUse(ids: string[], tx: Tx): Promise<Map<string, boolean>> {
    if (ids.length === 0) return new Map();
    const rows = await tx.$queryRaw<{ id: string; inactive: boolean }[]>`
      SELECT id, deactivated_at IS NOT NULL AS inactive FROM chart_of_accounts
      WHERE id = ANY(${ids}::uuid[])
      ORDER BY id
      FOR SHARE
    `;
    return new Map(rows.map((row) => [row.id, row.inactive]));
  }
}
