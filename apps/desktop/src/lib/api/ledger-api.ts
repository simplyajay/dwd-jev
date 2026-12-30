import { LedgerEntrySchema, LedgerSchema } from "@dwd-jev/shared";
import { request } from "./http";
import type { Api } from "./types";

// The routes refuse unknown query parameters, so send only these.
export const ledgerApi: Api["ledger"] = {
  get: ({ chartOfAccountsId, year }) =>
    request({
      method: "GET",
      path: `/api/ledger?${new URLSearchParams({ chartOfAccountsId, year: String(year) })}`,
      schema: LedgerSchema,
    }),

  entries: ({ chartOfAccountsId, year, month, journalType, ckdjMode }) =>
    request({
      method: "GET",
      path: `/api/ledger/entries?${new URLSearchParams({
        chartOfAccountsId,
        year: String(year),
        month: String(month),
        journalType,
        ...(ckdjMode && { ckdjMode }),
      })}`,
      schema: LedgerEntrySchema.array(),
    }),
};
