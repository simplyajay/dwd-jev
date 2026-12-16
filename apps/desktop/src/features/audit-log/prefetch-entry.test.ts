import { QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Route as JevEditRoute } from "@/routes/_app/jevs/$jevId/edit";
import { Route as JevViewRoute } from "@/routes/_app/jevs/$jevId/index";
import { prefetchAuditEntry } from "./prefetch-entry";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  const pending = () => vi.fn(() => new Promise(() => {}));
  return {
    ...actual,
    api: {
      jevs: { get: pending(), getRevision: pending() },
      chartOfAccounts: { get: pending(), getRevision: pending(), getImport: pending() },
    },
  };
});

const ID = "00000000-0000-4000-8000-0000000000c1";

const prefetch = (documentType: string, action: string) =>
  prefetchAuditEntry(new QueryClient(), { documentType, action, documentId: ID });

describe("prefetchAuditEntry", () => {
  it.each([
    ["jev", "create", () => api.jevs.getRevision],
    ["jev", "update", () => api.jevs.getRevision],
    ["jev", "delete", () => api.jevs.get],
    ["account", "create", () => api.chartOfAccounts.getRevision],
    ["account", "update", () => api.chartOfAccounts.getRevision],
    ["account", "deactivate", () => api.chartOfAccounts.get],
    ["account", "reactivate", () => api.chartOfAccounts.get],
    ["account", "import", () => api.chartOfAccounts.getImport],
  ])("starts loading a %s %s entry", (documentType, action, request) => {
    prefetch(documentType, action);

    expect(request()).toHaveBeenCalledTimes(1);
    expect(vi.mocked(request()).mock.calls[0]?.[0]).toBe(ID);
  });

  it("loads nothing for an entry its page can't show", () => {
    prefetch("jev", "import");
    prefetch("unknown", "create");

    for (const request of [
      api.jevs.get,
      api.jevs.getRevision,
      api.chartOfAccounts.get,
      api.chartOfAccounts.getRevision,
      api.chartOfAccounts.getImport,
    ]) {
      expect(request).not.toHaveBeenCalled();
    }
  });
});

describe("JEV page loaders", () => {
  it.each([
    ["view", JevViewRoute],
    ["edit", JevEditRoute],
  ])("the %s page starts loading the JEV without waiting for it", (_, route) => {
    const queryClient = new QueryClient();
    const loader = route.options.loader as (match: unknown) => unknown;

    const result = loader({ context: { queryClient }, params: { jevId: ID } });

    expect(result).toBeUndefined();
    expect(api.jevs.get).toHaveBeenCalledWith(ID);
  });
});
