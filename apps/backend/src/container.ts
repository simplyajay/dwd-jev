import { PrismaUserRepository } from "./repositories/UserRepository.js";
import { PrismaJevRepository } from "./repositories/JevRepository.js";
import { PrismaJevRevisionRepository } from "./repositories/JevRevisionRepository.js";
import { PrismaAuditLogRepository } from "./repositories/AuditLogRepository.js";
import { PrismaChartOfAccountsRepository } from "./repositories/ChartOfAccountsRepository.js";
import { PrismaChartOfAccountsImportRepository } from "./repositories/ChartOfAccountsImportRepository.js";
import { PrismaChartOfAccountsRevisionRepository } from "./repositories/ChartOfAccountsRevisionRepository.js";
import { PrismaRefreshTokenRepository } from "./repositories/RefreshTokenRepository.js";
import { PrismaRateLimitRepository } from "./repositories/RateLimitRepository.js";
import { PrismaLedgerRepository } from "./repositories/LedgerRepository.js";
import { UserService } from "./services/UserService.js";
import { RefreshTokenService } from "./services/RefreshTokenService.js";
import { AuthService } from "./services/AuthService.js";
import { JevService } from "./services/JevService.js";
import { AuditLogService } from "./services/AuditLogService.js";
import { ChartOfAccountsService } from "./services/ChartOfAccountsService.js";
import { LedgerService } from "./services/LedgerService.js";

export const userRepository = new PrismaUserRepository();
const jevRepository = new PrismaJevRepository();
const jevRevisionRepository = new PrismaJevRevisionRepository();
const auditLogRepository = new PrismaAuditLogRepository();
const chartOfAccountsRepository = new PrismaChartOfAccountsRepository();
const chartOfAccountsRevisionRepository = new PrismaChartOfAccountsRevisionRepository();
const chartOfAccountsImportRepository = new PrismaChartOfAccountsImportRepository();
const refreshTokenRepository = new PrismaRefreshTokenRepository();
export const rateLimitRepository = new PrismaRateLimitRepository();
const ledgerRepository = new PrismaLedgerRepository();

export const refreshTokenService = new RefreshTokenService(
  userRepository,
  refreshTokenRepository,
);
export const userService = new UserService(userRepository, refreshTokenService);
export const authService = new AuthService(
  userService,
  refreshTokenService,
  userRepository,
);
export const jevService = new JevService(
  jevRepository,
  jevRevisionRepository,
  chartOfAccountsRepository,
  auditLogRepository,
  userService,
);
export const auditLogService = new AuditLogService(auditLogRepository);
export const chartOfAccountsService = new ChartOfAccountsService(
  chartOfAccountsRepository,
  chartOfAccountsRevisionRepository,
  chartOfAccountsImportRepository,
  auditLogRepository,
  userService,
);
export const ledgerService = new LedgerService(
  ledgerRepository,
  chartOfAccountsRepository,
);
