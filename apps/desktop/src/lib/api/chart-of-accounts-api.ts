import {
  ChartOfAccountsImportSchema,
  ChartOfAccountsRevisionSchema,
  ChartOfAccountsSchema,
  ImportChartOfAccountsResultSchema,
} from "@dwd-jev/shared";
import { z } from "zod";
import { request } from "./http";
import type { Api } from "./types";

const PATH = "/api/chart-of-accounts";
const inactiveQuery = (include: boolean) => (include ? "?includeInactive=true" : "");

export const chartOfAccountsApi: Api["chartOfAccounts"] = {
  list: ({ includeInactive = false } = {}) =>
    request({
      method: "GET",
      path: `${PATH}${inactiveQuery(includeInactive)}`,
      schema: z.array(ChartOfAccountsSchema),
    }),

  get: (id, { includeInactive = false } = {}) =>
    request({
      method: "GET",
      path: `${PATH}/${id}${inactiveQuery(includeInactive)}`,
      schema: ChartOfAccountsSchema,
    }),

  getRevision: (id) =>
    request({
      method: "GET",
      path: `${PATH}/revisions/${id}`,
      schema: ChartOfAccountsRevisionSchema,
    }),

  getImport: (id) =>
    request({ method: "GET", path: `${PATH}/imports/${id}`, schema: ChartOfAccountsImportSchema }),

  // The replies are ignored: the screens reload the chart after a change.
  create: async (body) => {
    await request({ method: "POST", path: PATH, body, showBadRequestMessages: true });
  },

  update: async (id, body) => {
    await request({ method: "PUT", path: `${PATH}/${id}`, body, showBadRequestMessages: true });
  },

  deactivate: async (id, password) => {
    await request({
      method: "POST",
      path: `${PATH}/${id}/deactivate`,
      body: { password },
      showBadRequestMessages: true,
    });
  },

  reactivate: async (id, password) => {
    await request({
      method: "POST",
      path: `${PATH}/${id}/reactivate`,
      body: { password },
      showBadRequestMessages: true,
    });
  },

  import: (body) =>
    request({
      method: "POST",
      path: `${PATH}/import`,
      body,
      schema: ImportChartOfAccountsResultSchema,
      showBadRequestMessages: true,
    }),
};
