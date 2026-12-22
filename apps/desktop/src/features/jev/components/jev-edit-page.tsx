import type { Jev } from "@dwd-jev/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { PageToolbar } from "@/components/layout/page-toolbar";
import { PasswordConfirmDialog } from "@/components/password-confirm-dialog";
import { auditLogQueries } from "@/features/audit-log/api/audit-log-queries";
import { chartOfAccountsQueries } from "@/features/chart-of-accounts/api/chart-of-accounts-queries";
import { ledgerQueries } from "@/features/general-ledger/api/ledger-queries";
import { SettingsLoadError } from "@/features/settings/components/settings-section";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { ApiError, api, errorMessage, type UpdateJevBody } from "@/lib/api";
import { jevQueries } from "../api/jev-queries";
import { JevForm, scrollToFirstError } from "../form/jev-form";
import {
  type JevFormValues,
  jevFormResolver,
  rejectedField,
  toJevBody,
  toJevFormValues,
} from "../form/jev-form-values";
import { JOURNAL_LABELS } from "../labels";
import { BackToListButton, JevDetailsSkeleton } from "./jev-page-header";

const route = getRouteApi("/_app/jevs/$jevId/edit");

export function JevEditPage() {
  const { jevId } = route.useParams();
  const { data: jev, isPending, isError, error, refetch } = useQuery(jevQueries.detail(jevId));

  return (
    <div className="space-y-3">
      {isError ? (
        <>
          <PageToolbar>
            <BackToListButton />
          </PageToolbar>
          <SettingsLoadError error={error} onRetry={() => refetch()} />
        </>
      ) : isPending ? (
        <>
          <PageToolbar>
            <BackToListButton />
          </PageToolbar>
          <JevDetailsSkeleton />
        </>
      ) : (
        // Starts from the JEV as first loaded; later refetches don't reset the form.
        <JevEditForm jev={jev} />
      )}
    </div>
  );
}

function JevEditForm({ jev }: { jev: Jev }) {
  const { from } = route.useSearch();
  const navigate = route.useNavigate();
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Validated values waiting for the password.
  const [pending, setPending] = useState<JevFormValues | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // After a 429, Save waits out the limit; the form counts it down.
  const [retryUntil, setRetryUntil] = useState<number | null>(null);

  const form = useForm<JevFormValues>({
    resolver: jevFormResolver,
    mode: "onSubmit",
    reValidateMode: "onSubmit",
    shouldFocusError: false, // see dismissOn
    defaultValues: toJevFormValues(jev),
  });
  const { isDirty } = form.formState;
  const guard = useUnsavedChangesGuard(isDirty, "Your changes to this JEV haven't been saved.");

  const update = useMutation({
    mutationFn: (input: UpdateJevBody) => api.jevs.update(jev.id, input),
    onSuccess: (saved) => {
      // The response is the new detail; the lists show the spinner, never rows from before.
      queryClient.setQueryData(jevQueries.detail(jev.id).queryKey, saved);
      return Promise.all([
        queryClient.resetQueries({ queryKey: jevQueries.lists }),
        queryClient.resetQueries({ queryKey: auditLogQueries.lists }),
        queryClient.invalidateQueries({ queryKey: jevQueries.years().queryKey }),
        queryClient.resetQueries({ queryKey: ledgerQueries.all }),
      ]);
    },
  });

  const onSubmit = async (values: JevFormValues) => {
    setSubmitError(null);
    setPending(values);
    setConfirmOpen(true);
  };

  // A password error keeps the dialog open; anything else closes it and shows on the form.
  const save = async (password: string) => {
    if (!pending) return;
    try {
      await update.mutateAsync({ ...toJevBody(pending), password });
    } catch (error) {
      if (error instanceof ApiError && error.field === "password") throw error;
      const field = rejectedField(error);
      if (field) {
        form.setError(field, { message: errorMessage(error) });
        scrollToFirstError();
        // If it's an account, the picker's list is out of date.
        queryClient.invalidateQueries({ queryKey: chartOfAccountsQueries.all });
      } else if (error instanceof ApiError && error.retryAfterSeconds) {
        setRetryUntil(Date.now() + error.retryAfterSeconds * 1000);
      } else setSubmitError(errorMessage(error));
      return;
    }
    await guard.bypass(() =>
      navigate({ to: "/jevs/$jevId", params: { jevId: jev.id }, search: { from } }),
    );
  };

  return (
    <>
      {/* Saved number and journal, so they don't change while edited. */}
      <PageToolbar>
        <BackToListButton disabled={update.isPending} />
        <p className="truncate text-muted-foreground text-sm">
          Editing JEV{" "}
          <span className="font-medium text-foreground tabular-nums">{jev.jevNumber}</span> ·{" "}
          {JOURNAL_LABELS[jev.journalType]}
        </p>
      </PageToolbar>

      <JevForm
        form={form}
        onSubmit={onSubmit}
        submitLabel="Save changes"
        // Every save makes a revision, so an unchanged form can't be saved.
        submitDisabled={!isDirty}
        submitError={submitError}
        retryUntil={retryUntil}
        onDismissSubmitError={() => setSubmitError(null)}
      />

      <PasswordConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Save changes to JEV ${jev.jevNumber}`}
        description="Enter your password to save your changes to this journal entry voucher."
        confirmLabel="Save changes"
        onConfirm={save}
      />

      {guard.dialog}
    </>
  );
}
