import type { Ledger, LedgerEntry } from "@dwd-jev/shared";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError, api } from "@/lib/api";
import { account, CASH, CHART } from "@/test/chart-fixtures";
import { renderRoutes, stubPage } from "@/test/render-routes";
import { GeneralLedgerSearchSchema } from "../general-ledger-search";
import { GeneralLedgerPage } from "./general-ledger-page";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: {
      jevs: { listYears: vi.fn() },
      chartOfAccounts: { list: vi.fn() },
      ledger: { get: vi.fn(), entries: vi.fn() },
    },
  };
});

const OLD_CASH = account("a9", "1-09", "Old Petty Cash", {
  deactivatedAt: new Date("2026-11-10T01:00:00Z"),
});

/** Cash: a beginning balance, January's receipts and checks, then May overdraws it. */
function ledger(overrides: Partial<Ledger> = {}): Ledger {
  return {
    account: {
      id: CASH.id,
      accountCode: "1-01",
      accountName: "Cash in Bank",
      accountType: "asset",
      isContra: false,
      normalBalance: "debit",
      deactivatedAt: null,
    },
    year: 2026,
    beginningBalance: {
      jevId: BEGINNING_BALANCE_JEV_ID,
      debit: 1_000_000n,
      credit: 0n,
      balance: 1_000_000n,
    },
    months: [
      {
        month: 1,
        rows: [
          { journalType: "crj", ckdjMode: null, entryType: "debit", amount: 500_000n },
          { journalType: "ckdj", ckdjMode: "check", entryType: "credit", amount: 200_000n },
        ],
        debitTotal: 500_000n,
        creditTotal: 200_000n,
        balance: 1_300_000n,
      },
      {
        month: 5,
        rows: [{ journalType: "ckdj", ckdjMode: "cash", entryType: "credit", amount: 1_500_000n }],
        debitTotal: 0n,
        creditTotal: 1_500_000n,
        balance: -200_000n,
      },
    ],
    debitTotal: 1_500_000n,
    creditTotal: 1_700_000n,
    balance: -200_000n,
    ...overrides,
  };
}

/** Each table row's cell texts, after the header. */
async function ledgerRows() {
  const table = await screen.findByRole("table", { name: "General ledger" });
  await within(table).findAllByRole("cell");
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    );
}

const BEGINNING_BALANCE_JEV_ID = "00000000-0000-4000-8000-0000000000b9";

const CHECKS: LedgerEntry[] = [
  {
    jevId: "00000000-0000-4000-8000-0000000000c1",
    jevNumber: "claude-test-jev-5",
    jevDate: "2026-05-04",
    description: "Claude test rent",
    debit: 0n,
    credit: 1_000_000n,
  },
  {
    jevId: "00000000-0000-4000-8000-0000000000c2",
    jevNumber: "claude-test-jev-6",
    jevDate: "2026-05-20",
    description: "Claude test supplies",
    debit: 0n,
    credit: 500_000n,
  },
];

/** A ledger table row, found by a cell's text. */
const ledgerRow = (text: string) => {
  const row = screen.getByText(text).closest("tr");
  if (!row) throw new Error(`No row with ${text}`);
  return row;
};

const CASH_URL = `/general-ledger?accountId=${CASH.id}&year=2026`;

function renderLedger(url = "/general-ledger") {
  return renderRoutes(
    [
      {
        path: "/general-ledger/",
        component: GeneralLedgerPage,
        validateSearch: GeneralLedgerSearchSchema,
      },
      { path: "/jevs/$jevId/", component: stubPage("Viewing") },
    ],
    url,
  );
}

const accountBox = () => screen.getByRole("combobox", { name: "Account" });

beforeEach(() => {
  vi.mocked(api.chartOfAccounts.list)
    .mockReset()
    .mockResolvedValue([...CHART, OLD_CASH]);
  vi.mocked(api.jevs.listYears).mockReset().mockResolvedValue([2025]);
  vi.mocked(api.ledger.get).mockReset().mockResolvedValue(ledger());
  vi.mocked(api.ledger.entries).mockReset().mockResolvedValue(CHECKS);
});

