import { act, fireEvent, render, screen } from "@testing-library/react";
import { AccountTable } from "./account-table";

// jsdom does no layout; the marked scroll area gets a viewport to fill.
function clientHeight(this: Element) {
  return this.hasAttribute("data-scroll-area") ? 600 : 0;
}
const areaHeight = vi.spyOn(Element.prototype, "clientHeight", "get");
areaHeight.mockImplementation(clientHeight);
afterAll(() => areaHeight.mockRestore());

const rows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    key: `row-${index}`,
    accountCode: `1-${String(index).padStart(4, "0")}`,
    accountName: `claude-test-${index}`,
    extra: [],
  }));

function renderTable(count: number, { inScrollArea = true } = {}) {
  const table = <AccountTable label="Accounts" extraColumns={[]} rows={rows(count)} />;
  render(inScrollArea ? <div data-scroll-area>{table}</div> : table);
}

const bodyRows = () => screen.getAllByRole("row").slice(1);

describe("AccountTable", () => {
  it("creates every row of a short table", () => {
    renderTable(199);

    expect(bodyRows()).toHaveLength(199);
    expect(screen.getByRole("table")).not.toHaveAttribute("aria-rowcount");
  });

  it("creates only the rows in view of a long table", () => {
    renderTable(5000);

    const created = bodyRows().filter((row) => !row.hasAttribute("aria-hidden"));
    expect(created.length).toBeGreaterThan(5);
    expect(created.length).toBeLessThan(60);
    expect(screen.getByRole("table")).toHaveAttribute("aria-rowcount", "5001");
    expect(created[0]).toHaveAttribute("aria-rowindex", "2");
    expect(created[0]).toHaveTextContent("claude-test-0");
  });

  it("shows the rows scrolled to", () => {
    renderTable(5000);
    const area = screen.getByRole("table").parentElement as HTMLElement;

    act(() => {
      area.scrollTop = 37 * 3000;
      fireEvent.scroll(area);
    });

    expect(screen.queryByText("claude-test-0")).not.toBeInTheDocument();
    expect(screen.getByText("claude-test-3000")).toBeInTheDocument();
  });

  it("creates every row when nothing marks what scrolls it", () => {
    renderTable(300, { inScrollArea: false });

    expect(bodyRows()).toHaveLength(300);
  });
});
