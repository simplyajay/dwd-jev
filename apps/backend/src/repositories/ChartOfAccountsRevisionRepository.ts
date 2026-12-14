import { Prisma } from "@prisma/client";
import type { ChartOfAccountsSnapshot } from "@dwd-jev/shared";
import { prisma } from "../lib/prisma.js";
import type { Tx } from "../lib/transaction.js";
import { USER_REF_WITH_POSITION_SELECT } from "../utils/userRef.js";

const ACCOUNT_REVISION_INCLUDE = {
  updatedByUser: { select: USER_REF_WITH_POSITION_SELECT },
} satisfies Prisma.ChartOfAccountsRevisionInclude;

export type AccountRevisionRow = Prisma.ChartOfAccountsRevisionGetPayload<{
  include: typeof ACCOUNT_REVISION_INCLUDE;
}>;

export interface CreateAccountRevisionInput {
  chartOfAccountsId: string;
  beforeData: ChartOfAccountsSnapshot | null;
  afterData: ChartOfAccountsSnapshot;
  updatedBy: string;
}

export interface IChartOfAccountsRevisionRepository {
  create(data: CreateAccountRevisionInput, tx: Tx): Promise<{ id: string }>;
  // One create revision per imported account.
  createManyForImport(
    importId: string,
    accounts: (ChartOfAccountsSnapshot & { id: string })[],
    updatedBy: string,
    tx: Tx,
  ): Promise<void>;
  findById(id: string): Promise<AccountRevisionRow | null>;
}

export class PrismaChartOfAccountsRevisionRepository implements IChartOfAccountsRevisionRepository {
  create(
    { beforeData, afterData, ...data }: CreateAccountRevisionInput,
    tx: Tx,
  ): Promise<{ id: string }> {
    return tx.chartOfAccountsRevision.create({
      data: {
        ...data,
        // DbNull stores SQL NULL; JsonNull would store a JSON null.
        beforeData: beforeData ?? Prisma.DbNull,
        afterData,
      },
      select: { id: true },
    });
  }

  async createManyForImport(
    importId: string,
    accounts: (ChartOfAccountsSnapshot & { id: string })[],
    updatedBy: string,
    tx: Tx,
  ): Promise<void> {
    await tx.chartOfAccountsRevision.createMany({
      data: accounts.map(({ id, ...afterData }) => ({
        chartOfAccountsId: id,
        beforeData: Prisma.DbNull,
        afterData,
        updatedBy,
        importId,
      })),
    });
  }

  findById(id: string): Promise<AccountRevisionRow | null> {
    return prisma.chartOfAccountsRevision.findUnique({
      where: { id },
      include: ACCOUNT_REVISION_INCLUDE,
    });
  }
}
