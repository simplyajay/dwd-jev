import { QueryClient } from "@tanstack/react-query";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError, api } from "@/lib/api";
import { CASH, CHART, INCOME, SUPPLIES } from "@/test/chart-fixtures";
import { BEGINNING_BALANCE_JEV, CASH_CKDJ_JEV, SAVED_JEV } from "@/test/jev-fixtures";
import { renderRoutes, stubPage } from "@/test/render-routes";
import { jevQueries } from "../api/jev-queries";
import { JevPageSearchSchema } from "../jev-page-search";
import { JevEditPage } from "./jev-edit-page";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: { jevs: { get: vi.fn(), update: vi.fn() }, chartOfAccounts: { list: vi.fn() } },
  };
});

function renderEditPage() {
  return renderRoutes(
    [
      { path: "/jevs/", component: stubPage("The list") },
      { path: "/jevs/$jevId/", component: stubPage("Viewing") },
      { path: "/jevs/$jevId/edit", component: JevEditPage },
    ],
    `/jevs/${SAVED_JEV.id}/edit`,
  );
}

const accountBox = (box: "code" | "name", row: number) =>
  screen.getByRole("combobox", { name: `Account ${box}, row ${row}` });

type User = ReturnType<typeof userEvent.setup>;

async function changePayee(user: User) {
  const payee = await screen.findByLabelText("Payee");
  await user.clear(payee);
  await user.type(payee, "Claude Office Depot");
}

/** Presses Save, then confirms with the password in the dialog it opens. */
async function saveWithPassword(user: User, password = "claude-test-password-1") {
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  const dialog = await screen.findByRole("dialog", {
    name: "Save changes to JEV claude-test-jev-2",
  });
  await user.type(within(dialog).getByLabelText("Your password"), password);
  await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
  return dialog;
}

beforeEach(() => {
  vi.mocked(api.jevs.get).mockReset().mockResolvedValue(SAVED_JEV);
  vi.mocked(api.jevs.update).mockReset().mockResolvedValue(SAVED_JEV);
  vi.mocked(api.chartOfAccounts.list).mockReset().mockResolvedValue(CHART);
});

