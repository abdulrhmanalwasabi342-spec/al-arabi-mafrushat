// Standalone server for the exact artifact work: serves the copied UI,
// runs the copied actions against Supabase Postgres (DATABASE_URL),
// stores uploaded media in Postgres, and seeds shop media once.
// Additive only: everything lives in the `mafrushat` schema; the
// previous live site's public tables are never touched or wiped.
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import pg from "pg";
import { Actions } from "./src/actions";
import * as schema from "./src/schema";
import type { Ctx } from "./src/sdk";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const clientDir = path.join(rootDir, "dist", "client");
const mediaSeedDir = path.join(rootDir, "public", "media");
const port = Number(process.env.PORT || 3000);

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const isLocalDb = /localhost|127\.0\.0\.1/.test(databaseUrl);
const pool = new pg.Pool({
  connectionString: databaseUrl,
  ssl: isLocalDb ? false : { rejectUnauthorized: false },
  // اتصالات دافئة جاهزة: لا مصافحة TLS جديدة مع كل إعجاب/تعليق
  max: isLocalDb ? 1 : 10,
  min: isLocalDb ? 0 : 2,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
  idleTimeoutMillis: 60_000,
  connectionTimeoutMillis: 10_000,
  query_timeout: 20_000,
});
const db = drizzle(pool, { schema });

const DDL = `
CREATE SCHEMA IF NOT EXISTS mafrushat;
CREATE TABLE IF NOT EXISTS mafrushat.users(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, identifier TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user', phone TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '', banned INTEGER NOT NULL DEFAULT 0,
  avatar_blob_key TEXT, google_sub TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.sessions(
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.categories(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  image_asset TEXT, image_blob_key TEXT, sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.products(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, category_id INTEGER,
  description TEXT NOT NULL DEFAULT '', price INTEGER,
  currency TEXT NOT NULL DEFAULT 'ريال يمني', show_price INTEGER NOT NULL DEFAULT 1,
  image_asset TEXT, image_blob_key TEXT, video_blob_key TEXT,
  featured INTEGER NOT NULL DEFAULT 0, available INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.offers(
  id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
  image_blob_key TEXT, video_blob_key TEXT, price_note TEXT NOT NULL DEFAULT '',
  price INTEGER, currency TEXT NOT NULL DEFAULT 'ريال يمني',
  show_price INTEGER NOT NULL DEFAULT 0, starts_at TEXT NOT NULL DEFAULT '',
  ends_at TEXT NOT NULL DEFAULT '', pinned INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mafrushat.favorites(
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, product_id INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.inquiries(
  id SERIAL PRIMARY KEY, user_id INTEGER, product_id INTEGER,
  product_name TEXT NOT NULL DEFAULT '', customer_name TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '', region TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'review',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.posts(
  id SERIAL PRIMARY KEY, author_id INTEGER NOT NULL, category_id INTEGER,
  text TEXT NOT NULL DEFAULT '', image_asset TEXT, image_blob_key TEXT,
  video_blob_key TEXT, price INTEGER, currency TEXT NOT NULL DEFAULT 'ريال يمني',
  show_price INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.reactions(
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL, kind TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.comments(
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL, parent_id INTEGER, body TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.notifications(
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, kind TEXT NOT NULL,
  text TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.video_ads(
  id SERIAL PRIMARY KEY, title TEXT NOT NULL, video_blob_key TEXT,
  video_url TEXT NOT NULL DEFAULT '', cta_label TEXT NOT NULL DEFAULT '',
  cta_url TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.follows(
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.bookings(
  id SERIAL PRIMARY KEY, user_id INTEGER, customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL, region TEXT NOT NULL DEFAULT '',
  visit_date TEXT NOT NULL, visit_time TEXT NOT NULL DEFAULT '',
  interest TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.gallery_photos(
  id SERIAL PRIMARY KEY, image_blob_key TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.ratings(
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL, stars INTEGER NOT NULL,
  review TEXT NOT NULL DEFAULT '', hidden INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.orders(
  id SERIAL PRIMARY KEY, order_number TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'product', ref_kind TEXT NOT NULL DEFAULT 'inquiry',
  ref_id INTEGER, user_id INTEGER, customer_name TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '', price_text TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'review',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.seen_items(
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, item_type TEXT NOT NULL,
  item_id INTEGER NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS seen_items_user_item
  ON mafrushat.seen_items(user_id, item_type, item_id);
CREATE TABLE IF NOT EXISTS mafrushat.push_subscriptions(
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL,
  endpoint TEXT NOT NULL UNIQUE, keys TEXT NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS mafrushat.media_blobs(
  key TEXT PRIMARY KEY, content_type TEXT NOT NULL, data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
-- فهارس سرعة (إضافة فقط): الإعجاب/التعليق/الإشعارات/الجديد بلا مسح كامل
CREATE INDEX IF NOT EXISTS reactions_target_idx ON mafrushat.reactions(target_type, target_id);
CREATE INDEX IF NOT EXISTS reactions_user_target_idx ON mafrushat.reactions(user_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS comments_target_idx ON mafrushat.comments(target_type, target_id, id);
CREATE INDEX IF NOT EXISTS comments_parent_idx ON mafrushat.comments(parent_id);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON mafrushat.notifications(user_id, id DESC);
CREATE INDEX IF NOT EXISTS seen_user_idx ON mafrushat.seen_items(user_id);
CREATE INDEX IF NOT EXISTS posts_created_idx ON mafrushat.posts(pinned DESC, id DESC);
CREATE INDEX IF NOT EXISTS favorites_user_idx ON mafrushat.favorites(user_id);
CREATE INDEX IF NOT EXISTS ratings_target_idx ON mafrushat.ratings(target_type, target_id);
CREATE INDEX IF NOT EXISTS ratings_user_target_idx ON mafrushat.ratings(user_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS orders_user_idx ON mafrushat.orders(user_id, id DESC);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON mafrushat.sessions(user_id);
`;

