import { JOURNAL_TYPE_CODES, type JournalType } from "@dwd-jev/shared";

export const MONTH_NAMES = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat("en-US", { month: "long" }).format(new Date(2000, index, 1)),
);

/** E.g. "CkDJ 05". */
export const ledgerReference = (journalType: JournalType, month: number) =>
  `${JOURNAL_TYPE_CODES[journalType]} ${String(month).padStart(2, "0")}`;
