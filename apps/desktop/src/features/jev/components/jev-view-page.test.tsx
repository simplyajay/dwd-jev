import { QueryClient } from "@tanstack/react-query";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { api } from "@/lib/api";
import { BEGINNING_BALANCE_JEV, CASH_CKDJ_JEV, SAVED_JEV } from "@/test/jev-fixtures";
import { renderRoutes, stubPage } from "@/test/render-routes";
import { jevQueries } from "../api/jev-queries";
import { JevListSearchSchema } from "../jev-list-search";
import { JevPageSearchSchema } from "../jev-page-search";
import { JevListPage } from "./jev-list-page";
import { JevViewPage } from "./jev-view-page";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: {
      jevs: { get: vi.fn(), delete: vi.fn(), listByMonth: vi.fn(), listYears: vi.fn() },
    },
  };
});

function renderViewPage() {
  return renderRoutes(
    [
      { path: "/jevs/", component: stubPage("The list") },
      { path: "/jevs/$jevId/", component: JevViewPage },
      { path: "/jevs/$jevId/edit", component: stubPage("Editing") },
    ],
    `/jevs/${SAVED_JEV.id}`,
  );
}

/** The value shown under a field's label in the read-only view. */
const shownValue = (label: string) =>
  screen.getByText(label, { selector: "p" }).nextElementSibling?.textContent;

beforeEach(() => {
  vi.mocked(api.jevs.get).mockReset().mockResolvedValue(SAVED_JEV);
  vi.mocked(api.jevs.delete).mockReset().mockResolvedValue(undefined);
  vi.mocked(api.jevs.listYears).mockReset().mockResolvedValue([2026]);
});

