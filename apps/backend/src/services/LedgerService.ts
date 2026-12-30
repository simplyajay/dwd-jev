import {
  LEDGER_CKDJ_MODE_ORDER,
  LEDGER_JOURNAL_ORDER,
  normalBalanceOf,
  type CkdjMode,
  type EntryType,
  type JournalType,
  type Ledger,
  type LedgerEntry,
  type LedgerMonth,
} from "@dwd-jev/shared";
import { NotFoundError } from "../errors/AppError.js";
import type { IChartOfAccountsRepository } from "../repositories/ChartOfAccountsRepository.js";
import type {
  ILedgerRepository,
  LedgerTotalRow,
} from "../repositories/LedgerRepository.js";
import { toDateOnly } from "../utils/dateOnly.js";
import { accountTypeOf } from "./ChartOfAccountsService.js";

const sumSide = (rows: LedgerTotalRow[], entryType: EntryType): bigint =>
  rows.reduce((sum, row) => (row.entryType === entryType ? sum + row.amount : sum), 0n);

const ckdjModeRank = (mode: CkdjMode | null): number =>
  mode === null ? 0 : LEDGER_CKDJ_MODE_ORDER.indexOf(mode);

const byJournalThenDebit = (a: LedgerTotalRow, b: LedgerTotalRow): number =>
  LEDGER_JOURNAL_ORDER.indexOf(a.journalType) -
    LEDGER_JOURNAL_ORDER.indexOf(b.journalType) ||
  ckdjModeRank(a.ckdjMode) - ckdjModeRank(b.ckdjMode) ||
  (a.entryType === b.entryType ? 0 : a.entryType === "debit" ? -1 : 1);

export class LedgerService {
  constructor(
    private readonly ledgerRepository: ILedgerRepository,
    private readonly chartOfAccountsRepository: IChartOfAccountsRepository,
  ) {}

  private async findAccount(chartOfAccountsId: string) {
    const account = await this.chartOfAccountsRepository.findById(chartOfAccountsId, {
      includeInactive: true,
    });
    if (!account) throw new NotFoundError("Account not found.");
    return account;
  }

  async getLedger(chartOfAccountsId: string, year: number): Promise<Ledger> {
    const account = await this.findAccount(chartOfAccountsId);
    const accountType = accountTypeOf(account.accountCode);
    const normalBalance = normalBalanceOf(accountType, account.isContra);
    const toBalance = (debit: bigint, credit: bigint): bigint =>
      normalBalance === "debit" ? debit - credit : credit - debit;

    const totals = await this.ledgerRepository.findYearTotals(chartOfAccountsId, year);

    const beginningRows = totals.filter((row) => row.beginningJevId !== null);
    const beginningDebit = sumSide(beginningRows, "debit");
    const beginningCredit = sumSide(beginningRows, "credit");
    let balance = toBalance(beginningDebit, beginningCredit);

    const months: LedgerMonth[] = [];
    for (let month = 1; month <= 12; month++) {
      const rows = totals
        .filter((row) => row.beginningJevId === null && row.month === month)
        .sort(byJournalThenDebit);
      if (rows.length === 0) continue;

      const debitTotal = sumSide(rows, "debit");
      const creditTotal = sumSide(rows, "credit");
      balance += toBalance(debitTotal, creditTotal);
      months.push({
        month,
        rows: rows.map(({ journalType, ckdjMode, entryType, amount }) => ({
          journalType,
          ckdjMode,
          entryType,
          amount,
        })),
        debitTotal,
        creditTotal,
        balance,
      });
    }

    return {
      account: {
        id: account.id,
        accountCode: account.accountCode,
        accountName: account.accountName,
        accountType,
        isContra: account.isContra,
        normalBalance,
        deactivatedAt: account.deactivatedAt,
      },
      year,
      beginningBalance: beginningRows[0]
        ? {
            jevId: beginningRows[0].beginningJevId!,
            debit: beginningDebit,
            credit: beginningCredit,
            balance: toBalance(beginningDebit, beginningCredit),
          }
        : null,
      months,
      debitTotal: sumSide(totals, "debit"),
      creditTotal: sumSide(totals, "credit"),
      balance,
    };
  }

  async getEntries(
    chartOfAccountsId: string,
    year: number,
    month: number,
    journalType: JournalType,
    ckdjMode: CkdjMode | null,
  ): Promise<LedgerEntry[]> {
    await this.findAccount(chartOfAccountsId);
    const rows = await this.ledgerRepository.findEntries(
      chartOfAccountsId,
      year,
      month,
      journalType,
      ckdjMode,
    );
    return rows.map((row) => ({ ...row, jevDate: toDateOnly(row.jevDate) }));
  }
}
