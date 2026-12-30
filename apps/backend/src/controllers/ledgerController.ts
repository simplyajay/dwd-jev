import type { LedgerEntriesQuery, LedgerQuery } from "@dwd-jev/shared";
import { ledgerService } from "../container.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const getLedger = asyncHandler(async (_req, res) => {
  const { chartOfAccountsId, year } = res.locals.query as LedgerQuery;
  const ledger = await ledgerService.getLedger(chartOfAccountsId, year);
  res.success(ledger, 200);
});

export const getLedgerEntries = asyncHandler(async (_req, res) => {
  const { chartOfAccountsId, year, month, journalType, ckdjMode } = res.locals
    .query as LedgerEntriesQuery;
  const entries = await ledgerService.getEntries(
    chartOfAccountsId,
    year,
    month,
    journalType,
    ckdjMode ?? null,
  );
  res.success(entries, 200);
});