describe("JevEditPage", () => {
  it("names the JEV being edited by its saved number and journal", async () => {
    const user = userEvent.setup();
    renderEditPage();
    await changePayee(user);
    await user.clear(screen.getByLabelText("JEV No."));
    await user.type(screen.getByLabelText("JEV No."), "claude-test-jev-9");

    expect(screen.getByText(/Editing JEV/)).toHaveTextContent(
      "Editing JEV claude-test-jev-2 · [CKDJ] Check Disbursement Journal",
    );
  });

  it("fills the form from the saved JEV", async () => {
    renderEditPage();

    expect(await screen.findByLabelText("JEV No.")).toHaveValue("claude-test-jev-2");
    expect(screen.getByRole("combobox", { name: "Journal" })).toHaveTextContent(
      "[CKDJ] Check Disbursement Journal",
    );
    expect(screen.getByLabelText("DV No.")).toHaveValue("DV-001");
    expect(screen.getByLabelText("Payee")).toHaveValue("Claude Supplies");
    expect(accountBox("code", 1)).toHaveValue("5-02");
    expect(accountBox("name", 1)).toHaveValue("Office Supplies");
    expect(screen.getByRole("textbox", { name: "Debit, row 1" })).toHaveValue("1,500.00");
    expect(screen.getByRole("textbox", { name: "Credit, row 2" })).toHaveValue("1,500.00");
    expect(screen.getByRole("textbox", { name: "Reference, explanation 1, row 1" })).toHaveValue(
      "INV-7",
    );
    expect(screen.getByRole("textbox", { name: "Description, explanation 1, row 1" })).toHaveValue(
      "Supplier invoice",
    );
    expect(screen.getByRole("textbox", { name: "Document no., document 1" })).toHaveValue("PO-12");
  });

  it("opens a cash CkDJ on Cash, with its ADA number", async () => {
    vi.mocked(api.jevs.get).mockResolvedValue(CASH_CKDJ_JEV);
    renderEditPage();

    expect(await screen.findByRole("radio", { name: "Cash" })).toBeChecked();
    expect(screen.getByLabelText("ADA No.")).toHaveValue("ADA-7");
    expect(screen.queryByLabelText("Check No.")).not.toBeInTheDocument();
  });

  it("saves a change of mode, with the new mode's fields", async () => {
    vi.mocked(api.jevs.get).mockResolvedValue(CASH_CKDJ_JEV);
    const user = userEvent.setup();
    renderEditPage();
    await user.click(await screen.findByRole("radio", { name: "Check" }));
    await user.type(screen.getByLabelText("Check No."), "CHK-10");
    await user.click(screen.getByRole("button", { name: "Check date" }));
    await user.click(within(await screen.findByRole("grid")).getByText("15"));

    await saveWithPassword(user);

    await screen.findByText(`Viewing ${SAVED_JEV.id}`);
    const body = vi.mocked(api.jevs.update).mock.lastCall?.[1];
    expect(body).toMatchObject({ ckdjMode: "check", checkNumber: "CHK-10" });
    expect(body).not.toHaveProperty("adaNumber");
  });

  it("keeps an inactive account the JEV already has, but doesn't offer it", async () => {
    vi.mocked(api.chartOfAccounts.list).mockResolvedValue([CASH, INCOME]);
    const user = userEvent.setup();
    renderEditPage();
    await screen.findByLabelText("JEV No.");
    expect(accountBox("code", 1)).toHaveValue("5-02");

    await user.type(accountBox("code", 2), "office");

    expect(await screen.findByText("No accounts match.")).toBeVisible();
  });

  it("keeps Save disabled until something changes", async () => {
    const user = userEvent.setup();
    renderEditPage();
    const save = await screen.findByRole("button", { name: "Save changes" });
    expect(save).toBeDisabled();

    await changePayee(user);

    expect(save).toBeEnabled();
  });

  it("asks for the password before saving", async () => {
    const user = userEvent.setup();
    renderEditPage();
    await changePayee(user);

    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByRole("dialog", { name: "Save changes to JEV claude-test-jev-2" }),
    ).toBeVisible();
    expect(api.jevs.update).not.toHaveBeenCalled();
  });

  it("keeps going back to the ledger when the JEV was opened from it", async () => {
    const user = userEvent.setup();
    const router = renderRoutes(
      [
        { path: "/general-ledger/", component: stubPage("The ledger") },
        {
          path: "/jevs/$jevId/",
          component: stubPage("Viewing"),
          validateSearch: JevPageSearchSchema,
        },
        { path: "/jevs/$jevId/edit", component: JevEditPage, validateSearch: JevPageSearchSchema },
      ],
      `/jevs/${SAVED_JEV.id}/edit?from=ledger`,
    );
    expect(await screen.findByRole("link", { name: "Back to ledger" })).toBeVisible();
    await changePayee(user);

    await saveWithPassword(user);

    expect(await screen.findByText(`Viewing ${SAVED_JEV.id}`)).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ from: "ledger" });
  });

  it("sends the whole JEV in pesos with the password, and opens it after saving", async () => {
    const user = userEvent.setup();
    renderEditPage();
    await changePayee(user);
    const description = screen.getByRole("textbox", {
      name: "Description, explanation 1, row 1",
    });
    await user.clear(description);
    await user.type(description, "Claude test invoice");

    await saveWithPassword(user);

    expect(await screen.findByText(`Viewing ${SAVED_JEV.id}`)).toBeInTheDocument();
    expect(api.jevs.update).toHaveBeenCalledWith(
      SAVED_JEV.id,
      expect.objectContaining({
        journalType: "ckdj",
        jevNumber: "claude-test-jev-2",
        dvNumber: "DV-001",
        checkDate: "2026-11-04",
        payeeName: "Claude Office Depot",
        accountingEntries: [
          expect.objectContaining({
            chartOfAccountsId: SUPPLIES.id,
            entryType: "debit",
            amount: 1500,
            explanations: [
              { reference: "INV-7", description: "Claude test invoice", amount: 1500 },
            ],
          }),
          expect.objectContaining({
            chartOfAccountsId: CASH.id,
            entryType: "credit",
            amount: 1500,
          }),
        ],
        supportingDocuments: [
          { documentCode: "po", documentNumber: "PO-12", documentDate: "2026-11-01" },
        ],
        password: "claude-test-password-1",
      }),
    );
  });

  it("shows a wrong password on the password field and stays on the form", async () => {
    vi.mocked(api.jevs.update).mockRejectedValue(
      new ApiError(403, "Incorrect password.", "password"),
    );
    const user = userEvent.setup();
    renderEditPage();
    await changePayee(user);

    const dialog = await saveWithPassword(user, "not-the-password");

    expect(await within(dialog).findByText("Incorrect password.")).toBeVisible();
    expect(within(dialog).getByLabelText("Your password")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText(`Viewing ${SAVED_JEV.id}`)).not.toBeInTheDocument();
  });

  it("reloads the years that have JEVs after saving", async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    const user = userEvent.setup();
    renderEditPage();
    await changePayee(user);

    await saveWithPassword(user);

    await screen.findByText(`Viewing ${SAVED_JEV.id}`);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: jevQueries.years().queryKey });
  });

  it("keeps a beginning balance when saving other changes", async () => {
    vi.mocked(api.jevs.get).mockResolvedValue(BEGINNING_BALANCE_JEV);
    vi.mocked(api.jevs.update).mockResolvedValue(BEGINNING_BALANCE_JEV);
    const user = userEvent.setup();
    renderEditPage();
    expect(await screen.findByRole("checkbox", { name: "Beginning balance" })).toBeChecked();
    const description = screen.getByLabelText("Description");
    await user.type(description, " (edited)");

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Save changes to JEV claude-test-jev-3",
    });
    await user.type(within(dialog).getByLabelText("Your password"), "claude-test-password-1");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await screen.findByText(`Viewing ${BEGINNING_BALANCE_JEV.id}`);
    expect(api.jevs.update).toHaveBeenCalledWith(
      BEGINNING_BALANCE_JEV.id,
      expect.objectContaining({ journalType: "gj", isBeginningBalance: true }),
    );
  });

  it("disables Save and counts down after too many attempts", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    vi.mocked(api.jevs.update).mockRejectedValue(
      new ApiError(429, "Too many requests. Try again in 45 seconds.", undefined, 45),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderEditPage();
    await changePayee(user);

    await saveWithPassword(user);

    expect(await screen.findByText("Too many requests. Try again in 45 seconds.")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(api.jevs.update).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(screen.getByText("Too many requests. Try again in 43 seconds.")).toBeVisible();

    await act(() => vi.advanceTimersByTimeAsync(43_000));
    expect(screen.queryByText(/Too many requests/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });

  it("shows a taken DV number under its field", async () => {
    vi.mocked(api.jevs.update).mockRejectedValue(
      new ApiError(409, "DV number is already in use.", "dvNumber"),
    );
    const user = userEvent.setup();
    renderEditPage();
    await changePayee(user);

    await saveWithPassword(user);

    expect(await screen.findByText("DV number is already in use.")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("DV No.")).toHaveAttribute("aria-invalid", "true");
  });

  it("asks before leaving with unsaved changes", async () => {
    const user = userEvent.setup();
    renderEditPage();
    await changePayee(user);

    await user.click(screen.getByRole("link", { name: "Back to list" }));
    const dialog = await screen.findByRole("dialog", { name: "Discard unsaved changes?" });
    expect(dialog).toHaveTextContent("Your changes to this JEV haven't been saved.");
    await user.click(screen.getByRole("button", { name: "Keep editing" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Payee")).toHaveValue("Claude Office Depot");

    await user.click(screen.getByRole("link", { name: "Back to list" }));
    await user.click(await screen.findByRole("button", { name: "Discard" }));

    expect(await screen.findByText("The list")).toBeInTheDocument();
  });

  it("leaves without asking when nothing changed", async () => {
    const user = userEvent.setup();
    renderEditPage();

    await screen.findByLabelText("Payee");
    await user.click(screen.getByRole("link", { name: "Back to list" }));

    expect(await screen.findByText("The list")).toBeInTheDocument();
  });
});
