import { CheckIcon } from "lucide-react";
import {
  type KeyboardEvent,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { type AccountOption, matchAccounts } from "../account-options";
import type { AccountOptionsState } from "../hooks/use-account-options";

interface AccountComboboxProps {
  /** The picked account's text for this box: its code or its name. */
  text: string;
  selectedId: string;
  accounts: AccountOptionsState;
  /** Null when the box was cleared. */
  onPick: (account: AccountOption | null) => void;
  label: string;
  invalid?: boolean;
  /** "table" inside a table row; "default" as a standalone field. */
  variant?: "table" | "default";
  placeholder?: string;
  /** Leaving after typing restores the picked account instead of clearing it. */
  keepOnLeave?: boolean;
}

/**
 * A field that picks an account: typing a code, name or GSO lists the matches.
 * Leaving it after typing without picking clears the account, unless `keepOnLeave`.
 */
export function AccountCombobox({
  text,
  selectedId,
  accounts,
  onPick,
  label,
  invalid,
  variant = "table",
  placeholder,
  keepOnLeave = false,
}: AccountComboboxProps) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  /** What's being typed; null shows the picked account. */
  const [draft, setDraft] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const matches = useMemo(
    () => (open ? matchAccounts(accounts.options, draft ?? "") : []),
    [open, accounts.options, draft],
  );
  // Typing highlights the best match.
  const activeId = highlightedId ?? matches[0]?.id;
  const activeIndex = matches.findIndex((option) => option.id === activeId);
  const active = matches[activeIndex];

  const close = () => {
    setOpen(false);
    setDraft(null);
  };
  // Stable while hovering, so only the options whose highlight changes redraw.
  const pick = useCallback(
    (account: AccountOption) => {
      if (account.id !== selectedId) onPick(account);
      setOpen(false);
      setDraft(null);
    },
    [selectedId, onPick],
  );

  const leave = () => {
    if (draft !== null && selectedId && !keepOnLeave) onPick(null);
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const start = activeIndex === -1 && step === -1 ? 0 : activeIndex;
      const next = matches[(start + step + matches.length) % matches.length];
      if (next) setHighlightedId(next.id);
    } else if (event.key === "Enter") {
      // Picks instead of submitting the form.
      event.preventDefault();
      if (active) pick(active);
    }
  };

  return (
    // Leaving the box decides what happens to the typed text.
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <Input
          ref={inputRef}
          variant={variant}
          placeholder={placeholder}
          role="combobox"
          aria-label={label}
          aria-invalid={invalid}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={active ? optionId(listId, active.id) : undefined}
          value={draft ?? text}
          onClick={(event) => {
            // So typing replaces the picked account.
            if (draft === null) event.currentTarget.select();
          }}
          onChange={(event) => {
            setDraft(event.target.value);
            setHighlightedId(null);
            setOpen(event.target.value.trim() !== "");
          }}
          onBlur={leave}
          onKeyDown={onKeyDown}
        />
      </PopoverAnchor>
      {/* Unmounted on close, so it disappears at once instead of fading out. */}
      {open && (
        <PopoverContent
          role="presentation"
          align="start"
          className="w-lg max-w-(--radix-popover-content-available-width) gap-0 p-1"
          // Focus stays in the box, also while clicking or scrolling the list.
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onEscapeKeyDown={close}
          onMouseDown={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (event.target === inputRef.current) event.preventDefault();
          }}
        >
          {matches.length > 0 ? (
            <AccountList
              id={listId}
              label={label}
              options={matches}
              activeId={active?.id}
              selectedId={selectedId}
              onHighlight={setHighlightedId}
              onPick={pick}
            />
          ) : (
            <ListMessage>
              {accounts.isLoading ? (
                "Loading accounts…"
              ) : accounts.error ? (
                <>
                  <p>{errorMessage(accounts.error)}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={accounts.retry}
                  >
                    Try again
                  </Button>
                </>
              ) : accounts.options.length === 0 ? (
                "The chart of accounts is empty. An administrator can add accounts."
              ) : (
                "No accounts match."
              )}
            </ListMessage>
          )}
        </PopoverContent>
      )}
    </Popover>
  );
}

const optionId = (listId: string, accountId: string) => `${listId}-${accountId}`;

function ListMessage({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="px-3 py-6 text-center text-muted-foreground text-sm">
      {children}
    </div>
  );
}

interface AccountListProps {
  id: string;
  label: string;
  options: AccountOption[];
  activeId: string | undefined;
  selectedId: string;
  onHighlight: (id: string) => void;
  onPick: (account: AccountOption) => void;
}

function AccountList({
  id,
  label,
  options,
  activeId,
  selectedId,
  onHighlight,
  onPick,
}: AccountListProps) {
  const listRef = useRef<HTMLDivElement>(null);

  // Scrolls only the list: scrollIntoView could also move the page.
  useEffect(() => {
    const list = listRef.current;
    const option = activeId && document.getElementById(optionId(id, activeId));
    if (!list || !option) return;
    const bottom = option.offsetTop + option.offsetHeight;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  }, [id, activeId]);

  return (
    <div
      ref={listRef}
      id={id}
      role="listbox"
      aria-label={label}
      className="relative max-h-[min(18rem,calc(var(--radix-popover-content-available-height)-0.5rem))] overflow-y-auto"
    >
      {options.map((option) => (
        <AccountListOption
          key={option.id}
          id={optionId(id, option.id)}
          option={option}
          active={option.id === activeId}
          selected={option.id === selectedId}
          onHighlight={onHighlight}
          onPick={onPick}
        />
      ))}
    </div>
  );
}

interface AccountListOptionProps {
  id: string;
  option: AccountOption;
  active: boolean;
  selected: boolean;
  onHighlight: (id: string) => void;
  onPick: (account: AccountOption) => void;
}

const AccountListOption = memo(function AccountListOption({
  id,
  option,
  active,
  selected,
  onHighlight,
  onPick,
}: AccountListOptionProps) {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the box handles the keys
    <div
      id={id}
      role="option"
      tabIndex={-1}
      aria-selected={selected}
      className={cn(
        "grid cursor-default select-none grid-cols-[7.5rem_1fr_1rem] items-center gap-2 rounded-md px-2 py-1.5 text-sm",
        active && "bg-accent text-accent-foreground",
      )}
      onPointerMove={() => onHighlight(option.id)}
      onClick={() => onPick(option)}
    >
      <span className="wrap-break-word min-w-0 tabular-nums">{option.accountCode}</span>
      <span className="wrap-break-word min-w-0">
        {option.accountName}
        {option.inactive && <span className="ml-2 text-muted-foreground text-xs">Inactive</span>}
      </span>
      {selected && <CheckIcon aria-hidden className="size-4" />}
    </div>
  );
});
