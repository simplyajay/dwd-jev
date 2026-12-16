import { type EntryType, toCents } from "@dwd-jev/shared";
import { PlusIcon, Trash2Icon } from "lucide-react";
import {
  type Control,
  type FieldPath,
  type UseFormReturn,
  useFieldArray,
  useFormState,
  useWatch,
} from "react-hook-form";
import { AmountInput } from "@/components/form/amount-input";
import { clearErrorsIfSet, dismissOn } from "@/components/form/dismiss-on";
import { Button } from "@/components/ui/button";
import type { AccountOption } from "@/features/chart-of-accounts/account-options";
import { AccountCombobox } from "@/features/chart-of-accounts/components/account-combobox";
import {
  type AccountOptionsState,
  useAccountOptions,
} from "@/features/chart-of-accounts/hooks/use-account-options";
import { formatPesos } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Explanations } from "./explanations";
import { type JevFormValues, MIN_ACCOUNT_ROWS, newAccountRow } from "./jev-form-values";
import {
  EDITABLE_ROW,
  ACCOUNT_GRID as GRID,
  ROW_DIVIDERS,
  SHOW_ON_ROW_HOVER,
  TABLE_HEADING,
} from "./row-styles";

const SIDES: readonly EntryType[] = ["debit", "credit"];
const SIDE_LABELS: Record<EntryType, string> = { debit: "Debit", credit: "Credit" };

type ArrayError = { message?: string; root?: { message?: string } } | undefined;
const arrayMessage = (error: ArrayError) => error?.root?.message ?? error?.message;

// Where the resolver puts errors about the whole list (balance, minimum rows).
const LIST_ERROR = "accountingEntries.root" as FieldPath<JevFormValues>;

interface AccountEntriesProps {
  form: UseFormReturn<JevFormValues>;
}

/** Account rows with their explanations, and the debit/credit totals. */
export function AccountEntries({ form }: AccountEntriesProps) {
  const { control } = form;
  const accounts = useAccountOptions();
  const { fields, append, remove } = useFieldArray({ control, name: "accountingEntries" });
  const { errors } = useFormState({ control, name: "accountingEntries" });
  const listError = arrayMessage(errors.accountingEntries as ArrayError);

  return (
    <div>
      <div className={cn(GRID, TABLE_HEADING)}>
        <span>Account code</span>
        <span>Account name</span>
        {/* pr-2.5 matches the fields' padding, so headings line up with amounts. */}
        <span className="pr-2.5 text-right">Debit</span>
        <span className="pr-2.5 text-right">Credit</span>
      </div>

      <div className={ROW_DIVIDERS}>
        {fields.map((field, index) => (
          <AccountEntryRow
            key={field.id}
            form={form}
            index={index}
            accounts={accounts}
            onRemove={fields.length > MIN_ACCOUNT_ROWS ? () => remove(index) : undefined}
          />
        ))}
      </div>

      <AccountTotals control={control} />
      {listError && (
        <p data-form-error className="mt-2 text-destructive text-sm">
          {listError}
        </p>
      )}

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-3"
        onClick={() => append(newAccountRow())}
      >
        <PlusIcon />
        Add account
      </Button>
    </div>
  );
}

/** On its own so only the totals redraw as amounts are typed. */
function AccountTotals({ control }: { control: Control<JevFormValues> }) {
  const entries = useWatch({ control, name: "accountingEntries" });

  const totals = { debit: 0, credit: 0 };
  for (const entry of entries ?? []) {
    if (entry.entryType) totals[entry.entryType] += toCents(entry.amount ?? 0);
  }
  const balanced = totals.debit === totals.credit;

  return (
    <div className={cn(GRID, "mt-2 items-center border-t px-1 pt-3 font-medium text-sm")}>
      <span className="col-span-2">Total</span>
      {SIDES.map((side) => (
        <span
          key={side}
          data-testid={`total-${side}`}
          className={cn("pr-2.5 text-right tabular-nums", !balanced && "text-destructive")}
        >
          {formatPesos(totals[side] / 100)}
        </span>
      ))}
    </div>
  );
}

