import { createFileRoute } from "@tanstack/react-router";
import { jevQueries } from "@/features/jev/api/jev-queries";
import { JevEditPage } from "@/features/jev/components/jev-edit-page";
import { JevPageSearchSchema } from "@/features/jev/jev-page-search";

export const Route = createFileRoute("/_app/jevs/$jevId/edit")({
  validateSearch: JevPageSearchSchema,
  staticData: { title: "Edit Journal Entry Voucher" },
  // Starts loading during navigation or on hover, without holding the page back.
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(jevQueries.detail(params.jevId));
  },
  component: JevEditPage,
});
