import { Router } from "express";
import { LedgerEntriesQuerySchema, LedgerQuerySchema } from "@dwd-jev/shared";
import { getLedger, getLedgerEntries } from "../controllers/ledgerController.js";
import { authenticate } from "../middleware/authenticate.js";
import { validateQuery } from "../middleware/validate.js";

export const ledgerRouter = Router();

// Every logged-in user can read the ledger.
ledgerRouter.use(authenticate);

ledgerRouter.get("/", validateQuery(LedgerQuerySchema), getLedger);
ledgerRouter.get("/entries", validateQuery(LedgerEntriesQuerySchema), getLedgerEntries);
