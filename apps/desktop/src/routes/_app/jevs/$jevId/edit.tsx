import { createFileRoute } from "@tanstack/react-router";
import { jevQueries } from "@/features/jev/api/jev-queries";
import { JevEditPage } from "@/features/jev/components/jev-edit-page";

export const Route = createFileRoute("/_app/jevs/$jevId/edit")({
  staticData: { title: "Edit Journal Entry Voucher" },
  // Starts loading during navigation or on hover, without holding the page back.
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(jevQueries.detail(params.jevId));
  },
  component: JevEditPage,
});
