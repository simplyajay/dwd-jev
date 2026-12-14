import type { Prisma } from "@prisma/client";
import type { SkippedAccount } from "@dwd-jev/shared";
import { prisma } from "../lib/prisma.js";
import type { Tx } from "../lib/transaction.js";
import { USER_REF_WITH_POSITION_SELECT } from "../utils/userRef.js";

const ACCOUNT_IMPORT_INCLUDE = {
  importedByUser: { select: USER_REF_WITH_POSITION_SELECT },
  revisions: { select: { chartOfAccountsId: true, afterData: true } },
} satisfies Prisma.ChartOfAccountsImportInclude;

export type AccountImportRow = Prisma.ChartOfAccountsImportGetPayload<{
  include: typeof ACCOUNT_IMPORT_INCLUDE;
}>;

export interface CreateAccountImportInput {
  importedBy: string;
  addedCount: number;
  skipped: SkippedAccount[];
}

export interface IChartOfAccountsImportRepository {
  create(data: CreateAccountImportInput, tx: Tx): Promise<{ id: string }>;
  findById(id: string): Promise<AccountImportRow | null>;
}

export class PrismaChartOfAccountsImportRepository implements IChartOfAccountsImportRepository {
  create(data: CreateAccountImportInput, tx: Tx): Promise<{ id: string }> {
    return tx.chartOfAccountsImport.create({
      data: { ...data, skippedCount: data.skipped.length },
      select: { id: true },
    });
  }

  findById(id: string): Promise<AccountImportRow | null> {
    return prisma.chartOfAccountsImport.findUnique({
      where: { id },
      include: ACCOUNT_IMPORT_INCLUDE,
    });
  }
}
