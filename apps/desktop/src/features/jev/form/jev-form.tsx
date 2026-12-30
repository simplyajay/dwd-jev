import { CKDJ_MODE_LABELS, type CkdjMode, CkdjModeSchema, type JournalType } from "@dwd-jev/shared";
import { useId } from "react";
import { Controller, type UseFormReturn, useWatch } from "react-hook-form";
import { DatePicker } from "@/components/form/date-picker";
import { clearErrorsIfSet, dismissOn } from "@/components/form/dismiss-on";
import { FormAlert } from "@/components/form/form-alert";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSecondsUntil } from "@/hooks/use-countdown";
import { tooManyRequestsMessage } from "@/lib/api";
import { JevSection } from "../components/jev-section";
import { JOURNAL_LABELS } from "../labels";
import { AccountEntries } from "./account-entries";
import {
  beginningBalanceDate,
  type JevFormValues,
  journalFieldsOf,
  REFERENCE_FIELDS,
  switchJournal,
} from "./jev-form-values";
import { SupportingDocuments } from "./supporting-documents";

const JOURNAL_ORDER: JournalType[] = ["ckdj", "cdj", "crj", "msij", "gj"];

type DateFieldName = "jevDate" | "dvDate" | "adaDate" | "checkDate";

interface JevFormProps {
  form: UseFormReturn<JevFormValues>;
  onSubmit: (values: JevFormValues) => Promise<void>;
  submitLabel: string;
  /** E.g. while nothing has changed. */
  submitDisabled?: boolean;
  submitError: string | null;
  onDismissSubmitError: () => void;
  /** After a 429: when saving is allowed again, as a `Date.now()` time. */
  retryUntil?: number | null;
}

/** The JEV fields for the picked journal; only the journal is editable until one is picked. */
export function JevForm({
  form,
  onSubmit,
  submitLabel,
  submitDisabled = false,
  submitError,
  onDismissSubmitError,
  retryUntil = null,
}: JevFormProps) {
  const { control, register, formState } = form;
  const { errors, isSubmitting } = formState;
  const journalType = useWatch({ control, name: "journalType" }) || undefined;
  const ckdjMode = useWatch({ control, name: "ckdjMode" });
  const journalFields = journalType ? journalFieldsOf(journalType, ckdjMode) : [];
  const hasPayee = journalFields.includes("payeeName");

  const field = (name: "jevNumber" | "payeeName" | "dvNumber" | "adaNumber" | "checkNumber") => ({
    ...register(name),
    ...dismissOn(() => clearErrorsIfSet(form, name)),
  });

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit, scrollToFirstError)}
      onFocus={onDismissSubmitError}
      className="min-w-0"
    >
      {/* Everything is locked while saving. */}
      <fieldset disabled={isSubmitting} className="min-w-0 space-y-6">
        <JevSection title="Voucher">
          <div className="grid grid-cols-3 gap-4">
            <JournalSelect form={form} />
            <TextField
              label="JEV No."
              disabled={!journalType}
              error={errors.jevNumber}
              {...field("jevNumber")}
            />
            <JevDateField form={form} disabled={!journalType} />
          </div>

          {journalType === "ckdj" && <CkdjModeField form={form} />}

          {REFERENCE_FIELDS.some((pair) => journalFields.includes(pair.number)) && (
            <div className="grid grid-cols-4 gap-4">
              {REFERENCE_FIELDS.filter((pair) => journalFields.includes(pair.number)).map(
                (pair) => (
                  <ReferencePair key={pair.label} pair={pair} form={form} field={field} />
                ),
              )}
            </div>
          )}

          <fieldset disabled={!journalType} className="grid min-w-0 grid-cols-3 gap-4">
            <DescriptionField form={form} className={hasPayee ? "col-span-2" : "col-span-3"} />
            {hasPayee && (
              <div className="flex min-w-0 flex-col gap-4">
                <TextField
                  label="Payee"
                  optional={journalType === "gj"}
                  error={errors.payeeName}
                  {...field("payeeName")}
                />
                {journalType === "gj" && <BeginningBalanceField form={form} />}
              </div>
            )}
          </fieldset>
        </JevSection>

        <JevSection title="Accounts and explanation">
          <fieldset disabled={!journalType} className="min-w-0">
            <AccountEntries form={form} />
          </fieldset>
        </JevSection>

        <JevSection title="Supporting documents">
          <fieldset disabled={!journalType} className="min-w-0">
            <SupportingDocuments form={form} journalType={journalType} />
          </fieldset>
        </JevSection>

        <SubmitRow
          label={isSubmitting ? "Saving…" : submitLabel}
          disabled={!journalType || isSubmitting || submitDisabled}
          error={submitError}
          retryUntil={retryUntil}
        />
      </fieldset>
    </form>
  );
}

