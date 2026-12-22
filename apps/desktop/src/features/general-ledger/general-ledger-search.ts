import { z } from "zod";
import { createRememberedSearch } from "@/lib/remembered-search";

/** The ledger's URL state; a missing year falls back to the current one. */
export const GeneralLedgerSearchSchema = z.object({
  accountId: z.uuid().optional().catch(undefined),
  // The years the API accepts.
  year: z.number().int().min(1000).max(9999).optional().catch(undefined),
});
export type GeneralLedgerSearch = z.infer<typeof GeneralLedgerSearchSchema>;

export function resolveGeneralLedgerSearch(search: GeneralLedgerSearch, today = new Date()) {
  return { accountId: search.accountId, year: search.year ?? today.getFullYear() };
}

// For the sidebar link.
const remembered = createRememberedSearch<GeneralLedgerSearch>();
export const rememberGeneralLedgerSearch = remembered.remember;
export const useRememberedGeneralLedgerSearch = remembered.useRemembered;
