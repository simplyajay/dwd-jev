import { PrismaUserRepository } from "./repositories/UserRepository.js";
import { PrismaJevRepository } from "./repositories/JevRepository.js";
import { PrismaJevRevisionRepository } from "./repositories/JevRevisionRepository.js";
import { PrismaAuditLogRepository } from "./repositories/AuditLogRepository.js";
import { PrismaChartOfAccountsRepository } from "./repositories/ChartOfAccountsRepository.js";
import { PrismaRefreshTokenRepository } from "./repositories/RefreshTokenRepository.js";
import { PrismaRateLimitRepository } from "./repositories/RateLimitRepository.js";
import { UserService } from "./services/UserService.js";
import { RefreshTokenService } from "./services/RefreshTokenService.js";
import { AuthService } from "./services/AuthService.js";
import { JevService } from "./services/JevService.js";
import { AuditLogService } from "./services/AuditLogService.js";

export const userRepository = new PrismaUserRepository();
const jevRepository = new PrismaJevRepository();
const jevRevisionRepository = new PrismaJevRevisionRepository();
const auditLogRepository = new PrismaAuditLogRepository();
const chartOfAccountsRepository = new PrismaChartOfAccountsRepository();
const refreshTokenRepository = new PrismaRefreshTokenRepository();
export const rateLimitRepository = new PrismaRateLimitRepository();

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
