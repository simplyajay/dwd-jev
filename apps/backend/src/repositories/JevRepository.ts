import { Prisma } from "@prisma/client";
import { DOCUMENT_CODE_LABELS } from "@dwd-jev/shared";
import { prisma } from "../lib/prisma.js";
import type { DbClient, Tx } from "../lib/transaction.js";
import type { Pagination } from "../utils/pagination.js";
import { USER_REF_WITH_POSITION_SELECT } from "../utils/userRef.js";
import { withUniqueConflict, type UniqueFieldMap } from "../utils/prismaErrors.js";
import type { CreateJevInput, JournalType } from "@dwd-jev/shared";

const JEV_FULL_INCLUDE = {
  createdByUser: { select: USER_REF_WITH_POSITION_SELECT },
  lastUpdatedByUser: { select: USER_REF_WITH_POSITION_SELECT },
  accountingEntries: {
    include: {
      explanations: true,
      chartOfAccounts: { select: { accountCode: true, accountName: true } },
    },
    orderBy: { sortOrder: "asc" },
  },
  supportingDocuments: {
    orderBy: { sortOrder: "asc" },
  },
} satisfies Prisma.JevInclude;

export type JevWithRelations = Prisma.JevGetPayload<{ include: typeof JEV_FULL_INCLUDE }>;

// jevDate is still a Date here; JevService formats it.
export interface JevListItemRow {
  id: string;
  jevNumber: string;
  journalType: JournalType;
  jevDate: Date;
  description: string;
}

export interface DateRange {
  startDate: Date;
  endDate: Date;
}

export interface FindJevOptions {
  client?: DbClient;
  includeDeleted?: boolean;
}

const centsFromPesos = (pesos: number): bigint => BigInt(Math.round(pesos * 100));

// Partial unique indexes (deleted_at IS NULL); targets lists their names.
const JEV_UNIQUE_FIELDS: UniqueFieldMap = {
  jevNumber: {
    label: "JEV number",
    targets: ["jev_number", "jev_jev_number_active_key"],
  },
  dvNumber: {
    label: "DV number",
    targets: ["dv_number", "jev_dv_number_active_key"],
  },
  adaNumber: {
    label: "ADA number",
    targets: ["ada_number", "jev_ada_number_active_key"],
  },
  checkNumber: {
    label: "Check number",
    targets: ["check_number", "jev_check_number_active_key"],
  },
};

// The year index's message names the JEV's year.
const jevUniqueFields = (data: CreateJevInput): UniqueFieldMap => ({
  ...JEV_UNIQUE_FIELDS,
  isBeginningBalance: {
    label: "Beginning balance",
    // Prisma reports this expression index by its expression.
    targets: ["jev_beginning_balance_year_active_key", "EXTRACT(year FROM jev_date)"],
    message: `There is already a beginning-balance JEV for ${data.jevDate.getUTCFullYear()}.`,
  },
});

type ValidatedAccountingEntry = CreateJevInput["accountingEntries"][number];

// Optional in the schema only because superRefine enforces them; always
// present after validation.
const buildAccountingEntriesCreate = (entries: ValidatedAccountingEntry[]) =>
  entries.map((entry, index) => {
    const entryType = entry.entryType!;
    const amount = entry.amount!;

    return {
      sortOrder: index,
      chartOfAccountsId: entry.chartOfAccountsId,
      entryType,
      amount: centsFromPesos(amount),
      // Explanations inherit the parent's entryType.
      explanations: {
        create: entry.explanations.map((explanation) => ({
          reference: explanation.reference,
          description: explanation.description,
          entryType,
          amount: centsFromPesos(explanation.amount!),
        })),
      },
    };
  });

const buildSupportingDocumentsCreate = (docs: CreateJevInput["supportingDocuments"]) =>
  (docs ?? []).map((doc, index) => ({
    sortOrder: index,
    documentNumber: doc.documentNumber,
    documentCode: doc.documentCode,
    documentName: DOCUMENT_CODE_LABELS[doc.documentCode],
    documentDate: doc.documentDate,
  }));

const buildJevScalarData = (data: CreateJevInput) => ({
  journalType: data.journalType,
  jevNumber: data.jevNumber,
  jevDate: data.jevDate,
  dvNumber: "dvNumber" in data ? data.dvNumber : null,
  dvDate: "dvDate" in data ? data.dvDate : null,
  adaNumber: "adaNumber" in data ? data.adaNumber : null,
  adaDate: "adaDate" in data ? data.adaDate : null,
  checkNumber: "checkNumber" in data ? data.checkNumber : null,
  checkDate: "checkDate" in data ? data.checkDate : null,
  payeeName: ("payeeName" in data ? data.payeeName : null) ?? null,
  description: data.description,
  isBeginningBalance: data.isBeginningBalance ?? false,
  ckdjMode: "ckdjMode" in data ? data.ckdjMode : null,
});

