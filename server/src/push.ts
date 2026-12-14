/* Web Push (phone notifications) for the store owner/admins.
   VAPID keys: from env VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY when set,
   otherwise generated once on first use and persisted in the settings
   table (vapid_public_key / vapid_private_key). The private key never
   leaves the server: getStorefront filters these keys out. */
import * as webpush from "web-push";
import { eq, inArray } from "drizzle-orm";
import * as schema from "./schema";
import type { Db } from "./sdk";

const VAPID_SUBJECT =
  process.env.VAPID_SUBJECT || "mailto:abdulrhmanalwasabi342@gmail.com";

let cached: { publicKey: string; privateKey: string } | null = null;

export async function vapidKeys(
  db: Db,
): Promise<{ publicKey: string; privateKey: string }> {
  if (cached) return cached;
  const envPub = process.env.VAPID_PUBLIC_KEY;
  const envPriv = process.env.VAPID_PRIVATE_KEY;
  if (envPub && envPriv) {
    cached = { publicKey: envPub, privateKey: envPriv };
    return cached;
  }
  const rows = await db
    .select()
    .from(schema.settings)
    .where(inArray(schema.settings.key, ["vapid_public_key", "vapid_private_key"]));
  const pub = rows.find((r) => r.key === "vapid_public_key")?.value;
  const priv = rows.find((r) => r.key === "vapid_private_key")?.value;
  if (pub && priv) {
    cached = { publicKey: pub, privateKey: priv };
    return cached;
  }
  const generated = webpush.generateVAPIDKeys();
  await db
    .insert(schema.settings)
    .values([
      { key: "vapid_public_key", value: generated.publicKey },
      { key: "vapid_private_key", value: generated.privateKey },
    ])
    .onConflictDoNothing();
  // Re-read: a concurrent first boot may have won the insert race.
  const after = await db
    .select()
    .from(schema.settings)
    .where(inArray(schema.settings.key, ["vapid_public_key", "vapid_private_key"]));
  cached = {
    publicKey: after.find((r) => r.key === "vapid_public_key")?.value ?? generated.publicKey,
    privateKey: after.find((r) => r.key === "vapid_private_key")?.value ?? generated.privateKey,
  };
  return cached;
}

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
};

/* Send to every admin subscription (except optionally one user).
   Dead subscriptions (404/410 from the push service) are pruned.
   Never throws: a push failure must not break the order itself. */
export async function sendPushToAdmins(
  db: Db,
  payload: PushPayload,
  exceptUserId?: number,
): Promise<void> {
  try {
    const admins = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.role, "admin"));
    const adminIds = admins
      .map((a) => a.id)
      .filter((id) => id !== exceptUserId);
    if (adminIds.length === 0) return;
    const subs = await db
      .select()
      .from(schema.pushSubscriptions)
      .where(inArray(schema.pushSubscriptions.userId, adminIds));
    if (subs.length === 0) return;
    const keys = await vapidKeys(db);
    const body = JSON.stringify({
      title: payload.title,
      body: payload.body,
      icon: "/icons/icon-192.png",
      url: payload.url || "/",
      tag: payload.tag || "mafrushat",
    });
    await Promise.all(
      subs.map(async (sub) => {
        let parsedKeys: { p256dh?: string; auth?: string } = {};
        try {
          parsedKeys = JSON.parse(sub.keys) as typeof parsedKeys;
        } catch {
          parsedKeys = {};
        }
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: parsedKeys.p256dh ?? "",
                auth: parsedKeys.auth ?? "",
              },
            },
            body,
            {
              vapidDetails: {
                subject: VAPID_SUBJECT,
                publicKey: keys.publicKey,
                privateKey: keys.privateKey,
              },
              TTL: 60 * 60 * 24,
            },
          );
        } catch (e) {
          const status = (e as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            await db
              .delete(schema.pushSubscriptions)
              .where(eq(schema.pushSubscriptions.id, sub.id))
              .catch(() => {});
          } else {
            console.error("push send failed:", status ?? e);
          }
        }
      }),
    );
  } catch (e) {
    console.error("push notify failed:", e);
  }
}
