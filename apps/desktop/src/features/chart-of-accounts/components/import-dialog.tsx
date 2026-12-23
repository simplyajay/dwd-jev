import {
  type ConfirmPasswordInput,
  ConfirmPasswordInputSchema,
  type ImportChartOfAccountsResult,
} from "@dwd-jev/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { FileUpIcon } from "lucide-react";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { clearErrorsIfSet, dismissOn } from "@/components/form/dismiss-on";
import { FormAlert } from "@/components/form/form-alert";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { ApiError, errorMessage } from "@/lib/api";
import {
  type ImportAccount,
  type ImportFileResult,
  importRows,
  isRowError,
  readImportFile,
  withFileRow,
} from "../import/import-file";
import { AccountTable } from "./account-table";

interface ImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sends the accounts; resolves with what the server added and skipped. */
  onImport: (
    accounts: ReturnType<typeof importRows>,
    password: string,
  ) => Promise<ImportChartOfAccountsResult>;
}

const count = (value: number, noun: string) =>
  `${value.toLocaleString("en-US")} ${noun}${value === 1 ? "" : "s"}`;

/** Choose a file, check it, confirm with the password, then see what was added and skipped. */
export function ImportDialog({ open, onOpenChange, onImport }: ImportDialogProps) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        className="sm:max-w-2xl"
        // A stray click outside shouldn't drop the checked file or the result.
        onInteractOutside={(event) => event.preventDefault()}
      >
        {/* The content unmounts on close, so each opening starts over. */}
        <ImportFlow onImport={onImport} onBusyChange={setBusy} />
      </DialogContent>
    </Dialog>
  );
}

type Step =
  | { name: "choose"; fileName?: string; checked?: Exclude<ImportFileResult, { kind: "ready" }> }
  | { name: "confirm"; fileName: string; accounts: ImportAccount[] }
  | { name: "done"; result: ImportChartOfAccountsResult; total: number };

function ImportFlow({
  onImport,
  onBusyChange,
}: Pick<ImportDialogProps, "onImport"> & { onBusyChange: (busy: boolean) => void }) {
  const [step, setStep] = useState<Step>({ name: "choose" });
  const [reading, setReading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const chooseFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    const checked = await readImportFile(file);
    setReading(false);
    setStep(
      checked.kind === "ready"
        ? { name: "confirm", fileName: file.name, accounts: checked.accounts }
        : { name: "choose", fileName: file.name, checked },
    );
  };

  const filePicker = (label: string, variant: "default" | "outline") => (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".csv"
        className="hidden"
        onChange={(event) => {
          chooseFile(event.target.files?.[0]);
          // So choosing the same file again (after fixing it) is still a change.
          event.target.value = "";
        }}
      />
      <Button
        type="button"
        variant={variant}
        disabled={reading}
        onClick={() => inputRef.current?.click()}
      >
        <FileUpIcon />
        {reading ? "Reading…" : label}
      </Button>
    </>
  );

  if (step.name === "confirm") {
    return (
      <ConfirmStep
        fileName={step.fileName}
        accounts={step.accounts}
        onImport={onImport}
        onBusyChange={onBusyChange}
        onDone={(result) => setStep({ name: "done", result, total: step.accounts.length })}
        filePicker={filePicker("Choose another file", "outline")}
      />
    );
  }
  if (step.name === "done") return <ResultStep result={step.result} total={step.total} />;

  const { checked, fileName } = step;
  return (
    <div className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Import accounts</DialogTitle>
        <DialogDescription>
          Choose a .csv file whose first row has the headings <Code>account_code</Code> and{" "}
          <Code>account_name</Code> (<Code>code</Code> and <Code>name</Code> work too). Add{" "}
          <Code>gso</Code> if you use it, and <Code>contra</Code> with &quot;yes&quot; for contra
          accounts. From Excel, use File &gt; Save As &gt; CSV UTF-8. New codes are added; codes
          already in the chart are skipped, contra or not.
        </DialogDescription>
      </DialogHeader>

      {checked?.kind === "error" && <FormAlert message={`${fileName}: ${checked.message}`} />}
      {checked?.kind === "problems" && (
        <div className="grid gap-2">
          <FormAlert
            message={`${fileName}: ${count(checked.problems.length, "row")} can't be imported. Fix them in the file and choose it again.`}
          />
          <ScrollBox>
            <ul className="divide-y divide-table-divider text-sm">
              {checked.problems.map((problem) => (
                <li key={problem.fileRow} className="grid grid-cols-[5rem_1fr] gap-2 px-1 py-2">
                  <span className="text-muted-foreground tabular-nums">Row {problem.fileRow}</span>
                  <span>{problem.message}</span>
                </li>
              ))}
            </ul>
          </ScrollBox>
        </div>
      )}

      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </DialogClose>
        {filePicker(checked ? "Choose another file" : "Choose file", "default")}
      </DialogFooter>
    </div>
  );
}

interface ConfirmStepProps {
  fileName: string;
  accounts: ImportAccount[];
  onImport: ImportDialogProps["onImport"];
  onBusyChange: (busy: boolean) => void;
  onDone: (result: ImportChartOfAccountsResult) => void;
  filePicker: ReactNode;
}

