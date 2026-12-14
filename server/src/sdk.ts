// Standalone shim for the artifact SDK surface actions.ts uses:
// defineAction + z + Ctx (db / blobs / invalidateQueries). The action
// logic itself is copied verbatim from the artifact.
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { z as Zod } from "zod";
import type * as schema from "./schema";

export { z } from "zod";

export type Db = NodePgDatabase<typeof schema>;

export type Ctx = {
  db: <T>() => Db;
  blobs: {
    put: (key: string, bytes: Uint8Array, opts: { contentType: string }) => Promise<void>;
    getUrl: (key: string) => Promise<string>;
  };
  invalidateQueries: () => void;
};

export type ActionDef<S extends Zod.ZodTypeAny = Zod.ZodTypeAny, Res = unknown> = {
  description: string;
  request: S;
  response: Zod.ZodType<Res>;
  handler: (ctx: Ctx, args: Zod.infer<S>) => Promise<Res>;
};

export function defineAction<S extends Zod.ZodTypeAny, Res>(
  def: ActionDef<S, Res>,
): ActionDef<S, Res> {
  return def;
}

export type ActionsModule = Record<
  string,
  { handler: (ctx: Ctx, args: never) => Promise<unknown> }
>;
