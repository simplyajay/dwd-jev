import type { Jev } from "@dwd-jev/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError, api } from "@/lib/api";
import { toDateOnly } from "@/lib/dates";
import { account, CASH, CHART, INCOME } from "@/test/chart-fixtures";
import { jevQueries } from "../api/jev-queries";
import { JevCreatePage } from "./jev-create-page";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { jevs: { create: vi.fn() }, chartOfAccounts: { list: vi.fn() } } };
});

// Radix uses pointer capture and scrollIntoView, and the router scrolls the window; jsdom has none.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};
window.scrollTo = () => {};

const today = new Date();
// The 15th of the calendar's opening month: never repeated as an outside day.
const PICKED_DATE = toDateOnly(new Date(today.getFullYear(), today.getMonth(), 15));

const CLAUDE = {
  id: "00000000-0000-4000-8000-000000000001",
  fullName: "Test 1, Claude",
  isSystemAccount: false,
  position: "Test Accountant",
};

const CREATED: Jev = {
  id: "00000000-0000-4000-8000-0000000000b1",
  journalType: "gj",
  jevNumber: "claude-test-jev-1",
  jevDate: PICKED_DATE,
  dvNumber: null,
  dvDate: null,
  adaNumber: null,
  adaDate: null,
  checkNumber: null,
  checkDate: null,
  payeeName: null,
  description: "Claude test entry",
  isBeginningBalance: false,
  ckdjMode: null,
  createdAt: new Date(),
  createdBy: CLAUDE,
  lastUpdatedAt: new Date(),
  lastUpdatedBy: CLAUDE,
  deletedAt: null,
  deletedBy: null,
};

function renderCreatePage() {
  const rootRoute = createRootRoute({ component: Outlet });
  const appRoute = createRoute({ getParentRoute: () => rootRoute, id: "_app" });
  const listRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "/jevs/",
    component: () => <p>The list</p>,
  });
  const createPageRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "/jevs/new",
    component: JevCreatePage,
  });
  const viewRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "/jevs/$jevId/",
    component: () => <p>Viewing the JEV</p>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      appRoute.addChildren([listRoute, createPageRoute, viewRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: ["/jevs/new"] }),
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

async function pickJournal(user: UserEvent, label: string) {
  await user.click(await screen.findByRole("combobox", { name: "Journal" }));
  await user.click(await screen.findByRole("option", { name: label }));
}

async function pickDate(user: UserEvent, fieldName: string) {
  await user.click(screen.getByRole("button", { name: fieldName }));
  await user.click(within(await screen.findByRole("grid")).getByText("15"));
}

/** Types into an amount box and leaves it, which is when the amount is taken. */
async function typeAmount(user: UserEvent, label: string, amount: string) {
  await user.type(screen.getByRole("textbox", { name: label }), amount);
  await user.tab();
}

const accountBox = (box: "code" | "name", row: number) =>
  screen.getByRole("combobox", { name: `Account ${box}, row ${row}` });

async function fillBalancedGeneralJournal(user: UserEvent) {
  await pickJournal(user, "[GJ] General Journal");
  await user.type(screen.getByLabelText("JEV No."), "claude-test-jev-1");
  await pickDate(user, "JEV date");
  await user.type(screen.getByLabelText("Description"), "Claude test entry");
  // One account by its code, the other by its name.
  await user.type(accountBox("code", 1), "1-01{Enter}");
  await typeAmount(user, "Debit, row 1", "1234.5");
  await user.type(accountBox("name", 2), "income{Enter}");
  await typeAmount(user, "Credit, row 2", "1,234.50");
}

