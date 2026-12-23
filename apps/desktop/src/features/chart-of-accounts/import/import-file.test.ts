import { checkImportRows, importRows, readImportFile, withFileRow } from "./import-file";

const HEADINGS = ["ACCOUNT CODE", "ACCOUNT NAME"];

describe("checkImportRows", () => {
  it("reads the accounts under the headings, in any letter case, skipping blank rows", () => {
    const result = checkImportRows([
      ["", ""],
      ["Account Code", " account  name ", "Notes"],
      ["10101010", "Cash-Collecting Officer", "x"],
      ["", "", ""],
      [" 1-01-02-020 ", " Cash in Bank ", ""],
    ]);

    expect(result).toEqual({
      kind: "ready",
      accounts: [
        {
          fileRow: 3,
          accountCode: "10101010",
          accountName: "Cash-Collecting Officer",
          gso: "",
          isContra: false,
        },
        {
          fileRow: 5,
          accountCode: "1-01-02-020",
          accountName: "Cash in Bank",
          gso: "",
          isContra: false,
        },
      ],
    });
  });

  it("takes account_code and account_name, or just code and name", () => {
    const accounts = (headings: string[]) => {
      const result = checkImportRows([headings, ["10101010", "Cash"]]);
      return result.kind === "ready" && result.accounts.map((a) => [a.accountCode, a.accountName]);
    };

    expect(accounts(["account_code", "account_name"])).toEqual([["10101010", "Cash"]]);
    expect(accounts(["Account_Code", "ACCOUNT_NAME"])).toEqual([["10101010", "Cash"]]);
    expect(accounts(["Code", "NAME"])).toEqual([["10101010", "Cash"]]);
  });

  it("prefers account_code to code when a file has both", () => {
    const result = checkImportRows([
      ["code", "account_code", "account_name"],
      ["99", "10101010", "Cash"],
    ]);

    expect(result).toMatchObject({ kind: "ready", accounts: [{ accountCode: "10101010" }] });
  });

  it("takes an optional GSO column, and leaves a blank one out of what is sent", () => {
    const result = checkImportRows([
      ["GSO", ...HEADINGS],
      ["GSO-12", "20101010", "Accounts Payable"],
      ["", "50101010", "Salaries and Wages"],
    ]);

    expect(result.kind === "ready" && importRows(result.accounts)).toEqual([
      { accountCode: "20101010", accountName: "Accounts Payable", gso: "GSO-12" },
      { accountCode: "50101010", accountName: "Salaries and Wages" },
    ]);
  });

  it("takes an optional contra column of yes or blank, and sends only the contra ones", () => {
    const result = checkImportRows([
      [...HEADINGS, "Contra"],
      ["10101010", "Cash", ""],
      ["10102010", "Accumulated Depreciation", "yes"],
      ["10103010", "Allowance for Impairment", " YES "],
    ]);

    expect(result.kind === "ready" && importRows(result.accounts)).toEqual([
      { accountCode: "10101010", accountName: "Cash" },
      { accountCode: "10102010", accountName: "Accumulated Depreciation", isContra: true },
      { accountCode: "10103010", accountName: "Allowance for Impairment", isContra: true },
    ]);
  });

  it("also takes is_contra, and y, true, 1, x, no, n, false and 0", () => {
    const contra = (value: string) => {
      const result = checkImportRows([
        [...HEADINGS, "is_contra"],
        ["10101010", "Cash", value],
      ]);
      return result.kind === "ready" ? result.accounts[0]?.isContra : result;
    };

    for (const value of ["y", "True", "1", "x"]) expect(contra(value)).toBe(true);
    for (const value of ["no", "N", "FALSE", "0"]) expect(contra(value)).toBe(false);
  });

  it("refuses any other contra value, naming the row", () => {
    const result = checkImportRows([
      [...HEADINGS, "contra"],
      ["10101010", "Cash", "maybe"],
      ["", "", "yes"],
    ]);

    expect(result).toEqual({
      kind: "problems",
      problems: [
        { fileRow: 2, message: 'Contra must be "yes" or blank, not "maybe".' },
        { fileRow: 3, message: "Please enter account code." },
      ],
    });
  });

  it("lists every bad row by its row in the file", () => {
    const result = checkImportRows([
      HEADINGS,
      ["10101010", "Cash"],
      ["", "Name without a code"],
      ["60101010", "Bad first digit"],
      ["20101010", ""],
      ["10101010", "Same code again"],
    ]);

    expect(result).toEqual({
      kind: "problems",
      problems: [
        { fileRow: 3, message: "Please enter account code." },
        {
          fileRow: 4,
          message:
            "Account code must start with 1 to 5 and contain only letters, digits and single hyphens.",
        },
        { fileRow: 5, message: "Please enter account name." },
        { fileRow: 6, message: "Account code 10101010 is already in row 2." },
      ],
    });
  });

  it("uppercases codes and GSOs, as the server saves them", () => {
    const result = checkImportRows([
      [...HEADINGS, "GSO"],
      ["40202090-99a", "Other Income", "gso-7b"],
    ]);

    expect(result).toMatchObject({
      kind: "ready",
      accounts: [{ accountCode: "40202090-99A", gso: "GSO-7B" }],
    });
  });

  it("finds a repeated code or GSO in any letter case, but allows blank GSOs", () => {
    const result = checkImportRows([
      [...HEADINGS, "GSO"],
      ["1-99A", "First", "gso-1"],
      ["1-99a", "Same code", ""],
      ["1-99B", "Same GSO", "GSO-1"],
      ["1-99C", "No GSO", ""],
      ["1-99D", "No GSO either", ""],
    ]);

    expect(result).toEqual({
      kind: "problems",
      problems: [
        { fileRow: 3, message: "Account code 1-99A is already in row 2." },
        { fileRow: 4, message: "GSO GSO-1 is already in row 2." },
      ],
    });
  });

  it("needs both headings and at least one account", () => {
    expect(checkImportRows([])).toEqual({ kind: "error", message: "This file is empty." });
    expect(checkImportRows([["ACCOUNT", "TITLE"]])).toEqual({
      kind: "error",
      message:
        "The file's first row needs an account_code (or code) and an account_name (or name) heading.",
    });
    expect(checkImportRows([HEADINGS, ["", ""]])).toEqual({
      kind: "error",
      message: "There are no accounts under the headings.",
    });
  });

  it("refuses more than 5,000 accounts", () => {
    const rows = Array.from({ length: 5001 }, (_, index) => [`1${index}`, `Account ${index}`]);

    expect(checkImportRows([HEADINGS, ...rows])).toEqual({
      kind: "error",
      message:
        "An import can have up to 5,000 accounts. This file has 5,001. Split it into smaller files.",
    });
  });
});