export interface IJevRepository {
  create(data: CreateJevInput, createdBy: string, tx: Tx): Promise<JevWithRelations>;
  findById(id: string, options?: FindJevOptions): Promise<JevWithRelations | null>;
  findMany(
    range: DateRange,
    pagination: Pagination,
    searchKeyword?: string,
  ): Promise<{ items: JevListItemRow[]; total: number }>;
  findYears(): Promise<number[]>;
  // Locks the active row until tx ends; false if missing or deleted.
  lockActive(id: string, tx: Tx): Promise<boolean>;
  // update and softDelete expect the caller to hold lockActive's lock.
  update(
    id: string,
    data: CreateJevInput,
    updatedBy: string,
    tx: Tx,
  ): Promise<JevWithRelations>;
  softDelete(id: string, deletedBy: string, tx: Tx): Promise<JevWithRelations>;
}

export class PrismaJevRepository implements IJevRepository {
  create(data: CreateJevInput, createdBy: string, tx: Tx): Promise<JevWithRelations> {
    return withUniqueConflict(jevUniqueFields(data), () =>
      tx.jev.create({
        data: {
          ...buildJevScalarData(data),
          createdBy,
          lastUpdatedBy: createdBy,
          accountingEntries: {
            create: buildAccountingEntriesCreate(data.accountingEntries),
          },
          supportingDocuments: {
            create: buildSupportingDocumentsCreate(data.supportingDocuments),
          },
        },
        include: JEV_FULL_INCLUDE,
      }),
    );
  }

  findById(
    id: string,
    { client = prisma, includeDeleted = false }: FindJevOptions = {},
  ): Promise<JevWithRelations | null> {
    return client.jev.findFirst({
      where: { id, ...(includeDeleted ? {} : { deletedAt: null }) },
      include: JEV_FULL_INCLUDE,
    });
  }

  async findMany(
    range: DateRange,
    pagination: Pagination,
    searchKeyword?: string,
  ): Promise<{ items: JevListItemRow[]; total: number }> {
    const where: Prisma.JevWhereInput = {
      deletedAt: null,
      jevDate: { gte: range.startDate, lte: range.endDate },
      ...(searchKeyword
        ? {
            OR: [
              { jevNumber: { contains: searchKeyword, mode: "insensitive" } },
              { description: { contains: searchKeyword, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.jev.findMany({
        where,
        select: {
          id: true,
          jevNumber: true,
          journalType: true,
          jevDate: true,
          description: true,
        },
        orderBy: { jevDate: "desc" },
        skip: (pagination.page - 1) * pagination.pageSize,
        take: pagination.pageSize,
      }),
      prisma.jev.count({ where }),
    ]);

    return { items, total };
  }

  async findYears(): Promise<number[]> {
    const rows = await prisma.$queryRaw<{ year: number }[]>`
      SELECT DISTINCT EXTRACT(YEAR FROM jev_date)::int AS year
      FROM journal_entry_voucher
      WHERE deleted_at IS NULL
      ORDER BY year DESC
    `;
    return rows.map((row) => row.year);
  }

  async lockActive(id: string, tx: Tx): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM journal_entry_voucher
      WHERE id = ${id}::uuid AND deleted_at IS NULL
      FOR UPDATE
    `;
    return rows.length > 0;
  }

  update(
    id: string,
    data: CreateJevInput,
    updatedBy: string,
    tx: Tx,
  ): Promise<JevWithRelations> {
    return withUniqueConflict(jevUniqueFields(data), async () => {
      // Cascades to explanations via the FK's onDelete: Cascade.
      await tx.accountingEntry.deleteMany({ where: { jevId: id } });
      await tx.supportingDocument.deleteMany({ where: { jevId: id } });

      return tx.jev.update({
        where: { id },
        data: {
          ...buildJevScalarData(data),
          lastUpdatedBy: updatedBy,
          accountingEntries: {
            create: buildAccountingEntriesCreate(data.accountingEntries),
          },
          supportingDocuments: {
            create: buildSupportingDocumentsCreate(data.supportingDocuments),
          },
        },
        include: JEV_FULL_INCLUDE,
      });
    });
  }

  softDelete(id: string, deletedBy: string, tx: Tx): Promise<JevWithRelations> {
    return tx.jev.update({
      where: { id },
      data: { deletedAt: new Date(), deletedBy },
      include: JEV_FULL_INCLUDE,
    });
  }
}
