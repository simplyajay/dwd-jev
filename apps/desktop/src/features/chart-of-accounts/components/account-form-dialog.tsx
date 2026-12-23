import {
  ACCOUNT_TYPE_LABELS,
  type AccountType,
  accountTypeFromCode,
  type ChartOfAccounts,
  CreateChartOfAccountsInputSchema,
  normalBalanceOf,
} from "@dwd-jev/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useState } from "react";
import { Controller, type FieldPath, type UseFormReturn, useForm, useWatch } from "react-hook-form";
import { clearErrorsIfSet, dismissOn } from "@/components/form/dismiss-on";
import { FormAlert } from "@/components/form/form-alert";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { ApiError, type ChartOfAccountsBody, errorMessage } from "@/lib/api";
import { SIDE_LABELS } from "../account-labels";

type AccountField = FieldPath<ChartOfAccountsBody>;
const FIELDS: AccountField[] = ["accountCode", "accountName", "gso", "isContra", "password"];

const resolver = zodResolver(CreateChartOfAccountsInputSchema, undefined, { raw: true });

interface AccountFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The account to edit; null to add one. */
  account: ChartOfAccounts | null;
  /** Resolve to close the dialog; throw to keep it open with the error. */
  onSave: (body: ChartOfAccountsBody) => Promise<void>;
}

/** Adds an account, or edits one; both ask for the administrator's password. */
export function AccountFormDialog({ open, onOpenChange, ...props }: AccountFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        // A stray click outside shouldn't lose what was typed; Cancel and Esc still close.
        onInteractOutside={(event) => event.preventDefault()}
      >
        {/* The content unmounts on close, so each opening starts from the account. */}
        <AccountForm onDone={() => onOpenChange(false)} {...props} />
      </DialogContent>
    </Dialog>
  );
}

function AccountForm({
  account,
  onSave,
  onDone,
}: Omit<AccountFormDialogProps, "open" | "onOpenChange"> & { onDone: () => void }) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm<ChartOfAccountsBody>({
    resolver,
    mode: "onSubmit",
    reValidateMode: "onSubmit",
    shouldFocusError: false,
    defaultValues: {
      accountCode: account?.accountCode ?? "",
      accountName: account?.accountName ?? "",
      // Saving without it would clear it.
      gso: account?.gso ?? "",
      // Leaving it out clears it too.
      isContra: account?.isContra ?? false,
      password: "",
    },
  });
  const { errors, dirtyFields, isSubmitting } = form.formState;
  const code = useWatch({ control: form.control, name: "accountCode" });
  const type = accountTypeFromCode(code.trim());
  // Every save makes a revision, so an edit needs a change besides the password.
  const unchanged =
    account !== null &&
    !dirtyFields.accountCode &&
    !dirtyFields.accountName &&
    !dirtyFields.gso &&
    !dirtyFields.isContra;

  const onSubmit = form.handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      await onSave(values);
      onDone();
    } catch (error) {
      const field = error instanceof ApiError && FIELDS.find((name) => name === error.field);
      if (field) form.setError(field, { message: errorMessage(error) });
      else setSubmitError(errorMessage(error));
    }
  });

  const field = (name: AccountField) => ({
    ...form.register(name),
    ...dismissOn(() => {
      clearErrorsIfSet(form, name);
      setSubmitError(null);
    }),
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{account ? "Edit account" : "Add account"}</DialogTitle>
        <DialogDescription>
          {account ? (
            <>
              Change the code, name, GSO code or contra setting of{" "}
              <span className="font-medium text-foreground tabular-nums">
                {account.accountCode}
              </span>
              .
            </>
          ) : (
            "Add an account to the chart so JEVs can use it."
          )}
        </DialogDescription>
      </DialogHeader>

      <FieldGroup>
        <FormAlert message={submitError} />
        <TextField
          label="Account code"
          autoFocus
          description={
            type
              ? `${ACCOUNT_TYPE_LABELS[type]} account`
              : "Codes starting with 1 are Asset, 2 Liability, 3 Equity, 4 Revenue and 5 Expense accounts."
          }
          error={errors.accountCode}
          {...field("accountCode")}
        />
        <TextField label="Account name" error={errors.accountName} {...field("accountName")} />
        <TextField
          label="GSO code"
          optional
          description="Another code people can type to find this account in a JEV."
          error={errors.gso}
          {...field("gso")}
        />
        <ContraField
          form={form}
          type={type}
          onChange={() => {
            clearErrorsIfSet(form, "isContra");
            setSubmitError(null);
          }}
        />
        <TextField
          label="Your password"
          type="password"
          error={errors.password}
          {...field("password")}
        />
      </FieldGroup>

      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={isSubmitting}>
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={isSubmitting || unchanged}>
          {isSubmitting ? "Saving…" : account ? "Save changes" : "Add account"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Names the side a contra account takes, once the code gives the type. */
function contraDescription(type: AccountType | null, isContra: boolean) {
  if (!type)
    return "Its normal balance is the opposite of its type's, e.g. Accumulated Depreciation.";
  const side = SIDE_LABELS[normalBalanceOf(type, true)];
  const others = `the opposite of other ${ACCOUNT_TYPE_LABELS[type]} accounts`;
  return isContra
    ? `Normal balance: ${side}, ${others}.`
    : `Tick it if the normal balance is ${side}, ${others}.`;
}

function ContraField({
  form,
  type,
  onChange,
}: {
  form: UseFormReturn<ChartOfAccountsBody>;
  type: AccountType | null;
  onChange: () => void;
}) {
  const id = useId();
  const error = form.formState.errors.isContra;

  return (
    <Controller
      control={form.control}
      name="isContra"
      render={({ field }) => (
        <Field orientation="horizontal" data-invalid={!!error}>
          <Checkbox
            id={id}
            ref={field.ref}
            checked={field.value ?? false}
            onCheckedChange={(checked) => {
              field.onChange(checked === true);
              onChange();
            }}
            onBlur={field.onBlur}
            aria-invalid={!!error}
          />
          <FieldContent>
            <FieldLabel htmlFor={id}>Contra account</FieldLabel>
            <FieldDescription>{contraDescription(type, field.value ?? false)}</FieldDescription>
            <FieldError errors={[error]} />
          </FieldContent>
        </Field>
      )}
    />
  );
}