describe("readImportFile", () => {
  const file = (name: string, content: BlobPart) => new File([content], name);

  it("reads a UTF-8 CSV", async () => {
    const result = await readImportFile(
      file("chart.csv", '﻿ACCOUNT CODE,ACCOUNT NAME\n10101010,"Cash, Petty — Peso"\n'),
    );

    expect(result).toMatchObject({
      kind: "ready",
      accounts: [{ accountName: "Cash, Petty — Peso" }],
    });
  });

  it("falls back to Windows-1252 for a CSV that isn't UTF-8", async () => {
    // "Señor" as Excel on Windows saves it: ñ is the single byte 0xF1.
    const bytes = new Uint8Array([
      ...new TextEncoder().encode("ACCOUNT CODE,ACCOUNT NAME\n10101010,Se"),
      0xf1,
      ...new TextEncoder().encode("or\n"),
    ]);

    const result = await readImportFile(file("chart.csv", bytes));

    expect(result).toMatchObject({ kind: "ready", accounts: [{ accountName: "Señor" }] });
  });

  it("asks for a CSV instead of an Excel or other file", async () => {
    for (const name of ["chart.xlsx", "chart.xls"]) {
      expect(await readImportFile(file(name, ""))).toEqual({
        kind: "error",
        message: "Save the file as CSV in Excel (File > Save As > CSV UTF-8) and choose it again.",
      });
    }
    expect(await readImportFile(file("chart.pdf", ""))).toEqual({
      kind: "error",
      message: "Choose a .csv file.",
    });
  });
});

describe("withFileRow", () => {
  it("puts the file's row number in the server's message", () => {
    const accounts = [
      { fileRow: 2, accountCode: "1", accountName: "A", gso: "", isContra: false },
      { fileRow: 7, accountCode: "2", accountName: "B", gso: "", isContra: false },
    ];

    expect(withFileRow("Row 2: Please enter account name.", accounts)).toBe(
      "Row 7: Please enter account name.",
    );
    expect(withFileRow("Something else.", accounts)).toBe("Something else.");
  });
});