describe("JevViewPage", () => {
  it("shows the voucher, accounts and supporting documents read-only", async () => {
    renderViewPage();

    expect(await screen.findByText("JEV No.", { selector: "p" })).toBeVisible();
    expect(shownValue("JEV No.")).toBe("claude-test-jev-2");
    expect(shownValue("Journal")).toBe("[CKDJ] Check Disbursement Journal");
    expect(shownValue("Mode of payment")).toBe("Check");
    expect(shownValue("DV No.")).toBe("DV-001");
    expect(shownValue("Check date")).toBe("Nov 04, 2026");
    expect(shownValue("Payee")).toBe("Claude Supplies");
    expect(shownValue("Description")).toBe("Claude test purchase");
    expect(screen.queryByText("ADA No.")).not.toBeInTheDocument();
    expect(screen.queryByText("Beginning balance")).not.toBeInTheDocument();

    expect(screen.getByText("Office Supplies")).toBeVisible();
    expect(screen.getByText("INV-7")).toBeVisible();
    expect(screen.getByTestId("total-debit")).toHaveTextContent("1,500.00");
    expect(screen.getByTestId("total-credit")).toHaveTextContent("1,500.00");
    expect(screen.getByText("[PO] Purchase Order")).toBeVisible();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("shows a cash CkDJ's ADA number and date in place of the check's", async () => {
    vi.mocked(api.jevs.get).mockResolvedValue(CASH_CKDJ_JEV);
    renderViewPage();

    await screen.findByText("Mode of payment", { selector: "p" });
    expect(shownValue("Mode of payment")).toBe("Cash");
    expect(shownValue("ADA No.")).toBe("ADA-7");
    expect(shownValue("ADA date")).toBe("Nov 04, 2026");
    expect(screen.queryByText("Check No.")).not.toBeInTheDocument();
  });

  it("leaves the mode of payment out of other journals", async () => {
    vi.mocked(api.jevs.get).mockResolvedValue(BEGINNING_BALANCE_JEV);
    renderViewPage();

    await screen.findByText("Beginning balance", { selector: "p" });
    expect(screen.queryByText("Mode of payment")).not.toBeInTheDocument();
  });

  it("says who created it, and leaves out the last update when there was none", async () => {
    renderViewPage();

    expect(await screen.findByText(/Created by/)).toHaveTextContent(
      /Created by Test 1, Claude on Nov 03, 2026/,
    );
    expect(screen.queryByText(/Last updated/)).not.toBeInTheDocument();
  });

  it("says whether a General Journal JEV is a beginning balance", async () => {
    vi.mocked(api.jevs.get).mockResolvedValue(BEGINNING_BALANCE_JEV);
    renderViewPage();

    await screen.findByText("Beginning balance", { selector: "p" });
    expect(shownValue("Beginning balance")).toBe("Yes");
  });

  it("opens the edit page from Edit", async () => {
    const user = userEvent.setup();
    renderViewPage();

    await user.click(await screen.findByRole("link", { name: "Edit" }));

    expect(await screen.findByText(`Editing ${SAVED_JEV.id}`)).toBeInTheDocument();
  });

  it("goes back to the ledger, and keeps that for Edit, when opened from the ledger", async () => {
    const user = userEvent.setup();
    const router = renderRoutes(
      [
        { path: "/general-ledger/", component: stubPage("The ledger") },
        { path: "/jevs/$jevId/", component: JevViewPage, validateSearch: JevPageSearchSchema },
        {
          path: "/jevs/$jevId/edit",
          component: stubPage("Editing"),
          validateSearch: JevPageSearchSchema,
        },
      ],
      `/jevs/${SAVED_JEV.id}?from=ledger`,
    );

    await user.click(await screen.findByRole("link", { name: "Edit" }));
    expect(await screen.findByText(`Editing ${SAVED_JEV.id}`)).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ from: "ledger" });
    router.history.back();
    await user.click(await screen.findByRole("link", { name: "Back to ledger" }));

    expect(await screen.findByText("The ledger")).toBeInTheDocument();
  });

  it("returns to the ledger after deleting a JEV opened from it", async () => {
    const user = userEvent.setup();
    renderRoutes(
      [
        { path: "/general-ledger/", component: stubPage("The ledger") },
        { path: "/jevs/$jevId/", component: JevViewPage, validateSearch: JevPageSearchSchema },
      ],
      `/jevs/${SAVED_JEV.id}?from=ledger`,
    );

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete JEV claude-test-jev-2" });
    await user.type(within(dialog).getByLabelText("Your password"), "claude-test-password-1");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("The ledger")).toBeInTheDocument();
  });

  it("deletes after the password, reloads the years and returns to the list", async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    const user = userEvent.setup();
    renderViewPage();

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete JEV claude-test-jev-2" });
    await user.type(within(dialog).getByLabelText("Your password"), "claude-test-password-1");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("The list")).toBeInTheDocument();
    expect(api.jevs.delete).toHaveBeenCalledWith(SAVED_JEV.id, {
      password: "claude-test-password-1",
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: jevQueries.years().queryKey });
  });

  it("returns to a list that loads afresh, never showing the deleted JEV", async () => {
    const row = { ...SAVED_JEV, jevNumber: "claude-test-jev-2" };
    const page = { total: 1, page: 1, pageSize: 20, totalPages: 1 };
    vi.mocked(api.jevs.listByMonth).mockResolvedValue({ ...page, items: [row] });
    const user = userEvent.setup();
    renderRoutes(
      [
        { path: "/jevs/", component: JevListPage, validateSearch: JevListSearchSchema },
        { path: "/jevs/$jevId/", component: JevViewPage },
      ],
      "/jevs?year=2026&month=11",
    );
    await user.click(await screen.findByText("claude-test-jev-2", undefined, { timeout: 5_000 }));
    await screen.findByRole("button", { name: "Delete" });
    let resolveList: (value: Awaited<ReturnType<typeof api.jevs.listByMonth>>) => void = () => {};
    vi.mocked(api.jevs.listByMonth).mockReturnValue(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete JEV claude-test-jev-2" });
    await user.type(within(dialog).getByLabelText("Your password"), "claude-test-password-1");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(
      await screen.findByRole("status", { name: "Loading journal entry vouchers" }),
    ).toBeVisible();
    expect(screen.queryByText("claude-test-jev-2")).not.toBeInTheDocument();
    resolveList({ ...page, total: 0, items: [] });
    expect(await screen.findByText("No JEVs for November 2026.")).toBeVisible();
  });
});
