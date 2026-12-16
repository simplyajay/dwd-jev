import type { AuditLog } from "@dwd-jev/shared";

/** Who and when, from the clicked row; `deletedBy` and `deactivatedBy` are only ids. */
export interface AuditLogEntryState {
  actorName: string;
  /** ISO time, as history state is serialized. */
  at: string;
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    auditLogEntry?: AuditLogEntryState;
  }
}

/** A log row's detail page; the same action can be on a JEV or an account. */
export function entryParams({ documentType, action, documentId }: AuditLog) {
  return { documentType, action, documentId };
}

/** History state for opening a log row's detail page. */
export function entryState(log: AuditLog) {
  return {
    auditLogEntry: { actorName: log.actor.fullName, at: log.createdAt.toISOString() },
  };
}
