import type { Request } from "express";
import type {
  ConfirmPasswordInput,
  CreateChartOfAccountsInput,
  ImportChartOfAccountsInput,
  IncludeInactiveQuery,
  UpdateChartOfAccountsInput,
} from "@dwd-jev/shared";
import { chartOfAccountsService } from "../container.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const listAccounts = asyncHandler(async (_req, res) => {
  const { includeInactive } = res.locals.query as IncludeInactiveQuery;
  const accounts = await chartOfAccountsService.listAccounts(includeInactive);
  res.success(accounts, 200);
});

export const getAccountById = asyncHandler<Request<{ id: string }>>(async (req, res) => {
  const { includeInactive } = res.locals.query as IncludeInactiveQuery;
  const account = await chartOfAccountsService.getAccountById(
    req.params.id,
    includeInactive,
  );
  res.success(account, 200);
});

export const getAccountRevision = asyncHandler<Request<{ id: string }>>(
  async (req, res) => {
    const revision = await chartOfAccountsService.getAccountRevision(req.params.id);
    res.success(revision, 200);
  },
);

export const getAccountImport = asyncHandler<Request<{ id: string }>>(
  async (req, res) => {
    const accountImport = await chartOfAccountsService.getAccountImport(req.params.id);
    res.success(accountImport, 200);
  },
);

export const createAccount = asyncHandler<Request<any, any, CreateChartOfAccountsInput>>(
  async (req, res) => {
    const { password, ...input } = req.body;
    const account = await chartOfAccountsService.createAccount(
      input,
      req.user!.sub,
      password,
    );
    res.success(account, 201);
  },
);

export const updateAccount = asyncHandler<
  Request<{ id: string }, any, UpdateChartOfAccountsInput>
>(async (req, res) => {
  const { password, ...input } = req.body;
  const account = await chartOfAccountsService.updateAccount(
    req.params.id,
    input,
    req.user!.sub,
    password,
  );
  res.success(account, 200);
});

export const deactivateAccount = asyncHandler<
  Request<{ id: string }, any, ConfirmPasswordInput>
>(async (req, res) => {
  const account = await chartOfAccountsService.deactivateAccount(
    req.params.id,
    req.user!.sub,
    req.body.password,
  );
  res.success(account, 200);
});

export const reactivateAccount = asyncHandler<
  Request<{ id: string }, any, ConfirmPasswordInput>
>(async (req, res) => {
  const account = await chartOfAccountsService.reactivateAccount(
    req.params.id,
    req.user!.sub,
    req.body.password,
  );
  res.success(account, 200);
});

// 200 instead of 201 when every row was skipped.
export const importAccounts = asyncHandler<Request<any, any, ImportChartOfAccountsInput>>(
  async (req, res) => {
    const { accounts, password } = req.body;
    const result = await chartOfAccountsService.importAccounts(
      accounts,
      req.user!.sub,
      password,
    );
    res.success(result, result.importId ? 201 : 200);
  },
);