function ConfirmStep({
  fileName,
  accounts,
  onImport,
  onBusyChange,
  onDone,
  filePicker,
}: ConfirmStepProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm<ConfirmPasswordInput>({
    resolver: zodResolver(ConfirmPasswordInputSchema),
    mode: "onSubmit",
    reValidateMode: "onSubmit",
    shouldFocusError: false,
    defaultValues: { password: "" },
  });
  const { errors, isSubmitting } = form.formState;
  // Memoized, so the table (up to 5,000 rows) skips this step's redraws.
  const { columns, rows } = useMemo(() => {
    // Few accounts have a GSO or are contra, so their columns show only when needed.
    const hasGso = accounts.some((account) => account.gso);
    const hasContra = accounts.some((account) => account.isContra);
    return {
      columns: [...(hasGso ? ["GSO"] : []), ...(hasContra ? ["Contra"] : [])],
      rows: accounts.map((account) => ({
        key: String(account.fileRow),
        accountCode: account.accountCode,
        accountName: account.accountName,
        extra: [
          ...(hasGso ? [account.gso] : []),
          ...(hasContra ? [account.isContra ? "Yes" : ""] : []),
        ],
      })),
    };
  }, [accounts]);

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setSubmitError(null);
    onBusyChange(true);
    try {
      onDone(await onImport(importRows(accounts), password));
    } catch (error) {
      if (error instanceof ApiError && error.field === "password") {
        form.setError("password", { message: error.message });
      } else if (error instanceof ApiError && error.status === 409 && !isRowError(error.message)) {
        setSubmitError("The chart changed during the import. Please try again.");
      } else if (error instanceof ApiError && error.status === 413) {
        setSubmitError("This file is too large to import at once. Split it into smaller files.");
      } else {
        setSubmitError(withFileRow(errorMessage(error), accounts));
      }
    } finally {
      onBusyChange(false);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Import accounts</DialogTitle>
        <DialogDescription>
          <span className="font-medium text-foreground">{fileName}</span> has{" "}
          {count(accounts.length, "account")}. Codes already in the chart will be skipped.
        </DialogDescription>
      </DialogHeader>

      <ScrollBox>
        <AccountTable label="Accounts in the file" extraColumns={columns} rows={rows} />
      </ScrollBox>

      <FieldGroup>
        <FormAlert message={submitError} />
        <TextField
          label="Your password"
          type="password"
          autoFocus
          error={errors.password}
          {...form.register("password")}
          {...dismissOn(() => {
            clearErrorsIfSet(form, "password");
            setSubmitError(null);
          })}
        />
      </FieldGroup>

      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={isSubmitting}>
            Cancel
          </Button>
        </DialogClose>
        {!isSubmitting && filePicker}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Importing…" : `Import ${count(accounts.length, "account")}`}
        </Button>
      </DialogFooter>
    </form>
  );
}

const SKIP_REASONS = { exists: "Already in the chart", inactive: "In the chart, inactive" };

function ResultStep({ result, total }: { result: ImportChartOfAccountsResult; total: number }) {
  const { added, skipped } = result;
  const inactive = skipped.filter((account) => account.reason === "inactive").length;
  const nothingAdded = result.importId === null || added.length === 0;
  const hasContra = added.some((account) => account.isContra);

  return (
    <div className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{nothingAdded ? "No accounts added" : "Accounts imported"}</DialogTitle>
        <DialogDescription>
          {nothingAdded
            ? `No accounts were added. ${total === 1 ? "The account is" : `All ${total.toLocaleString("en-US")} are`} already in the chart.`
            : `Added ${count(added.length, "account")}.${skipped.length ? ` Skipped ${count(skipped.length, "account")} already in the chart.` : ""}`}
        </DialogDescription>
      </DialogHeader>

      {inactive > 0 && (
        <FormAlert
          tone="info"
          message={`${count(inactive, "skipped account")} ${inactive === 1 ? "is" : "are"} in the chart but inactive. Reactivate ${inactive === 1 ? "it" : "them"} on this page to use ${inactive === 1 ? "it" : "them"} in JEVs.`}
        />
      )}

      <ScrollBox>
        <div className="grid gap-6">
          {added.length > 0 && (
            <ResultSection title={`Added (${added.length})`}>
              <AccountTable
                label="Added accounts"
                extraColumns={hasContra ? ["Contra"] : []}
                rows={added.map((account) => ({
                  key: account.id,
                  ...account,
                  extra: hasContra ? [account.isContra ? "Yes" : ""] : [],
                }))}
              />
            </ResultSection>
          )}
          {skipped.length > 0 && (
            <ResultSection title={`Skipped (${skipped.length})`}>
              <AccountTable
                label="Skipped accounts"
                extraColumns={["Reason"]}
                rows={skipped.map((account) => ({
                  key: account.accountCode,
                  accountCode: account.accountCode,
                  accountName: account.accountName,
                  extra: [SKIP_REASONS[account.reason]],
                }))}
              />
            </ResultSection>
          )}
        </div>
      </ScrollBox>

      <DialogFooter>
        <DialogClose asChild>
          <Button>Done</Button>
        </DialogClose>
      </DialogFooter>
    </div>
  );
}

function ResultSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <h3 className="font-medium text-sm">{title}</h3>
      {children}
    </section>
  );
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">{children}</code>;
}

function ScrollBox({ children }: { children: ReactNode }) {
  return (
    <div data-scroll-area className="max-h-[min(20rem,40vh)] overflow-y-auto pr-1">
      {children}
    </div>
  );
}
