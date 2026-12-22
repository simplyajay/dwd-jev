import { auditLogsApi } from "./audit-logs-api";
import { authApi } from "./auth-api";
import { chartOfAccountsApi } from "./chart-of-accounts-api";
import { jevsApi } from "./jevs-api";
import { ledgerApi } from "./ledger-api";
import type { Api } from "./types";
import { usersApi } from "./users-api";

export const api: Api = {
  auth: authApi,
  users: usersApi,
  jevs: jevsApi,
  chartOfAccounts: chartOfAccountsApi,
  ledger: ledgerApi,
  auditLogs: auditLogsApi,
};

export { ApiError, errorMessage, tooManyRequestsMessage } from "./errors";
export type {
  Api,
  AuthSession,
  ChartOfAccountsBody,
  JevBody,
  JevListRow,
  UpdateJevBody,
} from "./types";