describe("GeneralLedgerPage", () => {
  it("asks for an account until one is picked", async () => {
    renderLedger();

    expect(
      await screen.findByText("Pick an account to see its ledger.", undefined, { timeout: 5_000 }),
    ).toBeVisible();
    expect(accountBox()).toHaveValue("");
  });

  it("puts the picked account in the URL and shows it in the box", async () => {
    const user = userEvent.setup();
    const router = renderLedger();

    await user.type(await screen.findByRole("combobox", { name: "Account" }), "cash");
    await user.click(await screen.findByRole("option", { name: /Cash in Bank/ }));

    expect(router.state.location.search).toEqual({ accountId: CASH.id });
    expect(accountBox()).toHaveValue("1-01 · Cash in Bank");
    expect(screen.queryByText("Pick an account to see its ledger.")).not.toBeInTheDocument();
  });

  it("offers inactive accounts, marked", async () => {
    const user = userEvent.setup();
    const router = renderLedger();

    await user.type(await screen.findByRole("combobox", { name: "Account" }), "petty");
    await user.click(await screen.findByRole("option", { name: /Old Petty Cash\s*Inactive/ }));

    expect(router.state.location.search).toEqual({ accountId: OLD_CASH.id });
    expect(accountBox()).toHaveValue("1-09 · Old Petty Cash (inactive)");
  });

  it("keeps the picked account when the box is left after typing", async () => {
    const user = userEvent.setup();
    const router = renderLedger(`/general-ledger?accountId=${CASH.id}`);
    await screen.findByDisplayValue("1-01 · Cash in Bank");

    await user.type(accountBox(), "income");
    await user.tab();

    expect(accountBox()).toHaveValue("1-01 · Cash in Bank");
    expect(router.state.location.search).toEqual({ accountId: CASH.id });
  });

  it("offers the years that have JEVs plus the current year, and keeps the pick in the URL", async () => {
    const user = userEvent.setup();
    const router = renderLedger(`/general-ledger?accountId=${CASH.id}`);
    const currentYear = new Date().getFullYear();

    await user.click(await screen.findByRole("combobox", { name: "Year" }));
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => Number(option.textContent))).toEqual([currentYear, 2025]);
    await user.click(screen.getByRole("option", { name: "2025" }));

    expect(router.state.location.search).toEqual({ accountId: CASH.id, year: 2025 });
  });

  it("falls back to the current year for a year the API won't take", async () => {
    renderLedger("/general-ledger?year=99999");

    expect(await screen.findByRole("combobox", { name: "Year" })).toHaveTextContent(
      String(new Date().getFullYear()),
    );
  });

  it("asks for the picked account and year", async () => {
    renderLedger(`/general-ledger?accountId=${CASH.id}&year=2025`);

    await screen.findByRole("table", { name: "General ledger" });
    expect(api.ledger.get).toHaveBeenCalledWith({ chartOfAccountsId: CASH.id, year: 2025 });
  });

  it("names the account, its type and its normal side", async () => {
    renderLedger(CASH_URL);

    expect(await screen.findByRole("heading", { name: "1-01 · Cash in Bank" })).toBeVisible();
    expect(screen.getByText("Asset · Normal balance: Debit")).toBeVisible();
    expect(screen.queryByText("Inactive")).not.toBeInTheDocument();
  });

  it("marks a contra account, with the normal side the server sends", async () => {
    vi.mocked(api.ledger.get).mockResolvedValue(
      ledger({
        account: {
          ...ledger().account,
          accountName: "Accumulated Depreciation",
          isContra: true,
          normalBalance: "credit",
        },
      }),
    );
    renderLedger(CASH_URL);

    expect(await screen.findByText("Asset · Contra · Normal balance: Credit")).toBeVisible();
  });

  it("lists the beginning balance, each month's journals and totals, and the year's total", async () => {
    renderLedger(CASH_URL);

    expect(await ledgerRows()).toEqual([
      ["", "Beginning balance", "GJ", "10,000.00", "", "10,000.00"],
      ["January", "", "CRJ 01", "5,000.00", "", ""],
      ["", "", "CkDJ 01", "", "2,000.00", ""],
      ["", "Total for January", "", "5,000.00", "2,000.00", "13,000.00"],
      ["May", "", "CkDJ 05", "", "15,000.00", ""],
      ["", "Total for May", "", "0.00", "15,000.00", "(2,000.00)"],
      ["", "Total for 2026", "", "15,000.00", "17,000.00", "(2,000.00)"],
    ]);
  });

  it("says when the year has no beginning balance", async () => {
    vi.mocked(api.ledger.get).mockResolvedValue(ledger({ beginningBalance: null }));
    renderLedger(CASH_URL);

    expect((await ledgerRows())[0]).toEqual(["", "No beginning balance for 2026"]);
  });

  it("says when the year has no entries", async () => {
    vi.mocked(api.ledger.get).mockResolvedValue(
      ledger({ beginningBalance: null, months: [], debitTotal: 0n, creditTotal: 0n, balance: 0n }),
    );
    renderLedger(CASH_URL);

    expect(await ledgerRows()).toEqual([["No entries in 2026."]]);
  });

  it("marks an inactive account", async () => {
    vi.mocked(api.ledger.get).mockResolvedValue(
      ledger({
        account: { ...ledger().account, deactivatedAt: new Date("2026-11-10T01:00:00Z") },
      }),
    );
    renderLedger(CASH_URL);

    const heading = await screen.findByRole("heading", { name: /Cash in Bank/ });
    expect(within(heading).getByText("Inactive")).toBeVisible();
  });

  it("shows a spinner while the ledger loads", async () => {
    vi.mocked(api.ledger.get).mockReturnValue(new Promise(() => {}));
    renderLedger(CASH_URL);

    expect(await screen.findByRole("status", { name: "Loading the ledger" })).toBeVisible();
  });

  it("shows why the ledger couldn't load, with Try again", async () => {
    vi.mocked(api.ledger.get).mockRejectedValue(new ApiError(404, "Account not found."));
    const user = userEvent.setup();
    renderLedger(CASH_URL);

    expect(await screen.findByText("Account not found.")).toBeVisible();
    vi.mocked(api.ledger.get).mockResolvedValue(ledger());
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { name: "1-01 · Cash in Bank" })).toBeVisible();
  });

  it("lists a journal row's JEVs in a dialog, and opens the one clicked", async () => {
    const user = userEvent.setup();
    const router = renderLedger(CASH_URL);
    await screen.findByText("CkDJ 05");

    await user.click(ledgerRow("CkDJ 05"));

    const dialog = await screen.findByRole("dialog", { name: "CkDJ 05 · May 2026" });
    expect(dialog).toHaveTextContent(
      "Check Disbursement Journal JEVs paid by cash posted to 1-01 · Cash in Bank.",
    );
    expect(api.ledger.entries).toHaveBeenCalledWith({
      chartOfAccountsId: CASH.id,
      year: 2026,
      month: 5,
      journalType: "ckdj",
      ckdjMode: "cash",
    });
    expect(await within(dialog).findByText("claude-test-jev-5")).toBeVisible();
    expect(within(dialog).getByText("May 20, 2026")).toBeVisible();
    expect(within(dialog).getByText("10,000.00")).toBeVisible();

    await user.click(within(dialog).getByText("claude-test-jev-6"));

    expect(await screen.findByText(`Viewing ${CHECKS[1]?.jevId}`)).toBeInTheDocument();
    // So the JEV page goes back to the ledger.
    expect(router.state.location.search).toEqual({ from: "ledger" });
  });

  it("opens a journal row from the keyboard", async () => {
    const user = userEvent.setup();
    renderLedger(CASH_URL);
    await screen.findByText("CRJ 01");

    ledgerRow("CRJ 01").focus();
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("dialog", { name: "CRJ 01 · January 2026" })).toBeVisible();
    expect(api.ledger.entries).toHaveBeenCalledWith(
      expect.objectContaining({ month: 1, journalType: "crj" }),
    );
    expect(vi.mocked(api.ledger.entries).mock.lastCall?.[0]).not.toHaveProperty("ckdjMode");
  });

  it("labels a month's check and cash CkDJ rows alike, and opens each with its own mode", async () => {
    vi.mocked(api.ledger.get).mockResolvedValue(
      ledger({
        months: [
          {
            month: 3,
            rows: [
              { journalType: "ckdj", ckdjMode: "check", entryType: "credit", amount: 300_000n },
              { journalType: "ckdj", ckdjMode: "cash", entryType: "credit", amount: 100_000n },
            ],
            debitTotal: 0n,
            creditTotal: 400_000n,
            balance: 600_000n,
          },
        ],
      }),
    );
    const user = userEvent.setup();
    renderLedger(CASH_URL);

    const rows = await ledgerRows();
    expect(rows.slice(1, 3)).toEqual([
      ["March", "", "CkDJ 03", "", "3,000.00", ""],
      ["", "", "CkDJ 03", "", "1,000.00", ""],
    ]);

    const [checkRow, cashRow] = screen.getAllByText("CkDJ 03").map((cell) => cell.closest("tr"));
    if (!checkRow || !cashRow) throw new Error("Missing CkDJ rows");
    await user.click(checkRow);
    let dialog = await screen.findByRole("dialog", { name: "CkDJ 03 · March 2026" });
    expect(dialog).toHaveTextContent("JEVs paid by check posted to");
    expect(api.ledger.entries).toHaveBeenLastCalledWith(
      expect.objectContaining({ month: 3, journalType: "ckdj", ckdjMode: "check" }),
    );

    await user.keyboard("{Escape}");
    await user.click(cashRow);
    dialog = await screen.findByRole("dialog", { name: "CkDJ 03 · March 2026" });
    expect(dialog).toHaveTextContent("JEVs paid by cash posted to");
    expect(api.ledger.entries).toHaveBeenLastCalledWith(
      expect.objectContaining({ month: 3, journalType: "ckdj", ckdjMode: "cash" }),
    );
  });

  it("doesn't open total rows", async () => {
    const user = userEvent.setup();
    renderLedger(CASH_URL);
    await screen.findByText("Total for May");

    await user.click(ledgerRow("Total for May"));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows why a row's JEVs couldn't load, with Try again", async () => {
    vi.mocked(api.ledger.entries).mockRejectedValue(new ApiError(0, "No connection."));
    const user = userEvent.setup();
    renderLedger(CASH_URL);
    await screen.findByText("CkDJ 05");

    await user.click(ledgerRow("CkDJ 05"));

    const dialog = await screen.findByRole("dialog", { name: "CkDJ 05 · May 2026" });
    expect(await within(dialog).findByText("No connection.")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("opens the beginning-balance JEV from its row", async () => {
    const user = userEvent.setup();
    const router = renderLedger(CASH_URL);
    await screen.findByText("Beginning balance");

    await user.click(ledgerRow("Beginning balance"));

    expect(await screen.findByText(`Viewing ${BEGINNING_BALANCE_JEV_ID}`)).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ from: "ledger" });
    expect(api.ledger.entries).not.toHaveBeenCalled();
  });
});