interface SubmitRowProps {
  label: string;
  disabled: boolean;
  error: string | null;
  retryUntil: number | null;
}

/** Owns the 429 countdown, so its ticks redraw only this row. */
function SubmitRow({ label, disabled, error, retryUntil }: SubmitRowProps) {
  const waitSeconds = useSecondsUntil(retryUntil);
  return (
    <div className="flex items-center justify-end gap-4">
      <FormAlert message={waitSeconds > 0 ? tooManyRequestsMessage(waitSeconds) : error} />
      <Button type="submit" disabled={disabled || waitSeconds > 0}>
        {label}
      </Button>
    </div>
  );
}

function JournalSelect({ form }: { form: UseFormReturn<JevFormValues> }) {
  const id = useId();
  const error = form.formState.errors.journalType;

  return (
    <Controller
      control={form.control}
      name="journalType"
      render={({ field }) => (
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor={id}>Journal</FieldLabel>
          <Select
            value={field.value}
            onValueChange={(value) => {
              // Also clears all errors.
              form.reset(switchJournal(form.getValues(), value as JournalType), {
                keepDefaultValues: true,
              });
            }}
          >
            <SelectTrigger id={id} variant="field" aria-invalid={!!error}>
              <SelectValue placeholder="Select journal" />
            </SelectTrigger>
            <SelectContent>
              {JOURNAL_ORDER.map((journal) => (
                <SelectItem key={journal} value={journal}>
                  {JOURNAL_LABELS[journal]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError errors={[error]} />
        </Field>
      )}
    />
  );
}

const notInJanuary = (date: Date) => date.getMonth() !== 0;

/** While "Beginning balance" is ticked, only days in January can be picked, of any year. */
function JevDateField({
  form,
  disabled,
}: {
  form: UseFormReturn<JevFormValues>;
  disabled: boolean;
}) {
  const beginningBalance = useWatch({ control: form.control, name: "isBeginningBalance" });

  return (
    <DateField
      form={form}
      name="jevDate"
      label="JEV date"
      disabled={disabled}
      {...(beginningBalance && {
        description: "A beginning balance is dated in January.",
        isDayDisabled: notInJanuary,
      })}
    />
  );
}

interface DateFieldProps {
  form: UseFormReturn<JevFormValues>;
  name: DateFieldName;
  label: string;
  disabled?: boolean;
  description?: string;
  isDayDisabled?: (date: Date) => boolean;
}

function DateField({ form, name, label, disabled, description, isDayDisabled }: DateFieldProps) {
  const id = useId();
  const error = form.formState.errors[name];

  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <DatePicker
            id={id}
            value={field.value}
            onChange={field.onChange}
            invalid={!!error}
            disabled={disabled}
            isDayDisabled={isDayDisabled}
            onClick={() => clearErrorsIfSet(form, name)}
          />
          {description && <FieldDescription>{description}</FieldDescription>}
          <FieldError errors={[error]} />
        </Field>
      )}
    />
  );
}

function ReferencePair({
  pair,
  form,
  field,
}: {
  pair: (typeof REFERENCE_FIELDS)[number];
  form: UseFormReturn<JevFormValues>;
  field: (name: (typeof REFERENCE_FIELDS)[number]["number"]) => object;
}) {
  return (
    <>
      <TextField
        label={`${pair.label} No.`}
        error={form.formState.errors[pair.number]}
        {...field(pair.number)}
      />
      <DateField form={form} name={pair.date} label={`${pair.label} date`} />
    </>
  );
}

// Only the picked mode's number and date are shown and sent.
const CKDJ_MODE_FIELDS = ["checkNumber", "checkDate", "adaNumber", "adaDate"] as const;

/** Check or cash: picks whether a CkDJ shows check or ADA fields. */
function CkdjModeField({ form }: { form: UseFormReturn<JevFormValues> }) {
  const id = useId();

  return (
    <Controller
      control={form.control}
      name="ckdjMode"
      render={({ field }) => (
        <FieldSet className="gap-0">
          <FieldLegend id={`${id}-legend`} variant="label">
            Mode of payment
          </FieldLegend>
          <RadioGroup
            ref={field.ref}
            value={field.value}
            onValueChange={(value) => {
              field.onChange(value as CkdjMode);
              // The other mode's fields are hidden now, and so are their errors.
              clearErrorsIfSet(form, [...CKDJ_MODE_FIELDS]);
            }}
            aria-labelledby={`${id}-legend`}
            className="flex h-9 items-center gap-6"
          >
            {CkdjModeSchema.options.map((mode) => (
              <Field key={mode} orientation="horizontal" className="w-auto">
                <RadioGroupItem id={`${id}-${mode}`} value={mode} />
                <FieldLabel htmlFor={`${id}-${mode}`} className="font-normal">
                  {CKDJ_MODE_LABELS[mode]}
                </FieldLabel>
              </Field>
            ))}
          </RadioGroup>
        </FieldSet>
      )}
    />
  );
}

function BeginningBalanceField({ form }: { form: UseFormReturn<JevFormValues> }) {
  const id = useId();
  const error = form.formState.errors.isBeginningBalance;

  return (
    <Controller
      control={form.control}
      name="isBeginningBalance"
      render={({ field }) => (
        <Field orientation="horizontal" data-invalid={!!error}>
          <Checkbox
            id={id}
            ref={field.ref}
            checked={field.value}
            onCheckedChange={(checked) => {
              field.onChange(checked === true);
              if (checked !== true) return;
              // The backend only takes a beginning balance dated in January.
              const current = form.getValues("jevDate");
              const jevDate = beginningBalanceDate(current);
              if (jevDate !== current) form.setValue("jevDate", jevDate, { shouldDirty: true });
              clearErrorsIfSet(form, "jevDate");
            }}
            onBlur={field.onBlur}
            onClick={() => clearErrorsIfSet(form, "isBeginningBalance")}
            aria-invalid={!!error}
          />
          <FieldContent>
            <FieldLabel htmlFor={id}>Beginning balance</FieldLabel>
            <FieldDescription>
              Opens the accounts' balances for its year. One per year.
            </FieldDescription>
            <FieldError errors={[error]} />
          </FieldContent>
        </Field>
      )}
    />
  );
}

function DescriptionField({
  form,
  className,
}: {
  form: UseFormReturn<JevFormValues>;
  className: string;
}) {
  const id = useId();
  const error = form.formState.errors.description;

  return (
    <Field data-invalid={!!error} className={className}>
      <FieldLabel htmlFor={id}>Description</FieldLabel>
      <Textarea
        id={id}
        rows={3}
        aria-invalid={!!error}
        className="disabled:cursor-default"
        {...form.register("description")}
        {...dismissOn(() => clearErrorsIfSet(form, "description"))}
      />
      <FieldError errors={[error]} />
    </Field>
  );
}

/** Brings the first invalid field or message into view after a failed submit. */
export function scrollToFirstError() {
  requestAnimationFrame(() => {
    document
      .querySelector("[aria-invalid='true'], [data-form-error]")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}
