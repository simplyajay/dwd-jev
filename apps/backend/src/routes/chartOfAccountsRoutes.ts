import { Router } from "express";
import {
  ConfirmPasswordInputSchema,
  CreateChartOfAccountsInputSchema,
  ImportChartOfAccountsInputSchema,
  IncludeInactiveQuerySchema,
  UpdateChartOfAccountsInputSchema,
} from "@dwd-jev/shared";
import {
  createAccount,
  deactivateAccount,
  getAccountById,
  getAccountImport,
  getAccountRevision,
  importAccounts,
  listAccounts,
  reactivateAccount,
  updateAccount,
} from "../controllers/chartOfAccountsController.js";
import { authenticate } from "../middleware/authenticate.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { requireRole } from "../middleware/requireRole.js";
import {
  IdParamSchema,
  validateBody,
  validateParams,
  validateQuery,
} from "../middleware/validate.js";

// Per admin, since every write takes a password.
const accountCreateRateLimit = rateLimit({
  windowSeconds: 60,
  max: 10,
  keyPrefix: "account-create",
  keyBy: (req) => req.user?.sub,
});

const accountUpdateRateLimit = rateLimit({
  windowSeconds: 60,
  max: 10,
  keyPrefix: "account-update",
  keyBy: (req) => req.user?.sub,
});

const accountDeactivateRateLimit = rateLimit({
  windowSeconds: 60,
  max: 10,
  keyPrefix: "account-deactivate",
  keyBy: (req) => req.user?.sub,
});

const accountReactivateRateLimit = rateLimit({
  windowSeconds: 60,
  max: 10,
  keyPrefix: "account-reactivate",
  keyBy: (req) => req.user?.sub,
});

const accountImportRateLimit = rateLimit({
  windowSeconds: 60,
  max: 5,
  keyPrefix: "account-import",
  keyBy: (req) => req.user?.sub,
});

const validateId = validateParams(IdParamSchema);
const adminOnly = requireRole("administrator");

export const chartOfAccountsRouter = Router();

chartOfAccountsRouter.use(authenticate);

chartOfAccountsRouter.get("/", validateQuery(IncludeInactiveQuerySchema), listAccounts);
chartOfAccountsRouter.get("/revisions/:id", validateId, getAccountRevision);
chartOfAccountsRouter.get("/imports/:id", validateId, getAccountImport);
chartOfAccountsRouter.get(
  "/:id",
  validateId,
  validateQuery(IncludeInactiveQuerySchema),
  getAccountById,
);

chartOfAccountsRouter.post(
  "/",
  adminOnly,
  accountCreateRateLimit,
  validateBody(CreateChartOfAccountsInputSchema),
  createAccount,
);
// index.ts raises the body limit for this path.
chartOfAccountsRouter.post(
  "/import",
  adminOnly,
  accountImportRateLimit,
  validateBody(ImportChartOfAccountsInputSchema),
  importAccounts,
);
chartOfAccountsRouter.put(
  "/:id",
  adminOnly,
  validateId,
  accountUpdateRateLimit,
  validateBody(UpdateChartOfAccountsInputSchema),
  updateAccount,
);
chartOfAccountsRouter.post(
  "/:id/deactivate",
  adminOnly,
  validateId,
  accountDeactivateRateLimit,
  validateBody(ConfirmPasswordInputSchema),
  deactivateAccount,
);
chartOfAccountsRouter.post(
  "/:id/reactivate",
  adminOnly,
  validateId,
  accountReactivateRateLimit,
  validateBody(ConfirmPasswordInputSchema),
  reactivateAccount,
);
