import { z } from "zod";

const queryFlag = (name: string) =>
  z
    .stringbool({
      truthy: ["true"],
      falsy: ["false"],
      case: "sensitive",
      error: `${name} must be true or false.`,
    })
    .default(false);

// Strict, so a mistyped name fails instead of being ignored.
export const strictQuery = <T extends z.ZodRawShape>(shape: T) =>
  z.strictObject(shape, {
    error: (issue) =>
      issue.code === "unrecognized_keys"
        ? `Unknown query parameter: ${issue.keys.join(", ")}.`
        : undefined,
  });

export const EmptyQuerySchema = strictQuery({});

export const IncludeDeletedQuerySchema = strictQuery({
  includeDeleted: queryFlag("includeDeleted"),
});
export type IncludeDeletedQuery = z.infer<typeof IncludeDeletedQuerySchema>;

export const IncludeInactiveQuerySchema = strictQuery({
  includeInactive: queryFlag("includeInactive"),
});
export type IncludeInactiveQuery = z.infer<typeof IncludeInactiveQuerySchema>;
