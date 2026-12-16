import { createFileRoute } from "@tanstack/react-router";
import { ChartOfAccountsPage } from "@/features/chart-of-accounts/components/chart-of-accounts-page";

export const Route = createFileRoute("/_app/chart-of-accounts/")({
  staticData: { title: "Chart of Accounts" },
  component: ChartOfAccountsPage,
});
