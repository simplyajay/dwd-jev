import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GeneralLedgerSearchSchema } from "@/features/general-ledger/general-ledger-search";
import { ApiError, api } from "@/lib/api";
import { account, CHART, INCOME, SUPPLIES } from "@/test/chart-fixtures";
import { renderRoutes, stubPage } from "@/test/render-routes";
import { ChartOfAccountsPage } from "./chart-of-accounts-page";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: {
      chartOfAccounts: {
        list: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        deactivate: vi.fn(),
        reactivate: vi.fn(),
        import: vi.fn(),
      },
    },
  };
});

let role: "administrator" | "user" = "user";
vi.mock("@/features/auth/auth-context", () => ({ useCurrentUser: () => ({ role }) }));

const PASSWORD = "claude-test-password-1";

const DEPRECIATION = account("a8", "1-03", "Accumulated Depreciation", { isContra: true });

const OLD = account("a9", "5-99", "Old Account", {
  deactivatedAt: new Date("2026-12-01T01:00:00Z"),
  deactivatedBy: "00000000-0000-4000-8000-0000000000c1",
});

function renderPage() {
  return renderRoutes(
    [
      { path: "/chart-of-accounts/", component: ChartOfAccountsPage },
      {
        path: "/general-ledger/",
        component: stubPage("The ledger"),
        validateSearch: GeneralLedgerSearchSchema,
      },
    ],
    "/chart-of-accounts",
  );
}

/** Each row's text: group headings as "# Type", accounts as their cells but the actions menu. */
async function rows() {
  const grid = await screen.findByRole("table", { name: "Chart of accounts" });
  await within(grid).findAllByRole("cell");
  return within(grid)
    .getAllByRole("row")
    .slice(1)
    .map((row) => {
      const heading = within(row).queryByRole("rowheader");
      if (heading) return `# ${heading.textContent}`;
      return within(row)
        .getAllByRole("cell")
        .filter((cell) => !within(cell).queryByRole("button", { name: /Actions for/ }))
        .map((cell) => cell.textContent)
        .join(" | ");
    });
}

// jsdom does no layout; the virtualized grid gets a viewport to fill.
function clientHeight(this: Element) {
  return this.getAttribute("role") === "table" ? 600 : 0;
}
const gridHeight = vi.spyOn(Element.prototype, "clientHeight", "get");
gridHeight.mockImplementation(clientHeight);
afterAll(() => gridHeight.mockRestore());

beforeEach(() => {
  role = "user";
  vi.mocked(api.chartOfAccounts.list)
    .mockReset()
    .mockResolvedValue([OLD, ...CHART]);
  for (const call of ["create", "update", "deactivate", "reactivate"] as const) {
    vi.mocked(api.chartOfAccounts[call]).mockReset().mockResolvedValue();
  }
});

