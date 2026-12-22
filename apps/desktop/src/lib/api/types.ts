import type {
  AuditLog,
  AuditLogListInput,
  ChartOfAccounts,
  ChartOfAccountsImport,
  ChartOfAccountsRevision,
  ConfirmPasswordInput,
  CreateChartOfAccountsInputSchema,
  CreateJevInputSchema,
  CreateUserInput,
  ImportChartOfAccountsInputSchema,
  ImportChartOfAccountsResult,
  Jev,
  JevByMonthInput,
  JevListItem,
  JevRevision,
  JevYears,
  Ledger,
  LedgerEntriesQuery,
  LedgerEntry,
  LedgerQuery,
  LoginInput,
  PaginatedResult,
  SafeUserType,
  SetUserRoleInput,
  SetUserStatusInput,
  UpdateAccountInput,
  UpdateAccountResult,
  UpdateJevInputSchema,
  UpdateProfileInput,
  UserDetail,
  UserSummary,
} from "@dwd-jev/shared";
import type { z } from "zod";
import type { AuthSessionSchema } from "./schemas";

export type JevListRow = JevListItem;

/** What login and refresh return. */
export type AuthSession = z.output<typeof AuthSessionSchema>;

/** The create body as sent: dates as "YYYY-MM-DD" strings and amounts in pesos. */
export type JevBody = z.input<typeof CreateJevInputSchema>;

/** The update body: the whole JEV plus the user's own password. */
export type UpdateJevBody = z.input<typeof UpdateJevInputSchema>;

/** An account to add or save, plus the administrator's password. */
export type ChartOfAccountsBody = z.input<typeof CreateChartOfAccountsInputSchema>;

/** Everything the UI needs from the backend. Screens depend only on this. */
export interface Api {
  auth: {
    login(input: LoginInput): Promise<AuthSession>;
    /** New accounts usually start as `awaiting_approval`. */
    register(input: CreateUserInput): Promise<SafeUserType>;
    refresh(refreshToken: string): Promise<AuthSession>;
    logout(refreshToken: string): Promise<void>;
  };
  /** Administrator actions take the admin's own password. */
  users: {
    /** In the backend's order. Admins also get inactive accounts. */
    list(): Promise<UserSummary[]>;
    get(id: string): Promise<UserDetail>;
    listPending(): Promise<UserSummary[]>;
    approve(id: string, input: ConfirmPasswordInput): Promise<void>;
    /** Deletes the account. */
    reject(id: string, input: ConfirmPasswordInput): Promise<void>;
    /** Deactivating also ends that user's session. */
    setStatus(id: string, input: SetUserStatusInput): Promise<void>;
    /** Only the system account can change an administrator's role. */
    setRole(id: string, input: SetUserRoleInput): Promise<void>;
    /** The signed-in user's own name and position. */
    updateProfile(input: UpdateProfileInput): Promise<UserDetail>;
    /** The signed-in user's sign-in details. Tokens come back only on a password change. */
    updateAccount(input: UpdateAccountInput): Promise<UpdateAccountResult>;
  };
  jevs: {
    /** `month: 0` lists the whole year. */
    listByMonth(input: JevByMonthInput): Promise<PaginatedResult<JevListRow>>;
    /** Only the years that have JEVs, newest first; the current year may be missing. */
    listYears(): Promise<JevYears>;
    /** Amounts are in cents. A deleted JEV is a 404 unless `includeDeleted`. */
    get(id: string, options?: { includeDeleted?: boolean }): Promise<Jev>;
    /** 409 with a field (e.g. "jevNumber") when a number is taken. */
    create(input: JevBody): Promise<Jev>;
    /**
     * Replaces the whole JEV; every save is a new revision. 403 with field "password"
     * for a wrong password (checked before 404).
     */
    update(id: string, input: UpdateJevBody): Promise<Jev>;
    /** 403 with field "password" for a wrong password. */
    delete(id: string, input: ConfirmPasswordInput): Promise<void>;
    /** A create or update revision; its id is that audit log's `documentId`. */
    getRevision(id: string): Promise<JevRevision>;
  };
  chartOfAccounts: {
    /** Every account, not paginated; inactive ones only with `includeInactive`. */
    list(options?: { includeInactive?: boolean }): Promise<ChartOfAccounts[]>;
    /** An inactive account is a 404 unless `includeInactive`. */
    get(id: string, options?: { includeInactive?: boolean }): Promise<ChartOfAccounts>;
    /** A create or update revision; its id is that audit log's `documentId`. */
    getRevision(id: string): Promise<ChartOfAccountsRevision>;
    /** What an import added and skipped, as it was then. */
    getImport(id: string): Promise<ChartOfAccountsImport>;
    // Administrators only. A 400 or 409 without a field still has a message for users.
    create(input: ChartOfAccountsBody): Promise<void>;
    /** The full account: leaving `gso` out clears it. Inactive accounts can't be edited. */
    update(id: string, input: ChartOfAccountsBody): Promise<void>;
    deactivate(id: string, password: string): Promise<void>;
    reactivate(id: string, password: string): Promise<void>;
    /** Adds the new codes and skips the rest; `importId` is null when nothing was added. */
    import(
      input: z.input<typeof ImportChartOfAccountsInputSchema>,
    ): Promise<ImportChartOfAccountsResult>;
  };
  ledger: {
    /** One account for one year; inactive accounts too. 404 for an unknown account. */
    get(input: LedgerQuery): Promise<Ledger>;
    /** The JEVs behind one month's journal row, by date; never the beginning-balance JEV. */
    entries(input: LedgerEntriesQuery): Promise<LedgerEntry[]>;
  };
  auditLogs: {
    /** Newest first. */
    list(input: AuditLogListInput): Promise<PaginatedResult<AuditLog>>;
  };
}
