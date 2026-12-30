import type { CkdjMode, EntryType, JournalType } from "@dwd-jev/shared";
import { prisma } from "../lib/prisma.js";

export interface LedgerTotalRow {
  month: number;
  journalType: JournalType;
  ckdjMode: CkdjMode | null;
  // Set only on the beginning-balance JEV's rows.
  beginningJevId: string | null;
  entryType: EntryType;
  amount: bigint;
}

export interface LedgerEntryRow {
  jevId: string;
  jevNumber: string;
  jevDate: Date;
  description: string;
  debit: bigint;
  credit: bigint;
}

export interface ILedgerRepository {
  // One account's active JEV entries in one year, summed by month, journal, CkDJ
  // mode and side.
  findYearTotals(chartOfAccountsId: string, year: number): Promise<LedgerTotalRow[]>;
  // The JEVs behind one month and journal, without the beginning-balance JEV.
  // A null ckdjMode means every mode.
  findEntries(
    chartOfAccountsId: string,
    year: number,
    month: number,
    journalType: JournalType,
    ckdjMode: CkdjMode | null,
  ): Promise<LedgerEntryRow[]>;
}

export class PrismaLedgerRepository implements ILedgerRepository {
  findYearTotals(chartOfAccountsId: string, year: number): Promise<LedgerTotalRow[]> {
    return prisma.$queryRaw<LedgerTotalRow[]>`
      SELECT EXTRACT(MONTH FROM j.jev_date)::int AS month,
        j.journal_type::text AS "journalType",
        j.ckdj_mode::text AS "ckdjMode",
        CASE WHEN j.is_beginning_balance THEN j.id END AS "beginningJevId",
        e.entry_type::text AS "entryType",
        SUM(e.amount)::bigint AS amount
      FROM accounting_entries e
      JOIN journal_entry_voucher j ON j.id = e.jev_id
      WHERE e.chart_of_accounts_id = ${chartOfAccountsId}::uuid
        AND j.deleted_at IS NULL
        AND j.jev_date >= make_date(${year}::int, 1, 1)
        AND j.jev_date < make_date(${year}::int + 1, 1, 1)
      GROUP BY 1, 2, 3, 4, 5
    `;
  }

  findEntries(
    chartOfAccountsId: string,
    year: number,
    month: number,
    journalType: JournalType,
    ckdjMode: CkdjMode | null,
  ): Promise<LedgerEntryRow[]> {
    return prisma.$queryRaw<LedgerEntryRow[]>`
      SELECT j.id AS "jevId", j.jev_number AS "jevNumber", j.jev_date AS "jevDate",
        j.description,
        COALESCE(SUM(e.amount) FILTER (WHERE e.entry_type = 'debit'), 0)::bigint AS debit,
        COALESCE(SUM(e.amount) FILTER (WHERE e.entry_type = 'credit'), 0)::bigint AS credit
      FROM accounting_entries e
      JOIN journal_entry_voucher j ON j.id = e.jev_id
      WHERE e.chart_of_accounts_id = ${chartOfAccountsId}::uuid
        AND j.deleted_at IS NULL
        AND NOT j.is_beginning_balance
        AND j.journal_type = ${journalType}::journal_type
        AND (${ckdjMode}::ckdj_mode IS NULL OR j.ckdj_mode = ${ckdjMode}::ckdj_mode)
        AND j.jev_date >= make_date(${year}::int, ${month}::int, 1)
        AND j.jev_date < (make_date(${year}::int, ${month}::int, 1) + interval '1 month')::date
      GROUP BY j.id
      ORDER BY j.jev_date, j.jev_number
    `;
  }
}