/** A balanced CkDJ, still on Check, without the check or ADA fields. */
async function fillCheckDisbursement(user: UserEvent) {
  await pickJournal(user, "[CKDJ] Check Disbursement Journal");
  await user.type(screen.getByLabelText("JEV No."), "claude-test-jev-1");
  await pickDate(user, "JEV date");
  await user.type(screen.getByLabelText("DV No."), "DV-1");
  await pickDate(user, "DV date");
  await user.type(screen.getByLabelText("Description"), "Claude test purchase");
  await user.type(screen.getByLabelText("Payee"), "Claude Supplies");
  await user.type(accountBox("code", 1), "1-01{Enter}");
  await typeAmount(user, "Debit, row 1", "100");
  await user.type(accountBox("name", 2), "income{Enter}");
  await typeAmount(user, "Credit, row 2", "100");
}

async function payByCash(user: UserEvent) {
  await user.click(screen.getByRole("radio", { name: "Cash" }));
  await user.type(screen.getByLabelText("ADA No."), "ADA-1");
  await pickDate(user, "ADA date");
}

beforeEach(() => {
  vi.mocked(api.jevs.create).mockReset().mockResolvedValue(CREATED);
  vi.mocked(api.chartOfAccounts.list).mockReset().mockResolvedValue(CHART);
});

