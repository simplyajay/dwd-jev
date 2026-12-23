import {
  type ImportChartOfAccountsRow,
  ImportChartOfAccountsRowSchema,
  MAX_IMPORT_ACCOUNTS,
} from "@dwd-jev/shared";
import Papa from "papaparse";

/** An account from the file, with the row it's on as the spreadsheet numbers it. */
export interface ImportAccount {
  fileRow: number;
  accountCode: string;
  accountName: string;
  gso: string;
  isContra: boolean;
}

export interface RowProblem {
  fileRow: number;
  message: string;
}

export type ImportFileResult =
  | { kind: "error"; message: string }
  | { kind: "problems"; problems: RowProblem[] }
  | { kind: "ready"; accounts: ImportAccount[] };

const MAX_FILE_BYTES = 10 * 1024 * 1024;
// The server takes up to 1 MB; this leaves room for the password and the JSON around it.
const MAX_BODY_BYTES = 1_000_000 - 1_000;

const count = (value: number) => value.toLocaleString("en-US");

/** Reads a .csv file and checks every row the way the server would. */
export async function readImportFile(file: File): Promise<ImportFileResult> {
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension === "xlsx" || extension === "xls") {
    return {
      kind: "error",
      message: "Save the file as CSV in Excel (File > Save As > CSV UTF-8) and choose it again.",
    };
  }
  if (extension !== "csv") return { kind: "error", message: "Choose a .csv file." };
  if (file.size > MAX_FILE_BYTES) {
    return { kind: "error", message: "This file is too large to import." };
  }

  try {
    return checkImportRows(await readCsv(file));
  } catch {
    return { kind: "error", message: "This file couldn't be read. Check that it isn't damaged." };
  }
}

async function readCsv(file: File): Promise<string[][]> {
  const bytes = await file.arrayBuffer();
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Excel on Windows saves plain "CSV" in this encoding.
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return Papa.parse<string[]>(text, { skipEmptyLines: false }).data;
}

// Letter case is ignored, and an underscore counts as a space.
const heading = (cell: string | undefined) =>
  (cell ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, " ");

/** The first heading found, in order of preference: the full name wins over the short one. */
const column = (headings: string[], names: string[]) =>
  names.map((name) => headings.indexOf(name)).find((index) => index !== -1) ?? -1;

const CONTRA_YES = new Set(["yes", "y", "true", "1", "x"]);
const CONTRA_NO = new Set(["", "no", "n", "false", "0"]);

/** "yes" or blank, plus a few other spellings; null when it's neither. */
function readContra(cell: string): boolean | null {
  const value = cell.toLowerCase();
  if (CONTRA_YES.has(value)) return true;
  if (CONTRA_NO.has(value)) return false;
  return null;
}

/** Finds the headings in the first non-blank row, then checks each account under them. */
export function checkImportRows(rows: string[][]): ImportFileResult {
  const headingIndex = rows.findIndex((row) => row.some((cell) => cell.trim()));
  if (headingIndex === -1) return { kind: "error", message: "This file is empty." };

  const headings = rows[headingIndex]?.map(heading) ?? [];
  const codeColumn = column(headings, ["account code", "code"]);
  const nameColumn = column(headings, ["account name", "name"]);
  const gsoColumn = column(headings, ["gso"]);
  const contraColumn = column(headings, ["contra", "is contra"]);
  if (codeColumn === -1 || nameColumn === -1) {
    return {
      kind: "error",
      message:
        "The file's first row needs an account_code (or code) and an account_name (or name) heading.",
    };
  }

  const accounts: ImportAccount[] = [];
  const problems: RowProblem[] = [];
  const rowByCode = new Map<string, number>();
  const rowByGso = new Map<string, number>();
  rows.slice(headingIndex + 1).forEach((row, index) => {
    const fileRow = headingIndex + index + 2;
    const cell = (column: number) => (column === -1 ? "" : (row[column] ?? "").trim());
    const account = {
      accountCode: cell(codeColumn),
      accountName: cell(nameColumn),
      gso: cell(gsoColumn),
    };
    const contraCell = cell(contraColumn);
    if (!account.accountCode && !account.accountName && !account.gso && !contraCell) return;

    const parsed = ImportChartOfAccountsRowSchema.safeParse(account);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "This account isn't valid.";
      problems.push({ fileRow, message });
      return;
    }
    const isContra = readContra(contraCell);
    if (isContra === null) {
      problems.push({ fileRow, message: `Contra must be "yes" or blank, not "${contraCell}".` });
      return;
    }
    // As the server saves them: uppercase, so letter case doesn't hide a repeat.
    const { accountCode, accountName } = parsed.data;
    const gso = parsed.data.gso ?? "";
    const codeRow = rowByCode.get(accountCode);
    if (codeRow !== undefined) {
      const message = `Account code ${accountCode} is already in row ${codeRow}.`;
      problems.push({ fileRow, message });
      return;
    }
    rowByCode.set(accountCode, fileRow);
    const gsoRow = gso ? rowByGso.get(gso) : undefined;
    if (gsoRow !== undefined) {
      problems.push({ fileRow, message: `GSO ${gso} is already in row ${gsoRow}.` });
      return;
    }
    if (gso) rowByGso.set(gso, fileRow);
    accounts.push({ fileRow, accountCode, accountName, gso, isContra });
  });

  if (problems.length > 0) return { kind: "problems", problems };
  if (accounts.length === 0) {
    return { kind: "error", message: "There are no accounts under the headings." };
  }
  if (accounts.length > MAX_IMPORT_ACCOUNTS) {
    return {
      kind: "error",
      message: `An import can have up to ${count(MAX_IMPORT_ACCOUNTS)} accounts. This file has ${count(accounts.length)}. Split it into smaller files.`,
    };
  }
  if (new TextEncoder().encode(JSON.stringify(importRows(accounts))).length > MAX_BODY_BYTES) {
    return {
      kind: "error",
      message: "This file is too large to import at once. Split it into smaller files.",
    };
  }
  return { kind: "ready", accounts };
}

/** The rows as the server takes them; a blank GSO and a false contra are left out. */
export function importRows(accounts: ImportAccount[]): ImportChartOfAccountsRow[] {
  return accounts.map(({ accountCode, accountName, gso, isContra }) => ({
    accountCode,
    accountName,
    ...(gso && { gso }),
    ...(isContra && { isContra }),
  }));
}

const SERVER_ROW = /^Row (\d+):/;

/** Whether the server's message is about one row, e.g. a GSO another account has. */
export const isRowError = (message: string) => SERVER_ROW.test(message);

/** The server numbers rows from the first account sent; this puts the file's row number back. */
export function withFileRow(message: string, accounts: ImportAccount[]): string {
  return message.replace(SERVER_ROW, (text, row: string) => {
    const account = accounts[Number(row) - 1];
    return account ? `Row ${account.fileRow}:` : text;
  });
}