describe("ChartOfAccountsPage", () => {
  it("lists the active accounts in code order, grouped by type", async () => {
    renderPage();

    expect(await rows()).toEqual([
      "# Asset",
      "1-01 | Cash in Bank",
      "# Revenue",
      "4-01 | Service Income",
      "# Expense",
      "5-02 | Office Supplies",
    ]);
    expect(screen.getByText("3 accounts")).toBeVisible();
    expect(api.chartOfAccounts.list).toHaveBeenCalledWith({ includeInactive: true });
  });

  it("marks contra accounts, under their usual type", async () => {
    vi.mocked(api.chartOfAccounts.list).mockResolvedValue([DEPRECIATION, ...CHART]);
    renderPage();

    expect((await rows()).slice(0, 3)).toEqual([
      "# Asset",
      "1-01 | Cash in Bank",
      "1-03 | Accumulated DepreciationContra",
    ]);
  });

  it("creates only the rows in view on a long chart", async () => {
    const chart = Array.from({ length: 200 }, (_, index) => {
      const code = String(index).padStart(3, "0");
      return account(`claude-test-${code}`, `1-${code}`, `Account ${code}`);
    });
    vi.mocked(api.chartOfAccounts.list).mockResolvedValue(chart);
    renderPage();

    const grid = await screen.findByRole("table", { name: "Chart of accounts" });
    await within(grid).findByText("Account 000");
    const created = within(grid).getAllByRole("row").length - 1;
    expect(created).toBeGreaterThan(5);
    expect(created).toBeLessThan(50);
    // Header, the Asset heading and all 200 accounts.
    expect(grid).toHaveAttribute("aria-rowcount", "202");
  });

  it("shows inactive accounts with a status when asked", async () => {
    const user = userEvent.setup();
    renderPage();
    await rows();

    await user.click(screen.getByRole("checkbox", { name: "Show inactive" }));

    expect(await rows()).toEqual([
      "# Asset",
      "1-01 | Cash in Bank | Active",
      "# Revenue",
      "4-01 | Service Income | Active",
      "# Expense",
      "5-02 | Office Supplies | Active",
      "5-99 | Old Account | Inactive",
    ]);
  });

  it("opens an account's ledger from its actions, for any user", async () => {
    const user = userEvent.setup();
    const router = renderPage();
    await rows();

    await user.click(screen.getByRole("button", { name: "Actions for 1-01" }));
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual([
      "View ledger",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "View ledger" }));

    expect(await screen.findByText("The ledger")).toBeInTheDocument();
    expect(router.state.location.search).toEqual({
      accountId: "00000000-0000-4000-8000-0000000000a2",
    });
  });

  it("searches by code without hyphens, or by name, but not by GSO", async () => {
    const user = userEvent.setup();
    renderPage();
    await rows();
    const search = screen.getByRole("searchbox", { name: "Search accounts" });

    await user.type(search, "401");
    expect(await rows()).toEqual(["# Revenue", "4-01 | Service Income"]);

    await user.clear(search);
    await user.type(search, "supplies");
    expect(await rows()).toEqual(["# Expense", "5-02 | Office Supplies"]);

    await user.clear(search);
    await user.type(search, "gso-77");
    expect(screen.getByText('No accounts match "gso-77".')).toBeVisible();
    expect(screen.getByText("0 accounts")).toBeVisible();
  });

  it("filters by account type", async () => {
    const user = userEvent.setup();
    renderPage();
    await rows();

    await user.click(screen.getByRole("combobox", { name: "Account type" }));
    await user.click(await screen.findByRole("option", { name: "Expense" }));

    expect(await rows()).toEqual(["# Expense", "5-02 | Office Supplies"]);

    await user.click(screen.getByRole("combobox", { name: "Account type" }));
    await user.click(await screen.findByRole("option", { name: "Liability" }));
    expect(screen.getByText("There are no active Liability accounts.")).toBeVisible();
  });

  it("says when the chart is empty", async () => {
    vi.mocked(api.chartOfAccounts.list).mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText("The chart of accounts is empty.")).toBeVisible();
  });

  it("offers to try again when the chart can't be loaded", async () => {
    vi.mocked(api.chartOfAccounts.list).mockRejectedValueOnce(new ApiError(0, "No connection."));
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await rows()).toHaveLength(6);
  });
});

