import type { Jev } from "@dwd-jev/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { PageToolbar } from "@/components/layout/page-toolbar";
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
import { auditLogQueries } from "@/features/audit-log/api/audit-log-queries";
import { chartOfAccountsQueries } from "@/features/chart-of-accounts/api/chart-of-accounts-queries";
import { ledgerQueries } from "@/features/general-ledger/api/ledger-queries";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api, errorMessage, type JevBody } from "@/lib/api";
import { jevQueries } from "../api/jev-queries";
import { JevForm, scrollToFirstError } from "../form/jev-form";
import {
  emptyJevForm,
  type JevFormValues,
  jevFormResolver,
  rejectedField,
  toJevBody,
} from "../form/jev-form-values";
import { useRememberedJevListSearch } from "../jev-list-search";
import { BackToListButton } from "./jev-page-header";

export function JevCreatePage() {
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [created, setCreated] = useState<Jev | null>(null);
  const [createdOpen, setCreatedOpen] = useState(false);

  const form = useForm<JevFormValues>({
    resolver: jevFormResolver,
    mode: "onSubmit",
    reValidateMode: "onSubmit",
    shouldFocusError: false, // see dismissOn
    defaultValues: emptyJevForm(),
  });
  const guard = useUnsavedChangesGuard(
    form.formState.isDirty,
    "This JEV hasn't been created, so what you've entered will be lost.",
  );
  const create = useMutation({
    mutationFn: (input: JevBody) => api.jevs.create(input),
    // Reset, not invalidated: the lists show the spinner, never rows from before the save.
    onSuccess: () =>
      Promise.all([
        queryClient.resetQueries({ queryKey: jevQueries.lists }),
        queryClient.resetQueries({ queryKey: auditLogQueries.lists }),
        queryClient.invalidateQueries({ queryKey: jevQueries.years().queryKey }),
        queryClient.resetQueries({ queryKey: ledgerQueries.all }),
      ]),
  });

  const onSubmit = async (values: JevFormValues) => {
    setSubmitError(null);
    try {
      const jev = await create.mutateAsync(toJevBody(values));
      form.reset(emptyJevForm());
      setCreated(jev);
      setCreatedOpen(true);
    } catch (error) {
      const field = rejectedField(error);
      if (field) {
        form.setError(field, { message: errorMessage(error) });
        scrollToFirstError();
        // If it's an account, the picker's list is out of date.
        queryClient.invalidateQueries({ queryKey: chartOfAccountsQueries.all });
        return;
      }
      setSubmitError(errorMessage(error));
    }
  };

  return (
    <div className="space-y-3">
      <PageToolbar>
        <BackToListButton disabled={form.formState.isSubmitting} />
      </PageToolbar>

      <JevForm
        form={form}
        onSubmit={onSubmit}
        submitLabel="Create JEV"
        submitError={submitError}
        onDismissSubmitError={() => setSubmitError(null)}
      />

      <CreatedDialog jev={created} open={createdOpen} onOpenChange={setCreatedOpen} />
      {guard.dialog}
    </div>
  );
}

interface CreatedDialogProps {
  jev: Jev | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** After a save: view the JEV, go back to the list, or create another. */
function CreatedDialog({ jev, open, onOpenChange }: CreatedDialogProps) {
  const listSearch = useRememberedJevListSearch();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>JEV created</DialogTitle>
          <DialogDescription>
            JEV <span className="font-medium text-foreground tabular-nums">{jev?.jevNumber}</span>{" "}
            was saved.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" asChild>
            <Link to="/jevs" search={listSearch}>
              Back to list
            </Link>
          </Button>
          {jev && (
            <Button variant="outline" asChild>
              <Link to="/jevs/$jevId" params={{ jevId: jev.id }}>
                View JEV
              </Link>
            </Button>
          )}
          <DialogClose asChild>
            <Button>Create another</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
