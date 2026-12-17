import { account } from "@/test/chart-fixtures";
import { accountOptions, matchAccounts } from "./account-options";

const OPTIONS = accountOptions([
  account("01", "10101010", "Cash-Collecting Officer"),
  account("02", "1-01-02-020", "Cash in Bank-Local Currency, Current Account"),
  account("03", "20101010", "Accounts Payable", { gso: "GSO-12" }),
  account("04", "50101010", "Salaries and Wages"),
]);

const codes = (text: string) => matchAccounts(OPTIONS, text).map((option) => option.accountCode);

describe("matchAccounts", () => {
  it("lists every account when nothing is typed", () => {
    expect(codes("  ")).toHaveLength(4);
  });

  it("puts codes starting with the text before those containing it", () => {
    expect(codes("101")).toEqual(["1-01-02-020", "10101010", "20101010", "50101010"]);
    expect(codes("1010")[0]).toBe("1-01-02-020");
  });

  it("ignores hyphens in codes, whichever side has them", () => {
    expect(codes("10102")).toEqual(["1-01-02-020"]);
    expect(codes("1-01-01-010")).toEqual(["10101010"]);
  });

  it("finds codes with letters, in either case", () => {
    const options = accountOptions([
      account("01", "40202090-99B", "Second"),
      account("02", "40202090-99A", "First"),
    ]);
    const found = (text: string) => matchAccounts(options, text).map((o) => o.accountCode);

    expect(found("99a")).toEqual(["40202090-99A"]);
    expect(found("40202090-99A")).toEqual(["40202090-99A"]);
    expect(found("4020209099b")).toEqual(["40202090-99B"]);
  });

  it("finds names by any of their words, in any order and case", () => {
    expect(codes("bank CASH")).toEqual(["1-01-02-020"]);
  });

  it("finds an account by its GSO", () => {
    expect(codes("gso-12")).toEqual(["20101010"]);
  });
});

describe("accountOptions", () => {
  it("puts the accounts in code order", () => {
    const options = accountOptions([
      account("04", "50101010", "Salaries"),
      account("01", "10101010", "Cash"),
    ]);

    expect(options.map((option) => option.accountCode)).toEqual(["10101010", "50101010"]);
  });

  it("puts a code before the same code with a letter suffix, then goes by letter", () => {
    const options = accountOptions([
      account("01", "40202090-99B", "B"),
      account("02", "40202090-99A", "A"),
      account("03", "40202090-99", "None"),
      account("04", "40202090", "Parent"),
    ]);

    expect(options.map((option) => option.accountCode)).toEqual([
      "40202090",
      "40202090-99",
      "40202090-99A",
      "40202090-99B",
    ]);
  });
});