describe("changing the chart", () => {
  const actions = (code: string) => screen.getByRole("button", { name: `Actions for ${code}` });

  async function renderAsAdmin() {
    role = "administrator";
    const user = userEvent.setup();
    renderPage();
    await rows();
    return user;
  }

  it("is only for administrators", async () => {
    const user = userEvent.setup();
    renderPage();
    await rows();

    expect(screen.queryByRole("button", { name: "Add account" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();
    await user.click(actions("5-02"));
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual([
      "View ledger",
    ]);
  });

  it("adds an account, showing its type from the code, and reloads the chart", async () => {
    const user = await renderAsAdmin();

    await user.click(screen.getByRole("button", { name: "Add account" }));
    const dialog = await screen.findByRole("dialog", { name: "Add account" });
    await user.type(within(dialog).getByLabelText("Account code"), "1-02");
    expect(within(dialog).getByText("Asset account")).toBeVisible();
    await user.type(within(dialog).getByLabelText("Account name"), "Petty Cash");
    await user.type(within(dialog).getByLabelText("Your password"), PASSWORD);
    await user.click(within(dialog).getByRole("button", { name: "Add account" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.chartOfAccounts.create).toHaveBeenCalledWith({
      accountCode: "1-02",
      accountName: "Petty Cash",
      gso: "",
      isContra: false,
      password: PASSWORD,
    });
    expect(api.chartOfAccounts.list).toHaveBeenCalledTimes(2);
  });

  it("adds a contra account, naming the side it takes", async () => {
    const user = await renderAsAdmin();

    await user.click(screen.getByRole("button", { name: "Add account" }));
    const dialog = await screen.findByRole("dialog", { name: "Add account" });
    const contra = within(dialog).getByRole("checkbox", { name: "Contra account" });
    expect(contra).not.toBeChecked();
    expect(within(dialog).getByText(/Its normal balance is the opposite/)).toBeVisible();

    await user.type(within(dialog).getByLabelText("Account code"), "1-03");
    expect(
      within(dialog).getByText(
        "Tick it if the normal balance is Credit, the opposite of other Asset accounts.",
      ),
    ).toBeVisible();
    await user.click(contra);
    expect(
      within(dialog).getByText("Normal balance: Credit, the opposite of other Asset accounts."),
    ).toBeVisible();
    await user.type(within(dialog).getByLabelText("Account name"), "Accumulated Depreciation");
    await user.type(within(dialog).getByLabelText("Your password"), PASSWORD);
    await user.click(within(dialog).getByRole("button", { name: "Add account" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.chartOfAccounts.create).toHaveBeenCalledWith(
      expect.objectContaining({ accountCode: "1-03", isContra: true }),
    );
  });

  it("puts the server's message on its field, or above the form without one", async () => {
    vi.mocked(api.chartOfAccounts.create)
      .mockRejectedValueOnce(new ApiError(409, "Account code 1-01 already exists.", "accountCode"))
      .mockRejectedValueOnce(new ApiError(409, "The chart changed. Please try again."));
    const user = await renderAsAdmin();

    await user.click(screen.getByRole("button", { name: "Add account" }));
    const dialog = await screen.findByRole("dialog", { name: "Add account" });
    await user.type(within(dialog).getByLabelText("Account code"), "1-01");
    await user.type(within(dialog).getByLabelText("Account name"), "Cash");
    await user.type(within(dialog).getByLabelText("Your password"), PASSWORD);
    const submit = within(dialog).getByRole("button", { name: "Add account" });

    await user.click(submit);
    expect(await within(dialog).findByText("Account code 1-01 already exists.")).toBeVisible();
    expect(within(dialog).getByLabelText("Account code")).toHaveAttribute("aria-invalid", "true");

    await user.click(submit);
    expect(await within(dialog).findByText("The chart changed. Please try again.")).toBeVisible();
  });

  it("shows a taken GSO under the GSO field", async () => {
    vi.mocked(api.chartOfAccounts.update).mockRejectedValueOnce(
      new ApiError(409, "GSO belongs to an inactive account.", "gso"),
    );
    const user = await renderAsAdmin();

    await user.click(actions("4-01"));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit account" });
    const gso = within(dialog).getByLabelText(/GSO code/);
    await user.type(gso, "a");
    await user.type(within(dialog).getByLabelText("Your password"), PASSWORD);
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(await within(dialog).findByText("GSO belongs to an inactive account.")).toBeVisible();
    expect(gso).toHaveAttribute("aria-invalid", "true");
  });

  it("edits an account from its current values, GSO included", async () => {
    const user = await renderAsAdmin();

    await user.click(actions("4-01"));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit account" });
    expect(within(dialog).getByLabelText("Account code")).toHaveValue("4-01");
    expect(within(dialog).getByLabelText(/GSO code/)).toHaveValue("GSO-77");
    const save = within(dialog).getByRole("button", { name: "Save changes" });
    expect(save).toBeDisabled();

    await user.type(within(dialog).getByLabelText("Account name"), " (changed)");
    await user.type(within(dialog).getByLabelText("Your password"), PASSWORD);
    await user.click(save);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.chartOfAccounts.update).toHaveBeenCalledWith(INCOME.id, {
      accountCode: "4-01",
      accountName: "Service Income (changed)",
      gso: "GSO-77",
      isContra: false,
      password: PASSWORD,
    });
  });

  it("keeps a contra account's flag when editing something else", async () => {
    vi.mocked(api.chartOfAccounts.list).mockResolvedValue([DEPRECIATION, ...CHART]);
    const user = await renderAsAdmin();

    await user.click(actions("1-03"));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit account" });
    expect(within(dialog).getByRole("checkbox", { name: "Contra account" })).toBeChecked();
    await user.type(within(dialog).getByLabelText("Account name"), " (changed)");
    await user.type(within(dialog).getByLabelText("Your password"), PASSWORD);
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.chartOfAccounts.update).toHaveBeenCalledWith(
      DEPRECIATION.id,
      expect.objectContaining({
        accountName: "Accumulated Depreciation (changed)",
        isContra: true,
      }),
    );
  });

  it("saves a change to the contra flag alone", async () => {
    vi.mocked(api.chartOfAccounts.list).mockResolvedValue([DEPRECIATION, ...CHART]);
    const user = await renderAsAdmin();

    await user.click(actions("1-03"));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit account" });
    const save = within(dialog).getByRole("button", { name: "Save changes" });
    expect(save).toBeDisabled();
    await user.click(within(dialog).getByRole("checkbox", { name: "Contra account" }));
    expect(save).toBeEnabled();
    await user.type(within(dialog).getByLabelText("Your password"), PASSWORD);
    await user.click(save);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.chartOfAccounts.update).toHaveBeenCalledWith(
      DEPRECIATION.id,
      expect.objectContaining({ isContra: false }),
    );
  });

  it("deactivates an active account", async () => {
    const user = await renderAsAdmin();

    await user.click(actions("5-02"));
    await user.click(await screen.findByRole("menuitem", { name: "Deactivate" }));
    const dialog = await screen.findByRole("dialog", { name: "Deactivate account" });
    await user.type(within(dialog).getByLabelText("Your password"), PASSWORD);
    await user.click(within(dialog).getByRole("button", { name: "Deactivate" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.chartOfAccounts.deactivate).toHaveBeenCalledWith(SUPPLIES.id, PASSWORD);
  });

  it("only offers to reactivate an inactive account", async () => {
    const user = await renderAsAdmin();
    await user.click(screen.getByRole("checkbox", { name: "Show inactive" }));

    await user.click(actions("5-99"));
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual([
      "View ledger",
      "Reactivate",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Reactivate" }));
    const dialog = await screen.findByRole("dialog", { name: "Reactivate account" });
    await user.type(within(dialog).getByLabelText("Your password"), PASSWORD);
    await user.click(within(dialog).getByRole("button", { name: "Reactivate" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.chartOfAccounts.reactivate).toHaveBeenCalledWith(OLD.id, PASSWORD);
  });
});

describe("importing", () => {
  const csv = (name: string, lines: string[]) => new File([lines.join("\n")], name);
  const GOOD = csv("chart.csv", [
    "ACCOUNT CODE,ACCOUNT NAME",
    "1-02,Petty Cash",
    "4-01,Service Income",
    "5-99,Old Account",
  ]);

  async function openImport() {
    role = "administrator";
    const user = userEvent.setup();
    renderPage();
    await rows();
    await user.click(screen.getByRole("button", { name: "Import" }));
    const dialog = await screen.findByRole("dialog", { name: "Import accounts" });
    const choose = async (file: File) => {
      // biome-ignore lint/style/noNonNullAssertion: the dialog always has its file input
      await user.upload(dialog.querySelector<HTMLInputElement>("input[type=file]")!, file);
    };
    return { user, dialog, choose };
  }

  it("lists every row the file can't import, by its row in the file", async () => {
    const { dialog, choose } = await openImport();

    await choose(
      csv("bad.csv", ["ACCOUNT CODE,ACCOUNT NAME", "1-02,Petty Cash", ",No code", "1-02,Again"]),
    );

    expect(await within(dialog).findByText(/bad.csv: 2 rows can't be imported/)).toBeVisible();
    expect(within(dialog).getByText("Please enter account code.")).toBeVisible();
    expect(within(dialog).getByText("Row 3")).toBeVisible();
    expect(within(dialog).getByText("Account code 1-02 is already in row 2.")).toBeVisible();
    expect(api.chartOfAccounts.import).not.toHaveBeenCalled();
  });

  it("imports after the password, then shows what was added and skipped", async () => {
    vi.mocked(api.chartOfAccounts.import).mockResolvedValue({
      importId: "00000000-0000-4000-8000-0000000000d1",
      added: [account("a5", "1-02", "Petty Cash")],
      skipped: [
        { accountCode: "4-01", accountName: "Service Income", reason: "exists" },
        { accountCode: "5-99", accountName: "Old Account", reason: "inactive" },
      ],
    });
    const { user, dialog, choose } = await openImport();

    await choose(GOOD);
    expect(await within(dialog).findByText("chart.csv")).toBeVisible();
    expect(within(dialog).getByRole("table", { name: "Accounts in the file" })).toBeVisible();
    await user.type(within(dialog).getByLabelText("Your password"), PASSWORD);
    await user.click(within(dialog).getByRole("button", { name: "Import 3 accounts" }));

    expect(await screen.findByRole("dialog", { name: "Accounts imported" })).toHaveTextContent(
      "Added 1 account. Skipped 2 accounts already in the chart.",
    );
    expect(api.chartOfAccounts.import).toHaveBeenCalledWith({
      accounts: [
        { accountCode: "1-02", accountName: "Petty Cash" },
        { accountCode: "4-01", accountName: "Service Income" },
        { accountCode: "5-99", accountName: "Old Account" },
      ],
      password: PASSWORD,
    });
    expect(screen.getByText(/1 skipped account is in the chart but inactive/)).toBeVisible();
    expect(screen.getByText("In the chart, inactive")).toBeVisible();
    expect(api.chartOfAccounts.list).toHaveBeenCalledTimes(2);
  });

  it("reads a contra column, shows it before and after, and sends only the contra ones", async () => {
    vi.mocked(api.chartOfAccounts.import).mockResolvedValue({
      importId: "00000000-0000-4000-8000-0000000000d1",
      added: [account("a5", "1-02", "Petty Cash"), DEPRECIATION],
      skipped: [],
    });
    const { user, dialog, choose } = await openImport();
    expect(dialog).toHaveTextContent('and contra with "yes" for contra accounts');

    await choose(
      csv("chart.csv", [
        "account_code,account_name,contra",
        "1-02,Petty Cash,",
        "1-03,Accumulated Depreciation,yes",
      ]),
    );
    const file = await within(dialog).findByRole("table", { name: "Accounts in the file" });
    expect(within(file).getByRole("row", { name: /1-03/ })).toHaveTextContent(
      "1-03Accumulated DepreciationYes",
    );
    await user.type(within(dialog).getByLabelText("Your password"), PASSWORD);
    await user.click(within(dialog).getByRole("button", { name: "Import 2 accounts" }));

    const result = await screen.findByRole("dialog", { name: "Accounts imported" });
    expect(api.chartOfAccounts.import).toHaveBeenCalledWith({
      accounts: [
        { accountCode: "1-02", accountName: "Petty Cash" },
        { accountCode: "1-03", accountName: "Accumulated Depreciation", isContra: true },
      ],
      password: PASSWORD,
    });
    const added = within(result).getByRole("table", { name: "Added accounts" });
    expect(within(added).getByRole("columnheader", { name: "Contra" })).toBeVisible();
    expect(within(added).getByRole("row", { name: /1-03/ })).toHaveTextContent("Yes");
  });

  it("doesn't call it a success when nothing was added", async () => {
    vi.mocked(api.chartOfAccounts.import).mockResolvedValue({
      importId: null,
      added: [],
      skipped: [
        { accountCode: "1-02", accountName: "Petty Cash", reason: "exists" },
        { accountCode: "4-01", accountName: "Service Income", reason: "exists" },
        { accountCode: "5-99", accountName: "Old Account", reason: "exists" },
      ],
    });
    const { user, dialog, choose } = await openImport();

    await choose(GOOD);
    await user.type(await within(dialog).findByLabelText("Your password"), PASSWORD);
    await user.click(within(dialog).getByRole("button", { name: "Import 3 accounts" }));

    expect(await screen.findByRole("dialog", { name: "No accounts added" })).toHaveTextContent(
      "No accounts were added. All 3 are already in the chart.",
    );
  });

  it("shows the server's row errors with the file's row number", async () => {
    vi.mocked(api.chartOfAccounts.import).mockRejectedValue(
      new ApiError(400, "Row 2: Please enter account name."),
    );
    const { user, dialog, choose } = await openImport();

    await choose(GOOD);
    await user.type(await within(dialog).findByLabelText("Your password"), PASSWORD);
    await user.click(within(dialog).getByRole("button", { name: "Import 3 accounts" }));

    expect(await within(dialog).findByText("Row 3: Please enter account name.")).toBeVisible();
  });

  it("names the row whose GSO is taken, and only calls other conflicts a changed chart", async () => {
    vi.mocked(api.chartOfAccounts.import)
      .mockRejectedValueOnce(new ApiError(409, "Row 2: GSO GSO-7 is already used by account 1-01."))
      .mockRejectedValueOnce(new ApiError(409, "Conflict."));
    const { user, dialog, choose } = await openImport();

    await choose(GOOD);
    await user.type(await within(dialog).findByLabelText("Your password"), PASSWORD);
    const submit = within(dialog).getByRole("button", { name: "Import 3 accounts" });
    await user.click(submit);
    expect(
      await within(dialog).findByText("Row 3: GSO GSO-7 is already used by account 1-01."),
    ).toBeVisible();

    await user.click(submit);
    expect(
      await within(dialog).findByText("The chart changed during the import. Please try again."),
    ).toBeVisible();
  });
});
