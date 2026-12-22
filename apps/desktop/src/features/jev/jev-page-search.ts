import { z } from "zod";

/** A JEV page's URL state. */
export const JevPageSearchSchema = z.object({
  /** Opened from the ledger, so Back returns there. */
  from: z.literal("ledger").optional().catch(undefined),
});
export type JevPageSearch = z.infer<typeof JevPageSearchSchema>;