interface AccountEntryRowProps {
  form: UseFormReturn<JevFormValues>;
  index: number;
  accounts: AccountOptionsState;
  /** Absent for the first rows, which can't be removed. */
  onRemove?: () => void;
}

function AccountEntryRow({ form, index, accounts, onRemove }: AccountEntryRowProps) {
  const { control, setValue } = form;
  const path = `accountingEntries.${index}` as const;
  const row = useWatch({ control, name: path });
  const { errors } = useFormState({ control, name: path });

  const side = row?.entryType ?? null;
  const rowErrors = errors.accountingEntries?.[index];
  const explanationsError = arrayMessage(rowErrors?.explanations as ArrayError);
  const rowNumber = index + 1;
  const dirty = { shouldDirty: true };

  const clearRowErrors = () =>
    clearErrorsIfSet(form, [`${path}.chartOfAccountsId`, `${path}.amount`]);
  const clearExplanationErrors = () => clearErrorsIfSet(form, [`${path}.explanations`, LIST_ERROR]);

  // Either box picks the whole account.
  const pickAccount = (account: AccountOption | null) => {
    setValue(`${path}.chartOfAccountsId`, account?.id ?? "", dirty);
    setValue(`${path}.accountCode`, account?.accountCode ?? "", dirty);
    setValue(`${path}.accountName`, account?.accountName ?? "", dirty);
  };

  // Typing in a column puts the row on that side; clearing it keeps the side.
  const commitAmount = (column: EntryType, amount: number | undefined) => {
    if (amount === undefined) {
      if (side === column) setValue(`${path}.amount`, undefined, dirty);
      return;
    }
    setValue(`${path}.entryType`, column, dirty);
    setValue(`${path}.amount`, amount, dirty);
  };

  const accountError = rowErrors?.chartOfAccountsId;
  const picker = {
    selectedId: row?.chartOfAccountsId ?? "",
    accounts,
    onPick: pickAccount,
    invalid: !!accountError,
  };

  return (
    // One row per entry: the account, its errors, its explanations and the Add link.
    <div className={EDITABLE_ROW}>
      {/* Any interaction with the account's fields clears its errors. */}
      <div {...dismissOn(clearRowErrors)}>
        <div className={GRID}>
          <AccountCombobox
            label={`Account code, row ${rowNumber}`}
            text={row?.accountCode ?? ""}
            {...picker}
          />
          <AccountCombobox
            label={`Account name, row ${rowNumber}`}
            text={row?.accountName ?? ""}
            {...picker}
          />
          {SIDES.map((column) => (
            <AmountInput
              variant="table"
              key={column}
              aria-label={`${SIDE_LABELS[column]}, row ${rowNumber}`}
              value={side === column ? row?.amount : undefined}
              invalid={!!rowErrors?.amount}
              onFocus={() => clearErrorsIfSet(form, LIST_ERROR)}
              onCommit={(amount) => commitAmount(column, amount)}
            />
          ))}
          {onRemove && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove row ${rowNumber}`}
              className={cn(
                SHOW_ON_ROW_HOVER,
                "place-self-center text-muted-foreground hover:text-destructive",
              )}
              onClick={onRemove}
            >
              <Trash2Icon />
            </Button>
          )}
        </div>

        {(accountError || rowErrors?.amount) && (
          // The account's message spans code and name; the amount's spans Debit and Credit.
          <div data-form-error className={cn(GRID, "pt-1 text-destructive text-sm")}>
            <p className="col-span-2">{accountError?.message}</p>
            <p className="col-span-2">{rowErrors?.amount?.message}</p>
          </div>
        )}
      </div>

      <Explanations
        form={form}
        index={index}
        row={row}
        side={side}
        error={explanationsError}
        canAdd={!!row?.chartOfAccountsId}
        onDismissErrors={clearExplanationErrors}
      />
    </div>
  );
}
