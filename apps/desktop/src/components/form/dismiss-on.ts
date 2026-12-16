import type { FieldPath, FieldValues, UseFormReturn } from "react-hook-form";

/** Dismisses a field's errors on focus, click or typing. For onSubmit-only validation. */
export function dismissOn(dismiss: () => void) {
  return { onFocus: dismiss, onPointerDown: dismiss, onInput: dismiss };
}

/** Clears only the errors that are set: `clearErrors` redraws the form even when there's none. */
export function clearErrorsIfSet<T extends FieldValues>(
  form: Pick<UseFormReturn<T>, "getFieldState" | "clearErrors">,
  names: FieldPath<T> | FieldPath<T>[],
) {
  const set = (Array.isArray(names) ? names : [names]).filter(
    (name) => form.getFieldState(name).error,
  );
  if (set.length > 0) form.clearErrors(set);
}
