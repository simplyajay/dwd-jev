import { createFileRoute } from "@tanstack/react-router";
import { GeneralLedgerPage } from "@/features/general-ledger/components/general-ledger-page";
import { GeneralLedgerSearchSchema } from "@/features/general-ledger/general-ledger-search";

export const Route = createFileRoute("/_app/general-ledger/")({
  validateSearch: GeneralLedgerSearchSchema,
  staticData: { title: "General Ledger" },
  component: GeneralLedgerPage,
});