async function putBlob(key: string, bytes: Uint8Array, contentType: string) {
  await db
    .insert(schema.mediaBlobs)
    .values({ key, contentType, data: Buffer.from(bytes) })
    .onConflictDoUpdate({
      target: schema.mediaBlobs.key,
      set: { contentType, data: Buffer.from(bytes) },
    });
}

const ctx: Ctx = {
  db: () => db,
  blobs: {
    put: (key, bytes, opts) => putBlob(key, bytes, opts.contentType),
    getUrl: async (key) => `/media/${encodeURIComponent(key)}`,
  },
  invalidateQueries: () => {},
};

/* Shop media seed (once, additive): the real shop video + photos that
   were restored on the previous live site, as pinned/video + photo
   posts and gallery photos. Categories/products/settings seed inside
   the copied actions themselves (ensureSeed). */
async function seedShopMedia() {
  const done = await db
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, "media_seeded"));
  if (done.length > 0) return;
  const existingPosts = await db.select({ id: schema.posts.id }).from(schema.posts).limit(1);
  if (existingPosts.length > 0) {
    await db.insert(schema.settings)
      .values({ key: "media_seeded", value: "1" }).onConflictDoNothing();
    return;
  }
  const load = async (file: string, key: string, contentType: string) => {
    const filePath = path.join(mediaSeedDir, file);
    if (!existsSync(filePath)) return null;
    await putBlob(key, await readFile(filePath), contentType);
    return key;
  };
  // Categories are seeded by the actions on first entry call; here we
  // only attach category ids when they already exist.
  const cats = await db.select().from(schema.categories);
  const catId = (name: string) => cats.find((c) => c.name === name)?.id ?? null;

  const videoKey = await load("shop-video.mp4", "seed/shop-video.mp4", "video/mp4");
  if (videoKey) {
    await db.insert(schema.posts).values({
      authorId: 0,
      categoryId: catId("ستائر"),
      text: "كتالوجات الموسم وصلت المحل — تشكيلة جديدة من أقمشة المجالس والستائر، ألوان وخامات فاخرة بأسعار جملة الجملة. تواصل معنا واتساب للحجز والاستفسار.",
      videoBlobKey: videoKey,
      price: 50000,
      showPrice: 1,
      pinned: 1,
    });
  }
  const photoPosts: [string, string, string][] = [
    ["مجالس عربية", "majlis.jpg", "مجالس عربية فاخرة — تشكيلة مجالس عربية بأقمشة راقية وتفصيل حسب المقاس."],
    ["ستائر", "shop2.jpg", "أقمشة وستائر الموسم — كتالوجات جديدة وصلت المحل، اختر قماشك ونفصّله لك."],
    ["كنب", "shop10.jpg", "كنب وانتريهات — كنب مريح وخامات تدوم، بأسعار جملة الجملة."],
    ["مجالس قطنية", "shop6.jpg", "من داخل المحل — جولة سريعة بين كتالوجات الأقمشة في المحل."],
    ["ستائر", "shop9.jpg", "ألوان جديدة — ألوان وخامات جديدة للمجالس والستائر متوفرة الآن."],
  ];
  for (const [cat, file, text] of photoPosts) {
    const key = await load(file, `seed/${file}`, "image/jpeg");
    if (!key) continue;
    await db.insert(schema.posts).values({
      authorId: 0, categoryId: catId(cat), text, imageBlobKey: key,
    });
  }
  const gallery: [string, string][] = [
    ["shop1.jpg", "كتالوجات الموسم"], ["shop3.jpg", "أقمشة المجالس"],
    ["shop5.jpg", "من داخل المحل"], ["shop7.jpg", "خامات فاخرة"],
    ["shop10.jpg", "ألوان جديدة"], ["majlis.jpg", "مجالس عربية"],
    ["shop11.jpg", "تشكيلة المحل"],
  ];
  let order = 0;
  for (const [file, caption] of gallery) {
    const key = await load(file, `seed/${file}`, "image/jpeg");
    if (!key) continue;
    await db.insert(schema.galleryPhotos)
      .values({ imageBlobKey: key, caption, sortOrder: order++ });
  }
  await db.insert(schema.settings)
    .values({ key: "media_seeded", value: "1" }).onConflictDoNothing();
}

