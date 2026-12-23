import type { ChartOfAccountsRevision } from "@dwd-jev/shared";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError, api } from "@/lib/api";
import { CASH, INCOME } from "@/test/chart-fixtures";
import { CLAUDE } from "@/test/jev-fixtures";
import { renderRoutes, stubPage } from "@/test/render-routes";
import { AuditLogDetailPage } from "./audit-log-detail-page";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: { chartOfAccounts: { get: vi.fn(), getRevision: vi.fn(), getImport: vi.fn() } },
  };
});

const ID = "00000000-0000-4000-8000-0000000000aa";

const REVISION: ChartOfAccountsRevision = {
  id: ID,
  chartOfAccountsId: CASH.id,
  beforeData: { accountCode: "1-01", accountName: "Petty Cash", gso: null, isContra: false },
  afterData: { accountCode: "1-01", accountName: "Cash in Bank", gso: null, isContra: false },
  updatedBy: CLAUDE,
  updatedAt: new Date("2026-11-05T02:30:00Z"),
  importId: null,
};

function renderEntry(action: string) {
  return renderRoutes(
    [
      { path: "/audit-logs/", component: stubPage("The audit log") },
      { path: "/audit-logs/$documentType/$action/$documentId", component: AuditLogDetailPage },
    ],
    `/audit-logs/account/${action}/${ID}`,
  );
}

const shownValue = (label: string) =>
  screen.getByText(label, { selector: "p" }).nextElementSibling?.textContent;

beforeEach(() => {
  vi.mocked(api.chartOfAccounts.getRevision).mockReset().mockResolvedValue(REVISION);
  vi.mocked(api.chartOfAccounts.get).mockReset().mockResolvedValue(CASH);
  vi.mocked(api.chartOfAccounts.getImport).mockReset();
});

describe("an account's audit log entry", () => {
  it("shows a create as the account it added", async () => {
    vi.mocked(api.chartOfAccounts.getRevision).mockResolvedValue({ ...REVISION, beforeData: null });
    renderEntry("create");

    expect(await screen.findByText(/Created by/)).toHaveTextContent("Created by Test 1, Claude");
    expect(api.chartOfAccounts.getRevision).toHaveBeenCalledWith(ID);
    expect(shownValue("Account name")).toBe("Cash in Bank");
    expect(shownValue("Type")).toBe("Asset");
    expect(screen.queryByText("GSO")).not.toBeInTheDocument();
    expect(screen.queryByText("Contra")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Before" })).not.toBeInTheDocument();
  });

  it("shows an update's two versions with what changed marked", async () => {
    const user = userEvent.setup();
    renderEntry("update");

    expect(await screen.findByText(/Updated by/)).toBeVisible();
    expect(shownValue("Account code")).toBe("1-01");
    expect(shownValue("Account name")).toBe("Cash in Bank (changed)");
    expect(screen.getByText("Changed field")).toBeVisible();

    await user.click(screen.getByRole("radio", { name: "Before" }));

    expect(shownValue("Account name")).toBe("Petty Cash (changed)");
  });

  it("shows the GSO when an update set or cleared it", async () => {
    vi.mocked(api.chartOfAccounts.getRevision).mockResolvedValue({
      ...REVISION,
      beforeData: { ...REVISION.afterData, gso: "GSO-1" },
    });
    renderEntry("update");

    await screen.findByText(/Updated by/);
    expect(shownValue("GSO")).toBe("— (changed)");
  });

  it("marks an update that made the account contra", async () => {
    const user = userEvent.setup();
    vi.mocked(api.chartOfAccounts.getRevision).mockResolvedValue({
      ...REVISION,
      beforeData: REVISION.afterData,
      afterData: { ...REVISION.afterData, isContra: true },
    });
    renderEntry("update");

    await screen.findByText(/Updated by/);
    expect(shownValue("Contra")).toBe("Yes (changed)");
    expect(screen.getByText("Changed field")).toBeVisible();

    await user.click(screen.getByRole("radio", { name: "Before" }));

    expect(shownValue("Contra")).toBe("No (changed)");
  });

  it("shows a deactivated account as it is now, inactive ones too", async () => {
    vi.mocked(api.chartOfAccounts.get).mockResolvedValue({
      ...CASH,
      deactivatedAt: new Date("2026-11-06T03:00:00Z"),
      deactivatedBy: CLAUDE.id,
    });
    renderEntry("deactivate");

    expect(await screen.findByText("Current account details")).toBeVisible();
    expect(api.chartOfAccounts.get).toHaveBeenCalledWith(ID, { includeInactive: true });
    expect(shownValue("Status")).toContain("Inactive since Nov 06, 2026");
  });

  it("takes who and when from the clicked log row", async () => {
    const router = renderEntry("create");
    await screen.findByText("Account code");

    await router.navigate({
      to: "/audit-logs/$documentType/$action/$documentId",
      params: { documentType: "account", action: "reactivate", documentId: ID },
      state: { auditLogEntry: { actorName: "Test 2, Claude", at: "2026-11-07T04:00:00Z" } },
    });

    expect(await screen.findByText(/Reactivated by/)).toHaveTextContent(
      "Reactivated by Test 2, Claude on Nov 07, 2026",
    );
    expect(shownValue("Status")).toBe("Active");
  });

  it("lists what an import added and skipped", async () => {
    vi.mocked(api.chartOfAccounts.getImport).mockResolvedValue({
      id: ID,
      importedBy: CLAUDE,
      importedAt: new Date("2026-11-05T02:30:00Z"),
      addedCount: 2,
      skippedCount: 2,
      added: [
        {
          chartOfAccountsId: INCOME.id,
          accountCode: "4-01",
          accountName: "Service Income",
          gso: "GSO-77",
          isContra: false,
          accountType: "revenue",
        },
        {
          chartOfAccountsId: "00000000-0000-4000-8000-0000000000b1",
          accountCode: "4-02",
          accountName: "Sales Discounts",
          gso: null,
          isContra: true,
          accountType: "revenue",
        },
      ],
      skipped: [
        { accountCode: "1-01", accountName: "Cash in Bank", reason: "exists" },
        { accountCode: "1-02", accountName: "Petty Cash", reason: "inactive" },
      ],
    });
    renderEntry("import");

    const added = await screen.findByRole("table", { name: "Added accounts" });
    expect(within(added).getByRole("row", { name: /4-01/ })).toHaveTextContent(
      "4-01Service IncomeRevenueGSO-77",
    );
    expect(within(added).getByRole("row", { name: /4-02/ })).toHaveTextContent(
      "4-02Sales DiscountsRevenue · Contra—",
    );
    const skipped = screen.getByRole("table", { name: "Skipped accounts" });
    expect(within(skipped).getByRole("row", { name: /1-01/ })).toHaveTextContent(
      "Already in the chart",
    );
    expect(within(skipped).getByRole("row", { name: /1-02/ })).toHaveTextContent("inactive");
    expect(screen.getByText("Skipped (2)")).toBeVisible();
  });

  it("shows a load error with a way to retry", async () => {
    vi.mocked(api.chartOfAccounts.getRevision).mockRejectedValue(
      new ApiError(404, "Revision not found."),
    );
    renderEntry("update");

    expect(await screen.findByText("Revision not found.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("doesn't show an action accounts don't have", async () => {
    renderEntry("delete");

    expect(await screen.findByText("This audit log entry can't be shown.")).toBeVisible();
  });
});
