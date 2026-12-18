import { Router } from "express";
import { adminUserRouter } from "./adminUserRoutes.js";
import { auditLogRouter } from "./auditLogRoutes.js";
import { authRouter } from "./authRoutes.js";
import { chartOfAccountsRouter } from "./chartOfAccountsRoutes.js";
import { jevRouter } from "./jevRoutes.js";
import { ledgerRouter } from "./ledgerRoutes.js";
import { userRouter } from "./userRoutes.js";
import { rateLimit } from "../middleware/rateLimit.js";

export const router = Router();

// Per IP, on top of the route limiters; before authenticate, so no user id yet.
router.use(rateLimit({ windowSeconds: 60, max: 300, keyPrefix: "global" }));

router.use("/users", userRouter);
router.use("/admin/users", adminUserRouter);
router.use("/auth", authRouter);
router.use("/jev", jevRouter);
router.use("/audit-logs", auditLogRouter);
router.use("/chart-of-accounts", chartOfAccountsRouter);
router.use("/ledger", ledgerRouter);