let ready: Promise<void> | null = null;
function ensureReady(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await pool.query(DDL);
      // Trigger the actions' own seed (categories/products/settings)
      // before attaching shop-media posts to categories.
      await Actions.getEntry.handler(ctx, {});
      await seedShopMedia();
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
  ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml",
  ".ico": "image/x-icon", ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2", ".woff": "font/woff",
};

function sendJson(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  // ضغط الردود الكبيرة (منشورات/داش بورد): فرق ضخم على شبكة بطيئة
  if (payload.length > 1024 && /gzip/.test(req.headers["accept-encoding"] ?? "")) {
    const gz = gzipSync(payload, { level: 6 });
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "content-encoding": "gzip",
      "content-length": String(gz.length),
      vary: "accept-encoding",
    });
    res.end(gz);
    return;
  }
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(payload);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === "/healthz") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok");
      return;
    }

    if (pathname === "/actions" && req.method === "POST") {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += (chunk as Buffer).length;
        if (size > 40_000_000) {
          sendJson(req, res, 413, { error: "الملف كبير جدًا" });
          return;
        }
        chunks.push(chunk as Buffer);
      }
      let parsed: { action?: string; args?: Record<string, unknown> };
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        sendJson(req, res, 400, { error: "طلب غير صالح" });
        return;
      }
      const def = parsed.action
        ? (Actions as unknown as Record<string, {
          request: { parse: (v: unknown) => unknown };
          handler: (ctx: Ctx, args: never) => Promise<unknown>;
        }>)[parsed.action]
        : undefined;
      if (!def) {
        sendJson(req, res, 404, { error: "إجراء غير معروف" });
        return;
      }
      await ensureReady();
      const args = def.request.parse(parsed.args ?? {});
      const result = await def.handler(ctx, args as never);
      sendJson(req, res, 200, { result });
      return;
    }

    if (pathname.startsWith("/media/") && (req.method === "GET" || req.method === "HEAD")) {
      await ensureReady();
      const key = pathname.slice("/media/".length);
      const [row] = await db
        .select()
        .from(schema.mediaBlobs)
        .where(eq(schema.mediaBlobs.key, key));
      if (!row) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("not found");
        return;
      }
      const data = row.data as Buffer;
      const range = req.headers.range;
      const headers: Record<string, string> = {
        "content-type": row.contentType,
        "cache-control": "public, max-age=31536000, immutable",
        "accept-ranges": "bytes",
      };
      const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
      if (match && req.method === "GET") {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), data.length - 1) : data.length - 1;
        if (start > end || start >= data.length) {
          res.writeHead(416, { "content-range": `bytes */${data.length}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          ...headers,
          "content-range": `bytes ${start}-${end}/${data.length}`,
          "content-length": String(end - start + 1),
        });
        res.end(data.subarray(start, end + 1));
        return;
      }
      res.writeHead(200, { ...headers, "content-length": String(data.length) });
      res.end(req.method === "HEAD" ? undefined : data);
      return;
    }

    // Static client + SPA fallback (deep links the UI itself creates).
    if (req.method === "GET" || req.method === "HEAD") {
      const safe = path.normalize(path.join(clientDir, pathname));
      if (safe.startsWith(clientDir) && existsSync(safe) && path.extname(safe)) {
        const body = await readFile(safe);
        const type = MIME[path.extname(safe)] || "application/octet-stream";
        const compressible = /javascript|css|json|manifest/.test(type);
        if (compressible && body.length > 1024 && /gzip/.test(req.headers["accept-encoding"] ?? "")) {
          const gz = gzipSync(body, { level: 6 });
          res.writeHead(200, {
            "content-type": type,
            "cache-control": pathname.startsWith("/assets/")
              ? "public, max-age=31536000, immutable"
              : "no-cache",
            "content-encoding": "gzip",
            "content-length": String(gz.length),
            vary: "accept-encoding",
          });
          res.end(req.method === "HEAD" ? undefined : gz);
          return;
        }
        res.writeHead(200, {
          "content-type": type,
          "cache-control": pathname.startsWith("/assets/")
            ? "public, max-age=31536000, immutable"
            : "no-cache",
        });
        res.end(req.method === "HEAD" ? undefined : body);
        return;
      }
      const index = await readFile(path.join(clientDir, "index.html"));
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-cache",
      });
      res.end(req.method === "HEAD" ? undefined : index);
      return;
    }

    res.writeHead(405, { "content-type": "text/plain" });
    res.end("method not allowed");
  } catch (e) {
    const message = e instanceof Error ? e.message : "حدث خطأ غير متوقع";
    // zod validation errors carry Arabic field messages from the schemas
    const zodIssues = (e as { issues?: { message: string }[] })?.issues;
    const friendly = Array.isArray(zodIssues) && zodIssues[0]?.message
      ? zodIssues[0].message
      : message;
    console.error("request failed:", message);
    if (!res.headersSent) sendJson(req, res, 400, { error: friendly });
    else res.end();
  }
});

server.listen(port, () => {
  console.log(`mafrushat-live listening on ${port}`);
  ensureReady()
    .then(() => console.log("database ready"))
    .catch((e) => console.error("database init failed:", e));
});