describe("JevCreatePage", () => {
  it("keeps everything but the journal disabled until one is picked", async () => {
    renderCreatePage();

    expect(await screen.findByLabelText("JEV No.")).toBeDisabled();
    expect(accountBox("code", 1)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Create JEV" })).toBeDisabled();
  });

  it("shows each journal's own fields, and clears them on switching", async () => {
    const user = userEvent.setup();
    renderCreatePage();

    await pickJournal(user, "[CKDJ] Check Disbursement Journal");
    await user.type(screen.getByLabelText("JEV No."), "claude-test-jev-1");
    await user.type(screen.getByLabelText("DV No."), "DV-1");
    expect(screen.getByLabelText("Check No.")).toBeInTheDocument();
    expect(screen.queryByLabelText("ADA No.")).not.toBeInTheDocument();

    await pickJournal(user, "[CDJ] Cash Disbursement Journal");

    expect(screen.getByLabelText("DV No.")).toHaveValue("");
    expect(screen.getByLabelText("ADA No.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Check No.")).not.toBeInTheDocument();
    expect(screen.getByLabelText("JEV No.")).toHaveValue("claude-test-jev-1");
  });

  it("starts a CkDJ on Check, and Cash shows the ADA fields in place of the check's", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[CKDJ] Check Disbursement Journal");
    expect(screen.getByRole("radiogroup", { name: "Mode of payment" })).toBeVisible();
    expect(screen.getByRole("radio", { name: "Check" })).toBeChecked();

    await user.click(screen.getByRole("radio", { name: "Cash" }));

    expect(screen.getByLabelText("ADA No.")).toBeVisible();
    expect(screen.getByRole("button", { name: "ADA date" })).toBeVisible();
    expect(screen.queryByLabelText("Check No.")).not.toBeInTheDocument();
    expect(screen.getByLabelText("DV No.")).toBeVisible();

    await pickJournal(user, "[CDJ] Cash Disbursement Journal");
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    await pickJournal(user, "[CKDJ] Check Disbursement Journal");
    expect(screen.getByRole("radio", { name: "Check" })).toBeChecked();
  });

  it("sends a check CkDJ with its check number and date", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await fillCheckDisbursement(user);
    await user.type(screen.getByLabelText("Check No."), "CHK-1");
    await pickDate(user, "Check date");

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    await screen.findByRole("dialog", { name: "JEV created" });
    const body = vi.mocked(api.jevs.create).mock.lastCall?.[0];
    expect(body).toMatchObject({
      journalType: "ckdj",
      ckdjMode: "check",
      checkNumber: "CHK-1",
      checkDate: PICKED_DATE,
    });
    expect(body).not.toHaveProperty("adaNumber");
  });

  it("sends a cash CkDJ with its ADA number and date, not the check's", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await fillCheckDisbursement(user);
    await user.type(screen.getByLabelText("Check No."), "CHK-1");
    await payByCash(user);

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    await screen.findByRole("dialog", { name: "JEV created" });
    const body = vi.mocked(api.jevs.create).mock.lastCall?.[0];
    expect(body).toMatchObject({
      journalType: "ckdj",
      ckdjMode: "cash",
      adaNumber: "ADA-1",
      adaDate: PICKED_DATE,
    });
    expect(body).not.toHaveProperty("checkNumber");
  });

  it("asks a cash CkDJ for its ADA number and date, not the check's", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await fillCheckDisbursement(user);
    await user.click(screen.getByRole("radio", { name: "Cash" }));

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(await screen.findByText("Please enter ADA number.")).toBeVisible();
    expect(screen.getByRole("button", { name: "ADA date" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.queryByText("Please enter Check number.")).not.toBeInTheDocument();
    expect(api.jevs.create).not.toHaveBeenCalled();
  });

  it("drops the check fields' errors on switching to Cash", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await fillCheckDisbursement(user);
    await user.click(screen.getByRole("button", { name: "Create JEV" }));
    expect(await screen.findByText("Please enter Check number.")).toBeVisible();

    await user.click(screen.getByRole("radio", { name: "Cash" }));
    await user.click(screen.getByRole("radio", { name: "Check" }));

    expect(screen.queryByText("Please enter Check number.")).not.toBeInTheDocument();
  });

  it("shows a taken ADA number under its field", async () => {
    vi.mocked(api.jevs.create).mockRejectedValue(
      new ApiError(409, "ADA number already exists.", "adaNumber"),
    );
    const user = userEvent.setup();
    renderCreatePage();
    await fillCheckDisbursement(user);
    await payByCash(user);

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(await screen.findByText("ADA number already exists.")).toBeVisible();
    expect(screen.getByLabelText("ADA No.")).toHaveAttribute("aria-invalid", "true");
  });

  it("puts each amount on the side it was typed in, and totals both sides", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[GJ] General Journal");

    await typeAmount(user, "Debit, row 1", "1500");
    await typeAmount(user, "Credit, row 2", "1000.25");

    expect(screen.getByRole("textbox", { name: "Debit, row 1" })).toHaveValue("1,500.00");
    expect(screen.getByTestId("total-debit")).toHaveTextContent("1,500.00");
    expect(screen.getByTestId("total-credit")).toHaveTextContent("1,000.25");

    // Typing in the other column moves the amount there.
    await typeAmount(user, "Credit, row 1", "500");
    expect(screen.getByRole("textbox", { name: "Debit, row 1" })).toHaveValue("");
    expect(screen.getByTestId("total-credit")).toHaveTextContent("1,500.25");
  });

  it("sends the typed dates and peso amounts, then offers what to do next", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(api.jevs.create).toHaveBeenCalledWith({
      journalType: "gj",
      jevNumber: "claude-test-jev-1",
      jevDate: PICKED_DATE,
      description: "Claude test entry",
      isBeginningBalance: false,
      accountingEntries: [
        {
          chartOfAccountsId: CASH.id,
          entryType: "debit",
          amount: 1234.5,
          explanations: [],
        },
        {
          chartOfAccountsId: INCOME.id,
          entryType: "credit",
          amount: 1234.5,
          explanations: [],
        },
      ],
      supportingDocuments: [],
    });
    const dialog = await screen.findByRole("dialog", { name: "JEV created" });
    expect(dialog).toHaveTextContent("JEV claude-test-jev-1 was saved.");
    expect(screen.getByLabelText("JEV No.")).toHaveValue("");

    await user.click(within(dialog).getByRole("link", { name: "View JEV" }));
    expect(await screen.findByText("Viewing the JEV")).toBeInTheDocument();
  });

  it("clears all of an account row's errors when any of its fields is focused", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[GJ] General Journal");

    await user.click(screen.getByRole("button", { name: "Create JEV" }));
    expect(await screen.findAllByText("Please select an account.")).toHaveLength(2);
    expect(screen.getAllByText("Enter debit or credit.")).toHaveLength(2);

    await user.click(accountBox("name", 1));

    // Row 1's account and amount messages are gone; row 2 keeps its own.
    expect(screen.getAllByText("Please select an account.")).toHaveLength(1);
    expect(screen.getAllByText("Enter debit or credit.")).toHaveLength(1);
  });

  it("refuses an unbalanced voucher without sending it", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);
    await typeAmount(user, "Credit, row 2", "1");

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(await screen.findByText("Debit and credit must be balanced.")).toBeInTheDocument();
    expect(api.jevs.create).not.toHaveBeenCalled();

    await user.click(screen.getByRole("textbox", { name: "Debit, row 1" }));
    expect(screen.queryByText("Debit and credit must be balanced.")).not.toBeInTheDocument();
  });

  it("shows the balance message alongside the rows' own errors", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[GJ] General Journal");
    await typeAmount(user, "Debit, row 1", "5");
    await typeAmount(user, "Credit, row 2", "3");

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(await screen.findByText("Debit and credit must be balanced.")).toBeInTheDocument();
    expect(screen.getAllByText("Please select an account.")).toHaveLength(2);
  });

  it("shows when explanations don't add up to their account", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);
    await user.click(screen.getAllByRole("button", { name: "Add explanation" })[0] as HTMLElement);
    await user.type(
      screen.getByRole("textbox", { name: "Reference, explanation 1, row 1" }),
      "PO-1",
    );
    await user.type(
      screen.getByRole("textbox", { name: "Description, explanation 1, row 1" }),
      "Supplier",
    );
    await typeAmount(user, "Debit, explanation 1, row 1", "1000");

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(
      await screen.findByText("Explanations must total the account's debit."),
    ).toBeInTheDocument();
    expect(api.jevs.create).not.toHaveBeenCalled();

    await user.click(screen.getByRole("textbox", { name: "Reference, explanation 1, row 1" }));
    expect(
      screen.queryByText("Explanations must total the account's debit."),
    ).not.toBeInTheDocument();
  });

  it("asks for an explanation's reference and description", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);
    await user.click(screen.getAllByRole("button", { name: "Add explanation" })[0] as HTMLElement);
    await typeAmount(user, "Debit, explanation 1, row 1", "1234.5");

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(await screen.findByText("Enter the reference and description.")).toBeInTheDocument();
    expect(api.jevs.create).not.toHaveBeenCalled();
  });

  it("sends explanations and supporting documents, without a password", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);
    await user.click(screen.getAllByRole("button", { name: "Add explanation" })[0] as HTMLElement);
    await user.type(
      screen.getByRole("textbox", { name: "Reference, explanation 1, row 1" }),
      "OR-9",
    );
    await user.type(
      screen.getByRole("textbox", { name: "Description, explanation 1, row 1" }),
      "Claude test receipt",
    );
    await typeAmount(user, "Debit, explanation 1, row 1", "1234.5");
    await user.click(screen.getByRole("button", { name: "Add document" }));
    await user.type(screen.getByRole("textbox", { name: "Document no., document 1" }), "LR-3");
    await pickDate(user, "Date, document 1");

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    await screen.findByRole("dialog", { name: "JEV created" });
    const body = vi.mocked(api.jevs.create).mock.lastCall?.[0];
    expect(body?.accountingEntries[0]?.explanations).toEqual([
      { reference: "OR-9", description: "Claude test receipt", amount: 1234.5 },
    ]);
    expect(body?.supportingDocuments).toEqual([
      { documentCode: "lr", documentNumber: "LR-3", documentDate: PICKED_DATE },
    ]);
    expect(body).not.toHaveProperty("password");
  });

  it("reloads the years that have JEVs after creating one", async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    await screen.findByRole("dialog", { name: "JEV created" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: jevQueries.years().queryKey });
  });

  it("starts a supporting document on the journal's first allowed type", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[CKDJ] Check Disbursement Journal");

    await user.click(screen.getByRole("button", { name: "Add document" }));

    expect(screen.getByRole("combobox", { name: "Type, document 1" })).toHaveTextContent(
      "[PO] Purchase Order",
    );
  });

  it("picks a supporting document's date inside the table", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[CKDJ] Check Disbursement Journal");
    await user.click(screen.getByRole("button", { name: "Add document" }));

    await pickDate(user, "Date, document 1");

    expect(screen.getByRole("button", { name: "Date, document 1" })).not.toHaveTextContent(
      "Select date",
    );
  });

  it("locks the whole form, and Back to list, while saving", async () => {
    vi.mocked(api.jevs.create).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Journal" })).toBeDisabled();
    expect(screen.getByLabelText("JEV No.")).toBeDisabled();
    expect(screen.getByRole("button", { name: "JEV date" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Debit, row 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add account" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Back to list" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("offers Beginning balance for a General Journal only, and sends it", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[CKDJ] Check Disbursement Journal");
    expect(screen.queryByRole("checkbox", { name: "Beginning balance" })).not.toBeInTheDocument();
    await fillBalancedGeneralJournal(user);

    await user.click(screen.getByRole("checkbox", { name: "Beginning balance" }));
    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    await screen.findByRole("dialog", { name: "JEV created" });
    expect(vi.mocked(api.jevs.create).mock.lastCall?.[0]).toMatchObject({
      journalType: "gj",
      jevDate: `${today.getFullYear()}-01-01`,
      isBeginningBalance: true,
    });
  });

  it("defaults a beginning balance to 1 January of its year, and only lets January be picked", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[GJ] General Journal");
    await pickDate(user, "JEV date");
    const year = today.getFullYear();

    await user.click(screen.getByRole("checkbox", { name: "Beginning balance" }));

    const date = screen.getByRole("button", { name: "JEV date" });
    expect(date).toHaveTextContent(`Jan 01, ${year}`);
    expect(screen.getByText("A beginning balance is dated in January.")).toBeVisible();
    await user.click(date);
    const calendar = within(await screen.findByRole("grid"));
    expect(calendar.getByRole("button", { name: /January 1st/ })).toBeEnabled();
    expect(calendar.getByRole("button", { name: /January 15th/ })).toBeEnabled();
    await user.selectOptions(screen.getByRole("combobox", { name: /month/i }), "Feb");
    const february = within(await screen.findByRole("grid"));
    expect(february.getByRole("button", { name: /February 15th/ })).toBeDisabled();
  });

  it("lets a beginning balance be dated any day in January", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);
    const year = today.getFullYear();
    await user.click(screen.getByRole("checkbox", { name: "Beginning balance" }));

    await user.click(screen.getByRole("button", { name: "JEV date" }));
    await user.click(
      within(await screen.findByRole("grid")).getByRole("button", { name: /January 20th/ }),
    );
    expect(screen.getByRole("button", { name: "JEV date" })).toHaveTextContent(`Jan 20, ${year}`);
    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    await screen.findByRole("dialog", { name: "JEV created" });
    expect(vi.mocked(api.jevs.create).mock.lastCall?.[0]).toMatchObject({
      jevDate: `${year}-01-20`,
      isBeginningBalance: true,
    });
  });

  it("keeps a January date when Beginning balance is ticked", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[GJ] General Journal");
    const checkbox = screen.getByRole("checkbox", { name: "Beginning balance" });
    await user.click(checkbox);
    await user.click(screen.getByRole("button", { name: "JEV date" }));
    await user.click(
      within(await screen.findByRole("grid")).getByRole("button", { name: /January 20th/ }),
    );

    await user.click(checkbox);
    await user.click(checkbox);

    expect(screen.getByRole("button", { name: "JEV date" })).toHaveTextContent(
      `Jan 20, ${today.getFullYear()}`,
    );
  });

  it("frees the date again when Beginning balance is unticked", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[GJ] General Journal");
    const checkbox = screen.getByRole("checkbox", { name: "Beginning balance" });
    await user.click(checkbox);
    await user.click(checkbox);

    expect(screen.queryByText("A beginning balance is dated in January.")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "JEV date" }));
    const calendar = within(await screen.findByRole("grid"));
    expect(calendar.getByRole("button", { name: /January 15th/ })).toBeEnabled();
  });

  it("shows the server's date rule under the JEV date", async () => {
    vi.mocked(api.jevs.create).mockRejectedValue(
      new ApiError(400, "A beginning-balance JEV must be dated in January.", "jevDate"),
    );
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(
      await screen.findByText("A beginning-balance JEV must be dated in January."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "JEV date" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("clears Beginning balance when switching to another journal and back", async () => {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[GJ] General Journal");
    await user.click(screen.getByRole("checkbox", { name: "Beginning balance" }));

    await pickJournal(user, "[CRJ] Cash Receipts Journal");
    await pickJournal(user, "[GJ] General Journal");

    expect(screen.getByRole("checkbox", { name: "Beginning balance" })).not.toBeChecked();
  });

  it("shows a second beginning balance for the year under its checkbox", async () => {
    vi.mocked(api.jevs.create).mockRejectedValue(
      new ApiError(409, "There is already a beginning-balance JEV for 2026.", "isBeginningBalance"),
    );
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);
    await user.click(screen.getByRole("checkbox", { name: "Beginning balance" }));

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(
      await screen.findByText("There is already a beginning-balance JEV for 2026."),
    ).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Beginning balance" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("shows a taken JEV number under its field", async () => {
    vi.mocked(api.jevs.create).mockRejectedValue(
      new ApiError(409, "JEV number already exists.", "jevNumber"),
    );
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(await screen.findByText("JEV number already exists.")).toBeInTheDocument();
    expect(screen.getByLabelText("JEV No.")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a rejected account on its row, and reloads the accounts", async () => {
    vi.mocked(api.jevs.create).mockRejectedValue(
      new ApiError(400, "This account is inactive.", "accountingEntries.1.chartOfAccountsId"),
    );
    const user = userEvent.setup();
    renderCreatePage();
    await fillBalancedGeneralJournal(user);

    await user.click(screen.getByRole("button", { name: "Create JEV" }));

    expect(await screen.findByText("This account is inactive.")).toBeVisible();
    expect(accountBox("code", 2)).toHaveAttribute("aria-invalid", "true");
    expect(accountBox("name", 2)).toHaveAttribute("aria-invalid", "true");
    expect(accountBox("code", 1)).toHaveAttribute("aria-invalid", "false");
    expect(api.chartOfAccounts.list).toHaveBeenCalledTimes(2);
  });
});

describe("picking an account", () => {
  async function openForm() {
    const user = userEvent.setup();
    renderCreatePage();
    await pickJournal(user, "[GJ] General Journal");
    return user;
  }
  const options = () => screen.getAllByRole("option").map((option) => option.textContent);

  it("lists accounts only once something is typed, and fills both boxes from the code box", async () => {
    const user = await openForm();

    await user.click(accountBox("code", 1));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.keyboard("4");
    await user.click(await screen.findByRole("option", { name: /Service Income/ }));

    expect(accountBox("code", 1)).toHaveValue("4-01");
    expect(accountBox("name", 1)).toHaveValue("Service Income");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("fills both boxes from the name box", async () => {
    const user = await openForm();

    await user.type(accountBox("name", 1), "bank");
    expect(options()).toEqual([expect.stringContaining("Cash in Bank")]);
    await user.keyboard("{Enter}");

    expect(accountBox("code", 1)).toHaveValue("1-01");
    expect(accountBox("name", 1)).toHaveValue("Cash in Bank");
  });

  it("finds an account by its GSO without showing it", async () => {
    const user = await openForm();

    await user.type(accountBox("name", 1), "gso-77");

    expect(options()).toEqual([expect.stringContaining("Service Income")]);
    expect(screen.getByRole("option")).not.toHaveTextContent("GSO");
  });

  it("moves through the list with the arrow keys", async () => {
    const user = await openForm();

    // "0" is in every code; the first match starts highlighted.
    await user.type(accountBox("code", 1), "0");
    expect(await screen.findAllByRole("option")).toHaveLength(3);
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");

    expect(accountBox("code", 1)).toHaveValue("4-01");
  });

  it("keeps the picked account when the box is left without typing", async () => {
    const user = await openForm();
    await user.type(accountBox("code", 1), "1-01{Enter}");

    await user.click(accountBox("code", 1));
    await user.tab();

    expect(accountBox("code", 1)).toHaveValue("1-01");
    expect(accountBox("name", 1)).toHaveValue("Cash in Bank");
  });

  it("empties both boxes when the box is left without picking, even for an exact code", async () => {
    const user = await openForm();
    await user.type(accountBox("code", 1), "1-01{Enter}");

    await user.click(accountBox("code", 1));
    await user.keyboard("502");
    await user.tab();

    expect(accountBox("code", 1)).toHaveValue("");
    expect(accountBox("name", 1)).toHaveValue("");
  });

  it("empties both boxes when typed text matching none is left by clicking elsewhere", async () => {
    const user = await openForm();
    await user.type(accountBox("code", 1), "1-01{Enter}");

    await user.click(accountBox("name", 1));
    await user.keyboard("zzz");
    expect(screen.getByText("No accounts match.")).toBeVisible();
    await user.click(screen.getByLabelText("Description"));

    expect(accountBox("code", 1)).toHaveValue("");
    expect(accountBox("name", 1)).toHaveValue("");
  });

  it("closes the list and restores the account on Escape", async () => {
    const user = await openForm();
    await user.type(accountBox("code", 1), "1-01{Enter}");

    await user.click(accountBox("code", 1));
    await user.keyboard("5{Escape}");

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(accountBox("code", 1)).toHaveValue("1-01");
  });

  it("clears both boxes when either is emptied", async () => {
    const user = await openForm();
    await user.type(accountBox("code", 1), "1-01{Enter}");

    await user.clear(accountBox("name", 1));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.tab();

    expect(accountBox("code", 1)).toHaveValue("");
    expect(accountBox("name", 1)).toHaveValue("");
  });

  it("shows both accounts that share a name", async () => {
    vi.mocked(api.chartOfAccounts.list).mockResolvedValue([
      account("b1", "1-99", "Others"),
      account("b2", "5-99", "Others"),
    ]);
    const user = await openForm();

    await user.type(accountBox("name", 1), "Others");
    expect(await screen.findAllByRole("option")).toHaveLength(2);
    await user.tab();

    // Not a choice between them.
    expect(accountBox("code", 1)).toHaveValue("");
  });

  it("offers to try again when the accounts can't be loaded", async () => {
    vi.mocked(api.chartOfAccounts.list).mockRejectedValueOnce(new ApiError(0, "No connection."));
    const user = await openForm();

    await user.type(accountBox("code", 1), "1");
    expect(await screen.findByText("No connection.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    // The two codes with a "1".
    expect(await screen.findAllByRole("option")).toHaveLength(2);
  });

  it("loads the whole chart but offers only active accounts", async () => {
    vi.mocked(api.chartOfAccounts.list).mockResolvedValue([
      account("b1", "1-98", "Claude Active"),
      account("b2", "1-99", "Claude Inactive", { deactivatedAt: new Date("2026-11-02T01:00:00Z") }),
    ]);
    const user = await openForm();

    await user.type(accountBox("name", 1), "Claude");

    expect(await screen.findAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option")).toHaveTextContent("Claude Active");
    expect(api.chartOfAccounts.list).toHaveBeenCalledWith({ includeInactive: true });
  });

  it("says when the chart is empty", async () => {
    vi.mocked(api.chartOfAccounts.list).mockResolvedValue([]);
    const user = await openForm();

    await user.type(accountBox("code", 1), "1");

    expect(await screen.findByText(/The chart of accounts is empty/)).toBeVisible();
  });
});
