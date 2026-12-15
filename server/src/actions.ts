import { defineAction, z, type ActionsModule, type Ctx } from "./sdk";
import { and, asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";
import { sendPushToAdmins, vapidKeys } from "./push";

/* ---------- helpers ---------- */

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return [...arr].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* Normalize a login identifier so the same person matches however they type
   it: Arabic-Indic digits (٧٧…) become Latin, phone separators are dropped,
   emails are lowercased. Used identically by register and login. */
function normalizeIdentifier(raw: string): string {
  let s = raw.trim().toLowerCase();
  s = s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  s = s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  if (!s.includes("@")) s = s.replace(/[\s\-()]/g, "");
  return s;
}

async function hashPassword(password: string, salt: string): Promise<string> {
  let h = `${salt}:${password}`;
  for (let i = 0; i < 2000; i++) h = await sha256Hex(h);
  return h;
}


async function currentUser(ctx: Ctx, token: string | undefined) {
  if (!token) return null;
  const db = ctx.db<typeof schema>();
  const tokenHash = await sha256Hex(token);
  const [row] = await db.select({ user: schema.users }).from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(eq(schema.sessions.tokenHash, tokenHash));
  return row?.user ?? null;
}

async function requireUser(ctx: Ctx, token: string) {
  const user = await currentUser(ctx, token);
  if (!user) throw new Error("يجب تسجيل الدخول أولاً");
  if (user.banned === 1) throw new Error("تم حظر حسابك من إدارة المتجر. للاستفسار تواصل معنا عبر واتساب");
  return user;
}

/* Owner rule: anyone with an account is a permanent follower of the store
   («صاحب الحساب متابع دائمًا») — there is no unfollow. Registration and
   every login (re)create the follow row if missing. */
async function ensureFollowing(db: ReturnType<Ctx["db"]>, userId: number) {
  const [existing] = await db.select().from(schema.follows).where(eq(schema.follows.userId, userId));
  if (!existing) await db.insert(schema.follows).values({ userId });
}

const PUSH_TITLES: Record<string, string> = {
  inquiry: "طلب جديد — العربي للمفروشات",
  booking: "حجز زيارة جديد — العربي للمفروشات",
  comment: "تعليق جديد — العربي للمفروشات",
  user: "مستخدم جديد — العربي للمفروشات",
  follow: "متابع جديد — العربي للمفروشات",
  rating: "تقييم جديد — العربي للمفروشات",
};

async function notifyAdmins(db: ReturnType<Ctx["db"]>, kind: string, text: string, exceptUserId?: number) {
  const admins = await db.select({ id: schema.users.id }).from(schema.users)
    .where(eq(schema.users.role, "admin"));
  const targets = admins.filter((a) => exceptUserId == null || a.id !== exceptUserId);
  if (targets.length) {
    await db.insert(schema.notifications)
      .values(targets.map((a) => ({ userId: a.id, kind, text })));
  }
  // إشعار هاتف فوري للمديرين — في الخلفية، لا يحبس ردّ التعليق/الطلب أبدًا
  void sendPushToAdmins(
    db,
    { title: PUSH_TITLES[kind] ?? "إشعار جديد — العربي للمفروشات", body: text, url: "/", tag: `mafrushat-${kind}` },
    exceptUserId,
  ).catch(() => {});
}

/* إشعار المديرين في الخلفية: التعليق/الإعجاب يردّ فورًا ولا ينتظر
   الإشعارات ولا إرسال Push الذي قد يستغرق ثواني على شبكة بطيئة */
function notifyAdminsBg(db: ReturnType<Ctx["db"]>, kind: string, text: string, exceptUserId?: number) {
  void notifyAdmins(db, kind, text, exceptUserId).catch(() => {});
}

async function requireAdmin(ctx: Ctx, token: string) {
  const user = await requireUser(ctx, token);
  if (user.role !== "admin") throw new Error("هذه الصلاحية للمدير فقط");
  return user;
}

async function makeSession(ctx: Ctx, userId: number): Promise<string> {
  const token = randomHex(32);
  const db = ctx.db<typeof schema>();
  await db.insert(schema.sessions).values({ userId, tokenHash: await sha256Hex(token) });
  return token;
}

/* تسجيل الدخول عبر جوجل (Google Identity Services):
   العميل يرسل رمز الهوية (ID token) فقط، والخادم يتحقق منه عند جوجل
   (tokeninfo يتحقق من التوقيع) ثم يطابق الجمهور aud مع عميل المحل.
   لا يوجد أي سر عميل هنا — الـ Client ID علني بطبيعته. */
const GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID ||
  "847187872455-13j728l2lpuj1m9408hm7gau4hdflbnb.apps.googleusercontent.com";

type GoogleProfile = { sub: string; email: string; name: string; picture: string };

async function verifyGoogleIdToken(credential: string): Promise<GoogleProfile> {
  let res: Response;
  try {
    res = await fetch("https://oauth2.googleapis.com/tokeninfo", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ id_token: credential }).toString(),
    });
  } catch {
    throw new Error("تعذر الاتصال بجوجل للتحقق الآن — حاول مرة أخرى أو سجّل برقم الهاتف أو البريد");
  }
  if (!res.ok) {
    throw new Error("لم يقبل جوجل هذا الدخول — حاول مرة أخرى، أو سجّل برقم الهاتف أو البريد وكلمة المرور");
  }
  const info = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!info) throw new Error("تعذر التحقق من حساب جوجل — حاول مرة أخرى");
  const aud = typeof info.aud === "string" ? info.aud : "";
  const iss = typeof info.iss === "string" ? info.iss : "";
  const exp = Number(info.exp ?? 0);
  const email = typeof info.email === "string" ? info.email.trim().toLowerCase() : "";
  const emailVerified = info.email_verified === true || info.email_verified === "true";
  const sub = typeof info.sub === "string" ? info.sub : "";
  if (aud !== GOOGLE_CLIENT_ID
    || (iss !== "accounts.google.com" && iss !== "https://accounts.google.com")
    || !exp || exp * 1000 <= Date.now()
    || !email || !emailVerified || !sub) {
    throw new Error("حساب جوجل هذا غير صالح للدخول هنا — جرّب حسابًا آخر أو سجّل برقم الهاتف أو البريد");
  }
  return {
    sub,
    email,
    name: typeof info.name === "string" ? info.name.trim() : "",
    picture: typeof info.picture === "string" ? info.picture : "",
  };
}

/* صورة جوجل تُنسخ إلى تخزين الموقع نفسه (لا روابط خارجية في الواجهة).
   أي فشل هنا لا يمنع الدخول أبدًا — تبقى الأحرف الأولى بديلًا. */
async function importGoogleAvatar(
  ctx: Ctx, userId: number, picture: string,
): Promise<void> {
  try {
    const url = new URL(picture);
    if (url.protocol !== "https:" || !url.hostname.endsWith(".googleusercontent.com")) return;
    const res = await fetch(url.toString());
    if (!res.ok) return;
    const contentType = (res.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
    if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) return;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > 2_000_000) return;
    const ext = contentType.split("/")[1] ?? "jpg";
    const key = `avatars/google-${userId}-${Date.now()}.${ext}`;
    await ctx.blobs.put(key, bytes, { contentType });
    const db = ctx.db<typeof schema>();
    await db.update(schema.users).set({ avatarBlobKey: key })
      .where(eq(schema.users.id, userId));
  } catch { /* الصورة اختيارية */ }
}

const DEFAULT_SETTINGS: Record<string, string> = {
  storeName: "العربي للمفروشات",
  slogan: "فخامة وجودة بأسعار جملة الجملة",
  address: "صنعاء — شارع 16، القبة الخضراء، الموازي لشارع هايل",
  phone: "773656408",
  whatsapp: "967778090949",
  hours: "السبت–الأربعاء: ٩ صباحًا – ١١ مساءً\nالخميس: ٩ صباحًا – ١٠ مساءً\nالجمعة: ٣ عصرًا – ١٠ مساءً",
  facebook: "https://www.facebook.com/people/العربي-للمفروشات/100083827470988/",
  adsFrequency: "rarely",
  mapQuery: "العربي للمفروشات، شارع 16، القبة الخضراء، صنعاء، اليمن",
  faq: "",
  // Exact store pin supplied by the owner from inside the shop (14 Dec 2026);
  // the admin pin picker can still adjust it later.
  mapLat: "15.347926",
  mapLng: "44.181286",
  mapPinExact: "1",
  about:
    "محل العربي للمفروشات في صنعاء — وجهتك للمجالس العربية والقطنية والمغربية ومجالس الوجهين، الكنب والانتريهات والستائر، بفخامة وجودة وبأسعار جملة الجملة. تفضّل بزيارتنا في المحل أو تواصل معنا واتساب وسنخدمك بكل سرور.",
};

const SEED_CATEGORIES: { name: string; description: string; imageAsset: string; products: { name: string; description: string; featured?: boolean }[] }[] = [
  {
    name: "مجالس عربية", description: "مجالس ضيافة فاخرة بتفصيل حسب مقاس مجلسك", imageAsset: "majlis1",
    products: [
      { name: "مجلس عربي فاخر — تفصيل حسب الطلب", description: "تفصيل كامل حسب مقاس المجلس، مع اختيار القماش واللون والزخرفة بما يناسب ذوقك. تواصل معنا للمعاينة والتفاصيل.", featured: true },
      { name: "مجلس عربي كلاسيكي بإطار ذهبي", description: "تصميم كلاسيكي مهيب للضيافة، خامات متينة وتشطيب دقيق. الألوان والمقاسات حسب الطلب." },
    ],
  },
  {
    name: "مجالس قطنية", description: "راحة يومية بخامات قطنية عملية", imageAsset: "majlis2",
    products: [
      { name: "مجلس قطني مريح للعائلة", description: "جلسة قطنية مريحة للاستخدام اليومي، متوفرة بألوان متعددة ومقاسات حسب الطلب.", featured: true },
      { name: "مجلس قطني عملي سهل التنظيف", description: "خامة عملية تتحمل الاستخدام اليومي، مع إمكانية اختيار اللون المناسب لمنزلك." },
    ],
  },
  {
    name: "مجالس مغربي", description: "لمسة مغربية أصيلة بألوان ونقوش مميزة", imageAsset: "moroccan1",
    products: [
      { name: "مجلس مغربي بنقوش تقليدية", description: "نقوش وألوان مغربية أصيلة تضفي دفئًا وتميزًا على مجلسك. التفصيل حسب المقاس.", featured: true },
      { name: "جلسة مغربية أرضية ملونة", description: "جلسة أرضية مريحة بأقمشة مزخرفة، مناسبة للمجالس والزوايا الدافئة." },
    ],
  },
  {
    name: "مجالس وجهين", description: "مجالس وجهين بتفصيل حسب مقاس مجلسك واختيار القماش واللون", imageAsset: "majlis1",
    products: [
      { name: "مجلس وجهين — تفصيل حسب الطلب", description: "مجلس وجهين يُفصَّل حسب مقاس مجلسك، مع اختيار القماش واللون بما يناسب ذوقك. تواصل معنا للمعاينة والتفاصيل.", featured: true },
      { name: "مجلس وجهين بألوان متعددة", description: "تشكيلة ألوان وأقمشة تناسب كل المجالس، والمقاسات حسب الطلب." },
    ],
  },
  {
    name: "كنب", description: "أطقم كنب عصرية وكلاسيكية لغرف المعيشة", imageAsset: "sofa2",
    products: [
      { name: "طقم كنب فاخر لغرفة المعيشة", description: "طقم كنب أنيق بخامات راقية وتفاصيل ذهبية، متوفر بعدة ألوان. تواصل معنا للمعاينة.", featured: true },
      { name: "كنبة ثلاثية مريحة", description: "كنبة واسعة ومريحة للعائلة، قماش متين وتشطيب نظيف." },
    ],
  },
  {
    name: "انتريهات", description: "انتريهات استقبال تليق بضيوفك", imageAsset: "sofa1",
    products: [
      { name: "انتريه استقبال كلاسيكي", description: "انتريه مهيب لاستقبال الضيوف بتصميم كلاسيكي وخامات فاخرة.", featured: true },
      { name: "انتريه عصري بخطوط ناعمة", description: "تصميم عصري هادئ يناسب غرف الاستقبال والمعيشة، بألوان متعددة." },
    ],
  },
  {
    name: "ستائر", description: "ستائر تفصيل وتركيب بأقمشة راقية", imageAsset: "curtains1",
    products: [
      { name: "ستائر فاخرة — تفصيل وتركيب", description: "تفصيل ستائر حسب مقاس النافذة مع التركيب، أقمشة شيفون ومخمل وتعتيم حسب اختيارك.", featured: true },
      { name: "ستارة شيفون خفيفة مع طبقة تعتيم", description: "طبقتان لخصوصية وإضاءة متوازنة، ألوان هادئة تناسب كل الغرف." },
    ],
  },
];

async function ensureSeed(db: ReturnType<Ctx["db"]>) {
  const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, "seeded"));
  if (existing.length > 0) return;
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.insert(schema.settings).values({ key, value }).onConflictDoNothing();
  }
  let order = 0;
  for (const cat of SEED_CATEGORIES) {
    const [inserted] = await db
      .insert(schema.categories)
      .values({ name: cat.name, description: cat.description, imageAsset: cat.imageAsset, sortOrder: order++ })
      .returning();
    if (!inserted) continue;
    for (const p of cat.products) {
      await db.insert(schema.products).values({
        name: p.name,
        categoryId: inserted.id,
        description: p.description,
        price: null,
        imageAsset: cat.imageAsset,
        featured: p.featured ? 1 : 0,
        available: 1,
      });
    }
  }
  await db.insert(schema.settings).values({ key: "seeded", value: "1" }).onConflictDoNothing();
}

/* ---------- shared schemas ---------- */

const userSchema = z.object({
  id: z.number(), name: z.string(), identifier: z.string(),
  role: z.enum(["admin", "user"]), phone: z.string(), region: z.string(), createdAt: z.string(),
  banned: z.boolean(), avatarUrl: z.string().nullable(),
});
const authorSchema = z.object({
  id: z.number(), name: z.string(), role: z.enum(["admin", "user"]),
  avatarUrl: z.string().nullable(),
});
const productSchema = z.object({
  id: z.number(), name: z.string(), categoryId: z.number().nullable(),
  description: z.string(), price: z.number().nullable(), currency: z.string(), showPrice: z.boolean(),
  imageAsset: z.string().nullable(), imageUrl: z.string().nullable(), imageBlobKey: z.string().nullable(),
  videoUrl: z.string().nullable(), videoBlobKey: z.string().nullable(),
  featured: z.boolean(), available: z.boolean(), createdAt: z.string(),
  ratingAvg: z.number(), ratingCount: z.number(),
  // «جديد» عند هذا المستخدم تحديدًا: لم يفتحه بعد
  isNewForMe: z.boolean(),
});
const categorySchema = z.object({
  id: z.number(), name: z.string(), description: z.string(),
  imageAsset: z.string().nullable(), imageUrl: z.string().nullable(), imageBlobKey: z.string().nullable(),
  sortOrder: z.number(), productCount: z.number(),
  // كم عنصرًا «جديدًا» داخل القسم لم يفتحه هذا المستخدم بعد
  // (منتجات القسم + منشوراته) — علامة «جديد» على بطاقة القسم وشريحته
  newCount: z.number(),
});
const offerSchema = z.object({
  id: z.number(), title: z.string(), body: z.string(),
  imageUrl: z.string().nullable(), imageBlobKey: z.string().nullable(),
  videoUrl: z.string().nullable(), videoBlobKey: z.string().nullable(),
  priceNote: z.string(), price: z.number().nullable(), currency: z.string(), showPrice: z.boolean(), startsAt: z.string(), endsAt: z.string(), pinned: z.boolean(),
  active: z.boolean(), sortOrder: z.number(), createdAt: z.string(),
  isNewForMe: z.boolean(),
});
async function offerOut(ctx: Ctx, o: typeof schema.offers.$inferSelect): Promise<z.infer<typeof offerSchema>> {
  let imageUrl: string | null = null;
  let videoUrl: string | null = null;
  if (o.imageBlobKey) { try { imageUrl = await ctx.blobs.getUrl(o.imageBlobKey); } catch { imageUrl = null; } }
  if (o.videoBlobKey) { try { videoUrl = await ctx.blobs.getUrl(o.videoBlobKey); } catch { videoUrl = null; } }
  return {
    id: o.id, title: o.title, body: o.body, imageUrl, imageBlobKey: o.imageBlobKey,
    videoUrl, videoBlobKey: o.videoBlobKey, priceNote: o.priceNote, price: o.price, currency: o.currency, showPrice: o.showPrice === 1,
    startsAt: o.startsAt, endsAt: o.endsAt, pinned: o.pinned === 1,
    active: o.active === 1, sortOrder: o.sortOrder, createdAt: o.createdAt.toISOString(),
    isNewForMe: false,
  };
}
function offerVisible(o: typeof schema.offers.$inferSelect): boolean {
  if (o.active !== 1) return false;
  const today = new Date().toISOString().slice(0, 10);
  if (o.startsAt && o.startsAt > today) return false;
  if (o.endsAt && o.endsAt < today) return false;
  return true;
}
const videoAdSchema = z.object({
  id: z.number(), title: z.string(), videoUrl: z.string().nullable(),
  videoBlobKey: z.string().nullable(), externalUrl: z.string(),
  ctaLabel: z.string(), ctaUrl: z.string(), active: z.boolean(),
  sortOrder: z.number(), createdAt: z.string(),
});
async function videoAdOut(ctx: Ctx, a: typeof schema.videoAds.$inferSelect): Promise<z.infer<typeof videoAdSchema>> {
  let videoUrl: string | null = a.videoUrl || null;
  if (a.videoBlobKey) {
    try { videoUrl = await ctx.blobs.getUrl(a.videoBlobKey); } catch { videoUrl = a.videoUrl || null; }
  }
  return {
    id: a.id, title: a.title, videoUrl, videoBlobKey: a.videoBlobKey,
    externalUrl: a.videoUrl, ctaLabel: a.ctaLabel, ctaUrl: a.ctaUrl,
    active: a.active === 1, sortOrder: a.sortOrder, createdAt: a.createdAt.toISOString(),
  };
}
const orderStatusSchema = z.enum(["review", "contacted", "completed", "cancelled"]);
const inquirySchema = z.object({
  id: z.number(), productName: z.string(), customerName: z.string(),
  customerPhone: z.string(), region: z.string(), message: z.string(),
  status: orderStatusSchema, orderNumber: z.string().nullable(), createdAt: z.string(),
});
const bookingSchema = z.object({
  id: z.number(), customerName: z.string(), customerPhone: z.string(), region: z.string(),
  visitDate: z.string(), visitTime: z.string(), interest: z.string(),
  note: z.string(), status: z.enum(["new", "confirmed", "cancelled", "done"]),
  orderNumber: z.string().nullable(), createdAt: z.string(),
});
const orderSchema = z.object({
  id: z.number(), orderNumber: z.string(),
  kind: z.enum(["product", "curtain", "booking"]),
  customerName: z.string(), customerPhone: z.string(),
  title: z.string(), details: z.string(), priceText: z.string(),
  status: orderStatusSchema, createdAt: z.string(),
});
type OrderRow = typeof schema.orders.$inferSelect;
function orderOut(o: OrderRow): z.infer<typeof orderSchema> {
  return {
    id: o.id, orderNumber: o.orderNumber, kind: o.kind,
    customerName: o.customerName, customerPhone: o.customerPhone,
    title: o.title, details: o.details, priceText: o.priceText,
    status: o.status, createdAt: o.createdAt.toISOString(),
  };
}
// Sequential persisted order number: RAF-0001, RAF-0002, … (RAF from the store logo)
async function createOrder(db: ReturnType<Ctx["db"]>, values: {
  kind: "product" | "curtain" | "booking";
  refKind: "inquiry" | "booking"; refId: number | null;
  userId: number | null; customerName: string; customerPhone: string;
  title: string; details: string; priceText: string;
}): Promise<OrderRow> {
  const [row] = await db.insert(schema.orders)
    .values({ ...values, orderNumber: `RAF-TMP-${randomHex(8)}`, status: "review" }).returning();
  if (!row) throw new Error("تعذر إنشاء رقم الطلب");
  const orderNumber = `RAF-${String(row.id).padStart(4, "0")}`;
  const [updated] = await db.update(schema.orders)
    .set({ orderNumber, updatedAt: new Date() }).where(eq(schema.orders.id, row.id)).returning();
  return updated ?? { ...row, orderNumber };
}
const gallerySchema = z.object({
  id: z.number(), imageUrl: z.string().nullable(), imageBlobKey: z.string(),
  caption: z.string(), sortOrder: z.number(), createdAt: z.string(),
});
async function galleryOut(ctx: Ctx, g: typeof schema.galleryPhotos.$inferSelect): Promise<z.infer<typeof gallerySchema>> {
  let imageUrl: string | null = null;
  try { imageUrl = await ctx.blobs.getUrl(g.imageBlobKey); } catch { imageUrl = null; }
  return { id: g.id, imageUrl, imageBlobKey: g.imageBlobKey, caption: g.caption, sortOrder: g.sortOrder, createdAt: g.createdAt.toISOString() };
}
const ratingSummarySchema = z.object({
  targetType: z.enum(["product", "post", "gallery", "offer"]), targetId: z.number(),
  avg: z.number(), count: z.number(), mine: z.number().nullable(), myReview: z.string(),
});
const reviewSchema = z.object({
  id: z.number(), targetType: z.enum(["product", "post", "gallery", "offer"]), targetId: z.number(),
  stars: z.number(), review: z.string(), hidden: z.boolean(), createdAt: z.string(),
  author: authorSchema,
});
function summarizeRatings(rows: (typeof schema.ratings.$inferSelect)[], meId: number | null) {
  const map = new Map<string, { targetType: "product" | "post" | "gallery" | "offer"; targetId: number; sum: number; count: number; mine: number | null; myReview: string }>();
  for (const r of rows) {
    if (r.hidden === 1) continue;
    const key = `${r.targetType}:${r.targetId}`;
    const e = map.get(key) ?? { targetType: r.targetType, targetId: r.targetId, sum: 0, count: 0, mine: null, myReview: "" };
    e.sum += r.stars; e.count += 1;
    if (meId != null && r.userId === meId) { e.mine = r.stars; e.myReview = r.review; }
    map.set(key, e);
  }
  return [...map.values()].map((e) => ({
    targetType: e.targetType, targetId: e.targetId,
    avg: e.count ? Math.round((e.sum / e.count) * 10) / 10 : 0,
    count: e.count, mine: e.mine, myReview: e.myReview,
  }));
}
const okSchema = z.object({ ok: z.literal(true) });

function pubUser(u: typeof schema.users.$inferSelect, avatarUrl: string | null = null): z.infer<typeof userSchema> {
  return {
    id: u.id, name: u.name, identifier: u.identifier, role: u.role, phone: u.phone,
    region: u.region,
    createdAt: u.createdAt.toISOString(), banned: u.banned === 1, avatarUrl,
  };
}

/* المدينة / المنطقة: يكتبها المستخدم بنفسه (اختيارية دائمًا) — تُنظَّف
   المسافات الزائدة فقط، ولا تُخترع أبدًا. إن كتبها في طلب أو حجز ولم تكن
   في ملفه، تُحفظ في ملفه أيضًا حتى تظهر في تحليلات المناطق. */
function cleanRegion(raw: string | undefined | null): string {
  return (raw ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
}
async function captureRegion(
  db: ReturnType<Ctx["db"]>,
  me: typeof schema.users.$inferSelect,
  raw: string | undefined,
): Promise<string> {
  const region = cleanRegion(raw);
  if (region && !me.region.trim()) {
    await db.update(schema.users).set({ region }).where(eq(schema.users.id, me.id));
  }
  return region || me.region;
}

/* علامة «جديد» لكل مستخدم على حدة: تبقى على المنتج/المنشور/العرض حتى
   يفتحه هذا المستخدم بنفسه، ثم تزول عنده وحده وتبقى عند غيره.
   ما نُشر بعد تسجيل المستخدم يبقى «جديدًا» عنده حتى يفتحه مهما طال،
   وما نُشر قبله يُعدّ جديدًا إن كان من آخر ٣٠ يومًا (حتى لا يغرق
   المستخدم الجديد بعلامات على كل المحل). المدير لا يرى العلامة لأنه الناشر. */
const NEW_WINDOW_MS = 30 * 24 * 3600 * 1000;
function isNewCandidate(createdAt: Date, user: typeof schema.users.$inferSelect): boolean {
  return createdAt.getTime() >= user.createdAt.getTime()
    || Date.now() - createdAt.getTime() < NEW_WINDOW_MS;
}
async function unseenSets(db: ReturnType<Ctx["db"]>, me: typeof schema.users.$inferSelect) {
  const empty = {
    productIds: new Set<number>(), offerIds: new Set<number>(),
    postIds: new Set<number>(), count: 0,
  };
  if (me.role === "admin") return empty;
  const seenRows = await db.select().from(schema.seenItems)
    .where(eq(schema.seenItems.userId, me.id));
  const seen = new Set(seenRows.map((s) => `${s.itemType}:${s.itemId}`));
  const prods = await db.select().from(schema.products);
  const offers = await db.select().from(schema.offers);
  const posts = await db.select().from(schema.posts);
  const productIds = new Set(prods
    .filter((p) => isNewCandidate(p.createdAt, me) && !seen.has(`product:${p.id}`))
    .map((p) => p.id));
  const offerIds = new Set(offers
    .filter((o) => offerVisible(o) && isNewCandidate(o.createdAt, me) && !seen.has(`offer:${o.id}`))
    .map((o) => o.id));
  const postIds = new Set(posts
    .filter((po) => po.hidden === 0 && isNewCandidate(po.createdAt, me) && !seen.has(`post:${po.id}`))
    .map((po) => po.id));
  return {
    productIds, offerIds, postIds,
    count: productIds.size + offerIds.size + postIds.size,
  };
}

async function avatarUrlOf(ctx: Ctx, u: typeof schema.users.$inferSelect | undefined): Promise<string | null> {
  if (!u?.avatarBlobKey) return null;
  try { return await ctx.blobs.getUrl(u.avatarBlobKey); } catch { return null; }
}

async function pubUserFull(ctx: Ctx, u: typeof schema.users.$inferSelect) {
  return pubUser(u, await avatarUrlOf(ctx, u));
}

async function productOut(ctx: Ctx, p: typeof schema.products.$inferSelect): Promise<z.infer<typeof productSchema>> {
  let imageUrl: string | null = null;
  if (p.imageBlobKey) {
    try { imageUrl = await ctx.blobs.getUrl(p.imageBlobKey); } catch { imageUrl = null; }
  }
  let videoUrl: string | null = null;
  if (p.videoBlobKey) {
    try { videoUrl = await ctx.blobs.getUrl(p.videoBlobKey); } catch { videoUrl = null; }
  }
  return {
    id: p.id, name: p.name, categoryId: p.categoryId, description: p.description,
    price: p.price, currency: p.currency, showPrice: p.showPrice === 1, imageAsset: p.imageAsset, imageUrl, imageBlobKey: p.imageBlobKey,
    videoUrl, videoBlobKey: p.videoBlobKey,
    featured: p.featured === 1, available: p.available === 1, createdAt: p.createdAt.toISOString(),
    ratingAvg: 0, ratingCount: 0, isNewForMe: false,
  };
}

const tokenField = z.string().min(1).max(200);

/* ---------- تحليلات المدير المترابطة ----------
   كل تفاعل مرتبط بصاحبه ووقته وهدفه ومنطقته: من تفاعل، ومتى، وبماذا،
   ومن أي منطقة. تُحسب كلها من الجداول الحقيقية في adminOverview. */
const analyticsTargetType = z.enum(["product", "post", "offer", "gallery", "comment", "order", "booking", "store"]);
const analyticsEventSchema = z.object({
  id: z.string(),
  type: z.enum(["reaction", "comment", "reply", "rating", "favorite", "follow", "order", "inquiry", "booking"]),
  userId: z.number(), userName: z.string(), userRole: z.enum(["admin", "user"]),
  avatarUrl: z.string().nullable(), region: z.string(),
  action: z.string(), detail: z.string(),
  targetType: analyticsTargetType, targetId: z.number(), targetLabel: z.string(),
  at: z.string(),
});
const analyticsSchema = z.object({
  interactionsTotal: z.number(),
  feed: z.array(analyticsEventSchema),
  feedCounts: z.object({
    reaction: z.number(), comment: z.number(), rating: z.number(),
    favorite: z.number(), follow: z.number(), order: z.number(),
  }),
  topUsers: z.array(z.object({
    userId: z.number(), name: z.string(), role: z.enum(["admin", "user"]),
    avatarUrl: z.string().nullable(), region: z.string(), total: z.number(),
    reactions: z.number(), comments: z.number(), ratings: z.number(),
    favorites: z.number(), orders: z.number(), lastAt: z.string(),
  })),
  topContent: z.array(z.object({
    targetType: z.enum(["product", "post", "offer", "gallery"]),
    targetId: z.number(), label: z.string(), total: z.number(),
    reactions: z.number(), comments: z.number(), ratings: z.number(),
    favorites: z.number(), ratingAvg: z.number(),
  })),
  likesByTarget: z.array(z.object({
    targetType: analyticsTargetType, targetId: z.number(), label: z.string(),
    total: z.number(),
    kinds: z.array(z.object({ kind: z.string(), count: z.number() })),
    likers: z.array(z.object({
      userId: z.number(), name: z.string(), avatarUrl: z.string().nullable(),
      region: z.string(), kind: z.string(), at: z.string(),
    })),
  })),
  commentsOverview: z.array(z.object({
    id: z.number(), body: z.string(), hidden: z.boolean(), isReply: z.boolean(),
    userId: z.number(), userName: z.string(), avatarUrl: z.string().nullable(),
    region: z.string(),
    targetType: z.enum(["product", "post", "offer"]), targetId: z.number(),
    targetLabel: z.string(), at: z.string(),
  })),
  regions: z.array(z.object({
    region: z.string(), followers: z.number(),
    interactors: z.number(), interactions: z.number(),
  })),
  regionCoverage: z.object({
    usersWithRegion: z.number(), usersTotal: z.number(),
    followersWithRegion: z.number(), followersTotal: z.number(),
  }),
  byDay14: z.array(z.object({ date: z.string(), count: z.number() })),
  byHour: z.array(z.object({ hour: z.number(), count: z.number() })),
  peakHour: z.object({ hour: z.number(), count: z.number() }).nullable(),
});
type AnalyticsEvent = z.infer<typeof analyticsEventSchema>;

/* ---------- actions ---------- */

export const Actions = {
  /* لا يوجد زائر: التصفح للمستخدم المسجّل والمدير فقط. هذا الإجراء العام
     الوحيد، ويعيد هوية المحل الأساسية فقط لشاشة الدخول — بلا أي محتوى. */
  getEntry: defineAction({
    description: "Public entry identity only (store name, slogan, whether an admin exists) for the login screen; no store content.",
    request: z.object({}),
    response: z.object({
      storeName: z.string(), slogan: z.string(), hasAdmin: z.boolean(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const rows = await db.select().from(schema.settings);
      const get = (key: string) => rows.find((r) => r.key === key)?.value ?? DEFAULT_SETTINGS[key] ?? "";
      const admins = await db.select().from(schema.users).where(eq(schema.users.role, "admin"));
      return { storeName: get("storeName"), slogan: get("slogan"), hasAdmin: admins.length > 0 };
    },
  }),

  getStorefront: defineAction({
    description: "Loads the whole storefront for a signed-in user or admin: settings, categories, products, offers, current user and favorites. Requires a valid session.",
    request: z.object({ token: tokenField }),
    response: z.object({
      settings: z.record(z.string(), z.string()),
      categories: z.array(categorySchema),
      products: z.array(productSchema),
      offers: z.array(offerSchema),
      me: userSchema.nullable(),
      favoriteIds: z.array(z.number()),
      hasAdmin: z.boolean(),
      videoAds: z.array(videoAdSchema),
      gallery: z.array(gallerySchema),
      ratings: z.array(ratingSummarySchema),
      myOrders: z.array(orderSchema),
      followersCount: z.number(),
      following: z.boolean(),
      // عدد العناصر «الجديدة» التي لم يفتحها هذا المستخدم بعد
      unseenCount: z.number(),
      // إعفاء المدير من روادع حفظ الصور يقرره الخادم من دور الجلسة
      // (لا علامة مائية على الصور لأحد)
      adminExempt: z.boolean(),
    }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const [unseen, settingRows, cats, prods, postRowsForCats, offerRows, favs, admins, adRowsAll, galleryRows, ratingRows, myOrderRows, followRows] =
        await Promise.all([
          unseenSets(db, me),
          db.select().from(schema.settings),
          db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder), asc(schema.categories.id)),
          db.select().from(schema.products).orderBy(desc(schema.products.featured), desc(schema.products.id)),
          db.select({ id: schema.posts.id, categoryId: schema.posts.categoryId }).from(schema.posts),
          db.select().from(schema.offers).orderBy(asc(schema.offers.sortOrder), desc(schema.offers.id)),
          db.select().from(schema.favorites).where(eq(schema.favorites.userId, me.id)),
          db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.role, "admin")),
          db.select().from(schema.videoAds).orderBy(asc(schema.videoAds.sortOrder), desc(schema.videoAds.id)),
          db.select().from(schema.galleryPhotos).orderBy(asc(schema.galleryPhotos.sortOrder), desc(schema.galleryPhotos.id)),
          db.select().from(schema.ratings),
          db.select().from(schema.orders).where(eq(schema.orders.userId, me.id)).orderBy(desc(schema.orders.id)).limit(50),
          db.select({ userId: schema.follows.userId }).from(schema.follows),
        ]);
      const settings: Record<string, string> = { ...DEFAULT_SETTINGS };
      // مفاتيح داخلية لا تصل الواجهة أبدًا (خصوصًا مفتاح VAPID الخاص)
      const INTERNAL_SETTING_KEYS = new Set([
        "seeded", "media_seeded", "vapid_public_key", "vapid_private_key",
      ]);
      for (const row of settingRows) {
        if (!INTERNAL_SETTING_KEYS.has(row.key)) settings[row.key] = row.value;
      }
      // The first seeded pin (15.354, 44.1975) sat too far east of شارع هايل;
      // until the admin saves an exact pin, serve the corrected area pin.
      if (settings.mapPinExact !== "1"
        && Number(settings.mapLat) === 15.354 && Number(settings.mapLng) === 44.1975) {
        settings.mapLat = DEFAULT_SETTINGS.mapLat ?? "15.347926";
        settings.mapLng = DEFAULT_SETTINGS.mapLng ?? "44.181286";
      }
      const favoriteIds = favs.map((f) => f.productId);
      const adRows = adRowsAll.filter((a) => a.active === 1);
      return {
        settings,
        categories: await Promise.all(cats.map(async (c) => {
          let imageUrl: string | null = null;
          if (c.imageBlobKey) { try { imageUrl = await ctx.blobs.getUrl(c.imageBlobKey); } catch { imageUrl = null; } }
          return {
            id: c.id, name: c.name, description: c.description,
            // المحل لا يبيع غرف نوم: أي صورة جاهزة قديمة لها لا تُعرض
            imageAsset: c.imageAsset === "bedroom1" ? null : c.imageAsset,
            imageUrl, imageBlobKey: c.imageBlobKey,
            sortOrder: c.sortOrder, productCount: prods.filter((p) => p.categoryId === c.id).length,
            newCount:
              prods.filter((p) => p.categoryId === c.id && unseen.productIds.has(p.id)).length
              + postRowsForCats.filter((po) => po.categoryId === c.id && unseen.postIds.has(po.id)).length,
          };
        })),
        products: await (async () => {
          const summaries = summarizeRatings(ratingRows, me.id);
          const byProduct = new Map(summaries.filter((r) => r.targetType === "product").map((r) => [r.targetId, r]));
          const outs = await Promise.all(prods.map((p) => productOut(ctx, p)));
          return outs.map((o) => ({
            ...o,
            ratingAvg: byProduct.get(o.id)?.avg ?? 0,
            ratingCount: byProduct.get(o.id)?.count ?? 0,
            isNewForMe: unseen.productIds.has(o.id),
          }));
        })(),
        offers: await Promise.all(offerRows.filter(offerVisible)
          .sort((a, b) => b.pinned - a.pinned || a.sortOrder - b.sortOrder || b.id - a.id)
          .map(async (o) => ({ ...(await offerOut(ctx, o)), isNewForMe: unseen.offerIds.has(o.id) }))),
        me: await pubUserFull(ctx, me),
        favoriteIds,
        hasAdmin: admins.length > 0,
        videoAds: await Promise.all(adRows.map((a) => videoAdOut(ctx, a))),
        gallery: await Promise.all(galleryRows.map((g) => galleryOut(ctx, g))),
        ratings: summarizeRatings(ratingRows, me.id),
        myOrders: myOrderRows.map(orderOut),
        followersCount: followRows.length,
        following: followRows.some((f) => f.userId === me.id),
        unseenCount: unseen.count,
        adminExempt: me.role === "admin",
      };
    },
  }),

  register: defineAction({
    description: "Registers a new account; the very first account becomes admin with all permissions.",
    request: z.object({
      name: z.string().trim().min(2, "اكتب الاسم").max(80),
      identifier: z.string().trim().min(3, "اكتب رقم الهاتف أو البريد").max(120),
      password: z.string().min(6, "كلمة المرور ٦ أحرف على الأقل").max(100),
      // phone mirrors the identifier when it is a phone number; keep the cap
      // as wide as identifier so a long email can never fail validation here.
      phone: z.string().trim().max(120).default(""),
      // المدينة / المنطقة اختيارية — لتحليلات المدير فقط
      region: z.string().trim().max(80).default(""),
    }),
    response: z.object({ token: z.string(), user: userSchema, isFirstAdmin: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const identifier = normalizeIdentifier(args.identifier);
      const [existing] = await db.select().from(schema.users).where(eq(schema.users.identifier, identifier));
      if (existing) throw new Error("هذا الرقم أو البريد مسجل من قبل — سجّل الدخول");
      const all = await db.select().from(schema.users);
      const isFirstAdmin = all.length === 0;
      const salt = randomHex(16);
      const [user] = await db.insert(schema.users).values({
        name: args.name.trim(), identifier,
        passwordHash: await hashPassword(args.password, salt), salt,
        role: isFirstAdmin ? "admin" : "user",
        phone: identifier.includes("@") ? "" : normalizeIdentifier(args.phone) || identifier,
        region: cleanRegion(args.region),
      }).returning();
      if (!user) throw new Error("تعذر إنشاء الحساب");
      await ensureFollowing(db, user.id);
      const token = await makeSession(ctx, user.id);
      if (!isFirstAdmin) await notifyAdmins(db, "user", `مستخدم جديد سجّل في المتجر: ${user.name}`);
      ctx.invalidateQueries();
      return { token, user: await pubUserFull(ctx, user), isFirstAdmin };
    },
  }),

  login: defineAction({
    description: "Logs in with phone/email identifier and password.",
    request: z.object({
      identifier: z.string().trim().min(1).max(120),
      password: z.string().min(1).max(100),
    }),
    response: z.object({ token: z.string(), user: userSchema }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [user] = await db.select().from(schema.users)
        .where(eq(schema.users.identifier, normalizeIdentifier(args.identifier)));
      if (!user) throw new Error("لا يوجد حساب بهذا الرقم أو البريد");
      const hash = await hashPassword(args.password, user.salt);
      if (hash !== user.passwordHash) throw new Error("كلمة المرور غير صحيحة");
      if (user.banned === 1) throw new Error("تم حظر حسابك من إدارة المتجر. للاستفسار تواصل معنا عبر واتساب");
      await ensureFollowing(db, user.id);
      const token = await makeSession(ctx, user.id);
      ctx.invalidateQueries();
      return { token, user: await pubUserFull(ctx, user) };
    },
  }),

  googleLogin: defineAction({
    description: "Signs in or registers with a verified Google ID token; links to an existing account with the same verified email and keeps its role.",
    request: z.object({
      credential: z.string().trim().min(10).max(8192),
    }),
    response: z.object({
      token: z.string(), user: userSchema,
      isNew: z.boolean(), isFirstAdmin: z.boolean(),
    }),
    async handler(ctx, args) {
      const profile = await verifyGoogleIdToken(args.credential);
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      // الهوية الثابتة أولًا (sub)، ثم البريد الموثّق لربط حساب موجود —
      // صاحب المحل الأدمن يدخل بجوجل ويحتفظ بصلاحياته كاملة.
      let [user] = await db.select().from(schema.users)
        .where(eq(schema.users.googleSub, profile.sub));
      if (!user) {
        const [byEmail] = await db.select().from(schema.users)
          .where(eq(schema.users.identifier, normalizeIdentifier(profile.email)));
        if (byEmail) {
          if (byEmail.googleSub && byEmail.googleSub !== profile.sub) {
            throw new Error("هذا البريد مرتبط بحساب جوجل آخر — سجّل برقم الهاتف أو البريد وكلمة المرور");
          }
          const [linked] = await db.update(schema.users)
            .set({ googleSub: profile.sub })
            .where(eq(schema.users.id, byEmail.id)).returning();
          user = linked ?? byEmail;
        }
      }
      let isNew = false;
      let isFirstAdmin = false;
      if (!user) {
        const all = await db.select().from(schema.users);
        isFirstAdmin = all.length === 0;
        const salt = randomHex(16);
        const [created] = await db.insert(schema.users).values({
          name: (profile.name || profile.email.split("@")[0] || "عميل").slice(0, 80),
          identifier: normalizeIdentifier(profile.email),
          // حساب جوجل بلا كلمة مرور معروفة — الدخول بجوجل فقط
          passwordHash: await hashPassword(randomHex(32), salt), salt,
          role: isFirstAdmin ? "admin" : "user",
          phone: "",
          googleSub: profile.sub,
        }).returning();
        if (!created) throw new Error("تعذر إنشاء حسابك عبر جوجل — حاول مرة أخرى");
        user = created;
        isNew = true;
      }
      if (user.banned === 1) {
        throw new Error("تم حظر حسابك من إدارة المتجر. للاستفسار تواصل معنا عبر واتساب");
      }
      if (!user.avatarBlobKey && profile.picture) {
        await importGoogleAvatar(ctx, user.id, profile.picture);
        const [fresh] = await db.select().from(schema.users)
          .where(eq(schema.users.id, user.id));
        if (fresh) user = fresh;
      }
      await ensureFollowing(db, user.id);
      const token = await makeSession(ctx, user.id);
      if (isNew && !isFirstAdmin) {
        await notifyAdmins(db, "user", `مستخدم جديد سجّل عبر جوجل في المتجر: ${user.name}`);
      }
      ctx.invalidateQueries();
      return { token, user: await pubUserFull(ctx, user), isNew, isFirstAdmin };
    },
  }),

  logout: defineAction({
    description: "Logs out the current session.",
    request: z.object({ token: tokenField }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, await sha256Hex(args.token)));
      return { ok: true };
    },
  }),

  updateProfile: defineAction({
    description: "Updates the signed-in user's name, phone and optional city/region.",
    request: z.object({
      token: tokenField,
      name: z.string().trim().min(2, "اكتب الاسم").max(80),
      phone: z.string().trim().max(30),
      region: z.string().trim().max(80).default(""),
    }),
    response: z.object({ user: userSchema }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [user] = await db.update(schema.users)
        .set({ name: args.name.trim(), phone: args.phone.trim(), region: cleanRegion(args.region) })
        .where(eq(schema.users.id, me.id)).returning();
      if (!user) throw new Error("تعذر حفظ الملف الشخصي");
      ctx.invalidateQueries();
      return { user: await pubUserFull(ctx, user) };
    },
  }),

  changePassword: defineAction({
    description: "Changes the signed-in user's password after verifying the current one.",
    request: z.object({
      token: tokenField,
      current: z.string().min(1).max(100),
      next: z.string().min(6, "كلمة المرور الجديدة ٦ أحرف على الأقل").max(100),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      const me = await requireUser(ctx, args.token);
      if ((await hashPassword(args.current, me.salt)) !== me.passwordHash) {
        throw new Error("كلمة المرور الحالية غير صحيحة");
      }
      const salt = randomHex(16);
      const db = ctx.db<typeof schema>();
      await db.update(schema.users)
        .set({ salt, passwordHash: await hashPassword(args.next, salt) })
        .where(eq(schema.users.id, me.id));
      return { ok: true };
    },
  }),

  toggleFavorite: defineAction({
    description: "Adds or removes a product from the signed-in user's favorites.",
    request: z.object({ token: tokenField, productId: z.number().int().positive() }),
    response: z.object({ favoriteIds: z.array(z.number()) }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const favs = await db.select().from(schema.favorites).where(eq(schema.favorites.userId, me.id));
      const existing = favs.find((f) => f.productId === args.productId);
      if (existing) {
        await db.delete(schema.favorites).where(eq(schema.favorites.id, existing.id));
      } else {
        await db.insert(schema.favorites).values({ userId: me.id, productId: args.productId });
      }
      const after = await db.select().from(schema.favorites).where(eq(schema.favorites.userId, me.id));
      ctx.invalidateQueries();
      return { favoriteIds: after.map((f) => f.productId) };
    },
  }),

  markSeen: defineAction({
    description: "Marks a product, post or offer as opened by the signed-in user, clearing its «جديد» badge for that user only; returns their remaining unseen count.",
    request: z.object({
      token: tokenField,
      itemType: z.enum(["product", "post", "offer"]),
      itemId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true), unseenCount: z.number() }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.insert(schema.seenItems)
        .values({ userId: me.id, itemType: args.itemType, itemId: args.itemId })
        .onConflictDoNothing();
      const unseen = await unseenSets(db, me);
      ctx.invalidateQueries();
      return { ok: true as const, unseenCount: unseen.count };
    },
  }),

  createInquiry: defineAction({
    description: "Saves a customer order/inquiry for the admin to follow up.",
    request: z.object({
      token: tokenField,
      productId: z.number().int().positive().nullable().default(null),
      productName: z.string().trim().max(160).default(""),
      customerName: z.string().trim().min(2, "اكتب اسمك").max(80),
      customerPhone: z.string().trim().min(5, "اكتب رقم هاتفك").max(30),
      region: z.string().trim().max(80).default(""),
      message: z.string().trim().max(1000).default(""),
    }),
    response: z.object({ ok: z.literal(true), order: orderSchema }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token); // لا زائر — الطلب للمسجّلين فقط
      const db = ctx.db<typeof schema>();
      const region = await captureRegion(db, me, args.region);
      const [inq] = await db.insert(schema.inquiries).values({
        userId: me.id,
        productId: args.productId,
        productName: args.productName,
        customerName: args.customerName,
        customerPhone: args.customerPhone,
        region,
        message: args.message,
      }).returning();
      let priceText = "";
      if (args.productId) {
        const [prod] = await db.select().from(schema.products).where(eq(schema.products.id, args.productId));
        if (prod && prod.showPrice === 1 && prod.price && prod.price > 0) {
          priceText = `${prod.price.toLocaleString("en-US")} ${prod.currency}`;
        }
      }
      const order = await createOrder(db, {
        kind: "product", refKind: "inquiry", refId: inq?.id ?? null,
        userId: me.id, customerName: args.customerName, customerPhone: args.customerPhone,
        title: args.productName || "طلب من الموقع",
        details: [args.productName ? `المنتج: ${args.productName}` : "", region ? `المدينة / المنطقة: ${region}` : "", args.message ? `ملاحظة: ${args.message}` : ""]
          .filter(Boolean).join("\n"),
        priceText,
      });
      await notifyAdmins(db, "inquiry", `طلب جديد ${order.orderNumber} من ${args.customerName}${args.productName ? ` عن: ${args.productName}` : ""}`);
      ctx.invalidateQueries();
      return { ok: true as const, order: orderOut(order) };
    },
  }),

  /* ----- admin ----- */

  adminOverview: defineAction({
    description: "Admin only: full manager dashboard (KPIs, breakdowns, 14-day activity, attention items, suggestions) plus connected analytics (who interacted, when, with what, from which region; likes and comments detail; peak times) and all users, inquiries, offers and store counts.",
    request: z.object({ token: tokenField }),
    response: z.object({
      users: z.array(userSchema),
      followers: z.array(z.object({
        id: z.number(), name: z.string(), role: z.enum(["admin", "user"]), region: z.string(),
        avatarUrl: z.string().nullable(), joinedAt: z.string(), followedAt: z.string(),
      })),
      inquiries: z.array(inquirySchema),
      offers: z.array(offerSchema),
      videoAds: z.array(videoAdSchema),
      bookings: z.array(bookingSchema),
      gallery: z.array(gallerySchema),
      ratings: z.array(reviewSchema.extend({ targetLabel: z.string() })),
      counts: z.object({
        products: z.number(), categories: z.number(), users: z.number(), newInquiries: z.number(),
        posts: z.number(), comments: z.number(), reactions: z.number(), followers: z.number(), banned: z.number(), videoAds: z.number(), bookings: z.number(), newBookings: z.number(), gallery: z.number(), ratings: z.number(),
      }),
      moderation: z.array(z.object({
        id: z.number(), body: z.string(), hidden: z.boolean(), createdAt: z.string(),
        targetType: z.enum(["post", "product", "offer"]), targetId: z.number(), targetLabel: z.string(),
        author: authorSchema,
      })),
      /* داش بورد المدير: كل الأرقام محسوبة من بيانات المحل الحقيقية */
      dashboard: z.object({
        ordersTotal: z.number(),
        ordersByStatus: z.object({ review: z.number(), contacted: z.number(), completed: z.number(), cancelled: z.number() }),
        ordersByKind: z.object({ product: z.number(), curtain: z.number(), booking: z.number() }),
        inquiriesTotal: z.number(),
        favoritesTotal: z.number(),
        ratingsAvg: z.number(),
        ratingsVisible: z.number(),
        newUsers7d: z.number(),
        newUsers14d: z.number(),
        orders7d: z.number(),
        unansweredComments: z.number(),
        productsNoPrice: z.number(),
        productsNoImage: z.number(),
        productsNoDescription: z.number(),
        productsUnavailable: z.number(),
        productsFeatured: z.number(),
        emptyCategories: z.array(z.string()),
        activeOffers: z.number(),
        expiringOffers: z.array(z.object({ title: z.string(), endsAt: z.string() })),
        activeVideoAds: z.number(),
        lastPostAt: z.string().nullable(),
        productsByCategory: z.array(z.object({ id: z.number(), name: z.string(), count: z.number() })),
        topCategoryByOrders: z.object({ name: z.string(), count: z.number() }).nullable(),
        topRatedProduct: z.object({ id: z.number(), name: z.string(), avg: z.number(), count: z.number(), featured: z.boolean() }).nullable(),
        mostFavoritedProduct: z.object({ id: z.number(), name: z.string(), count: z.number() }).nullable(),
        activity14: z.array(z.object({ date: z.string(), orders: z.number(), users: z.number() })),
        // نمو تراكمي آخر ١٤ يومًا: مجموع المستخدمين والمتابعين حتى نهاية كل يوم
        growth14: z.array(z.object({ date: z.string(), users: z.number(), followers: z.number() })),
        // توزيع التقييمات حسب النجوم من ٥ إلى ١
        ratingsByStars: z.array(z.object({ stars: z.number(), count: z.number() })),
        // أكثر الأقسام طلبًا (كل الأقسام التي وصلتها طلبات، مرتبة تنازليًا)
        ordersByCategory: z.array(z.object({ name: z.string(), count: z.number() })),
        recentOrders: z.array(orderSchema),
      }),
      /* التحليلات المترابطة: من تفاعل ومتى وبماذا ومن أي منطقة */
      analytics: analyticsSchema,
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const userRows = await db.select().from(schema.users).orderBy(asc(schema.users.id));
      const inquiryRows = await db.select().from(schema.inquiries).orderBy(desc(schema.inquiries.id));
      const offerRows = await db.select().from(schema.offers).orderBy(asc(schema.offers.sortOrder), desc(schema.offers.id));
      const prods = await db.select().from(schema.products);
      const cats = await db.select().from(schema.categories);
      const postRows = await db.select().from(schema.posts);
      const commentRows = await db.select().from(schema.comments).orderBy(desc(schema.comments.id));
      const reactionRows = await db.select().from(schema.reactions);
      const followRows = await db.select().from(schema.follows);
      const adRows = await db.select().from(schema.videoAds).orderBy(asc(schema.videoAds.sortOrder), desc(schema.videoAds.id));
      const bookingRows = await db.select().from(schema.bookings);
      const galleryRows = await db.select().from(schema.galleryPhotos);
      const orderRows = await db.select().from(schema.orders).orderBy(desc(schema.orders.id));
      const favoriteRows = await db.select().from(schema.favorites);
      const ratingRowsAll = await db.select().from(schema.ratings).orderBy(desc(schema.ratings.id));
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const productById = new Map(prods.map((pr) => [pr.id, pr]));
      const postById = new Map(postRows.map((po) => [po.id, po]));
      const categoryById = new Map(cats.map((c) => [c.id, c]));

      /* ----- حسابات داش بورد المدير من البيانات الحقيقية ----- */
      const nowMs = Date.now();
      const withinDays = (d: Date, days: number) => nowMs - d.getTime() < days * 86_400_000;
      // أيام بتوقيت صنعاء (UTC+3 ثابت، بلا توقيت صيفي)
      const dayKey = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
      const todayKey = dayKey(new Date(nowMs));
      const [ty = 1970, tm = 1, td = 1] = todayKey.split("-").map(Number);
      const activity14 = Array.from({ length: 14 }, (_, i) => {
        const date = new Date(Date.UTC(ty, tm - 1, td - (13 - i))).toISOString().slice(0, 10);
        return {
          date,
          orders: orderRows.filter((o) => dayKey(o.createdAt) === date).length,
          users: userRows.filter((u) => dayKey(u.createdAt) === date).length,
        };
      });
      const visibleRatings = ratingRowsAll.filter((r) => r.hidden !== 1);
      const adminIds = new Set(userRows.filter((u) => u.role === "admin").map((u) => u.id));
      const repliedParentIds = new Set(commentRows.map((c) => c.parentId).filter((p): p is number => p != null));
      const unansweredComments = commentRows.filter((c) => {
        if (c.parentId != null || c.hidden === 1 || adminIds.has(c.userId)) return false;
        if (repliedParentIds.has(c.id)) return false;
        // ردّ المدير بتعليق لاحق على نفس الهدف يُعدّ إجابة أيضًا
        return !commentRows.some((r) => adminIds.has(r.userId)
          && r.targetType === c.targetType && r.targetId === c.targetId
          && r.createdAt.getTime() > c.createdAt.getTime());
      }).length;
      const productsByCategory = cats.slice()
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
        .map((c) => ({ id: c.id, name: c.name, count: prods.filter((p) => p.categoryId === c.id).length }));
      const orderCountByCategory = new Map<string, number>();
      for (const inq of inquiryRows) {
        const prod = inq.productId != null ? productById.get(inq.productId) : undefined;
        const catName = prod?.categoryId != null ? categoryById.get(prod.categoryId)?.name : undefined;
        if (catName) orderCountByCategory.set(catName, (orderCountByCategory.get(catName) ?? 0) + 1);
      }
      const curtainOrders = orderRows.filter((o) => o.kind === "curtain").length;
      if (curtainOrders > 0) orderCountByCategory.set("الستائر (حاسبة الستائر)", curtainOrders);
      const topCategoryEntry = [...orderCountByCategory.entries()].sort((a, b) => b[1] - a[1])[0];
      const productRatingAgg = new Map<number, { sum: number; count: number }>();
      for (const r of visibleRatings) {
        if (r.targetType !== "product") continue;
        const e = productRatingAgg.get(r.targetId) ?? { sum: 0, count: 0 };
        e.sum += r.stars; e.count += 1;
        productRatingAgg.set(r.targetId, e);
      }
      const topRatedEntry = [...productRatingAgg.entries()]
        .filter(([id]) => productById.has(id))
        .sort((a, b) => (b[1].sum / b[1].count) - (a[1].sum / a[1].count) || b[1].count - a[1].count)[0];
      const topRatedProd = topRatedEntry ? productById.get(topRatedEntry[0]) : undefined;
      const favCountByProduct = new Map<number, number>();
      for (const f of favoriteRows) favCountByProduct.set(f.productId, (favCountByProduct.get(f.productId) ?? 0) + 1);
      const mostFavEntry = [...favCountByProduct.entries()]
        .filter(([id]) => productById.has(id))
        .sort((a, b) => b[1] - a[1])[0];
      const mostFavProd = mostFavEntry ? productById.get(mostFavEntry[0]) : undefined;
      const weekAheadKey = new Date(Date.UTC(ty, tm - 1, td + 7)).toISOString().slice(0, 10);
      const lastPost = postRows.slice().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      const dashboard = {
        ordersTotal: orderRows.length,
        ordersByStatus: {
          review: orderRows.filter((o) => o.status === "review").length,
          contacted: orderRows.filter((o) => o.status === "contacted").length,
          completed: orderRows.filter((o) => o.status === "completed").length,
          cancelled: orderRows.filter((o) => o.status === "cancelled").length,
        },
        ordersByKind: {
          product: orderRows.filter((o) => o.kind === "product").length,
          curtain: curtainOrders,
          booking: orderRows.filter((o) => o.kind === "booking").length,
        },
        inquiriesTotal: inquiryRows.length,
        favoritesTotal: favoriteRows.length,
        ratingsAvg: visibleRatings.length
          ? Math.round((visibleRatings.reduce((s, r) => s + r.stars, 0) / visibleRatings.length) * 10) / 10
          : 0,
        ratingsVisible: visibleRatings.length,
        newUsers7d: userRows.filter((u) => withinDays(u.createdAt, 7)).length,
        newUsers14d: userRows.filter((u) => withinDays(u.createdAt, 14)).length,
        orders7d: orderRows.filter((o) => withinDays(o.createdAt, 7)).length,
        unansweredComments,
        productsNoPrice: prods.filter((p) => !(p.showPrice === 1 && p.price != null && p.price > 0)).length,
        productsNoImage: prods.filter((p) => !p.imageBlobKey && !p.imageAsset).length,
        productsNoDescription: prods.filter((p) => !p.description.trim()).length,
        productsUnavailable: prods.filter((p) => p.available !== 1).length,
        productsFeatured: prods.filter((p) => p.featured === 1).length,
        emptyCategories: productsByCategory.filter((c) => c.count === 0).map((c) => c.name),
        activeOffers: offerRows.filter(offerVisible).length,
        expiringOffers: offerRows
          .filter((o) => offerVisible(o) && o.endsAt && o.endsAt >= todayKey && o.endsAt <= weekAheadKey)
          .map((o) => ({ title: o.title, endsAt: o.endsAt })),
        activeVideoAds: adRows.filter((a) => a.active === 1).length,
        lastPostAt: lastPost ? lastPost.createdAt.toISOString() : null,
        productsByCategory,
        topCategoryByOrders: topCategoryEntry ? { name: topCategoryEntry[0], count: topCategoryEntry[1] } : null,
        topRatedProduct: topRatedProd && topRatedEntry
          ? {
              id: topRatedProd.id, name: topRatedProd.name,
              avg: Math.round((topRatedEntry[1].sum / topRatedEntry[1].count) * 10) / 10,
              count: topRatedEntry[1].count, featured: topRatedProd.featured === 1,
            }
          : null,
        mostFavoritedProduct: mostFavProd && mostFavEntry
          ? { id: mostFavProd.id, name: mostFavProd.name, count: mostFavEntry[1] }
          : null,
        activity14,
        growth14: activity14.map((a) => ({
          date: a.date,
          users: userRows.filter((u) => dayKey(u.createdAt) <= a.date).length,
          followers: followRows.filter((f) => dayKey(f.createdAt) <= a.date).length,
        })),
        ratingsByStars: [5, 4, 3, 2, 1].map((stars) => ({
          stars,
          count: visibleRatings.filter((r) => r.stars === stars).length,
        })),
        ordersByCategory: [...orderCountByCategory.entries()]
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count),
        recentOrders: orderRows.slice(0, 6).map(orderOut),
      };

      /* ----- التحليلات المترابطة: كل شيء مرتبط -----
         من المتفاعل، ومتى، وبماذا تفاعل، ومن أي منطقة — من الجداول نفسها. */
      const offerById = new Map(offerRows.map((o) => [o.id, o]));
      const galleryById = new Map(galleryRows.map((g) => [g.id, g]));
      const commentById = new Map(commentRows.map((cm) => [cm.id, cm]));
      const inquiryById = new Map(inquiryRows.map((i) => [i.id, i]));
      const bookingById = new Map(bookingRows.map((b) => [b.id, b]));
      const avatarByUser = new Map<number, string | null>();
      await Promise.all(userRows.map(async (u) => {
        avatarByUser.set(u.id, await avatarUrlOf(ctx, u));
      }));

      const REACTION_LABEL: Record<string, string> = {
        like: "أعجب بـ", love: "أحب", wow: "اندهش من", haha: "ضحك على", sad: "حزن على",
      };
      const REACTION_NAME: Record<string, string> = {
        like: "أعجبني 👍", love: "أحببته ❤️", wow: "مذهل 😮", haha: "أضحكني 😂", sad: "أحزنني 😢",
      };
      const targetLabelOf = (type: string, id: number): string => {
        if (type === "product") return productById.get(id)?.name ?? "منتج محذوف";
        if (type === "post") return postById.get(id)?.text.trim().slice(0, 70) || "منشور من المحل";
        if (type === "offer") return offerById.get(id)?.title ?? "عرض محذوف";
        if (type === "gallery") return galleryById.get(id)?.caption.trim() || "صورة من جولة المحل";
        if (type === "comment") {
          const cm = commentById.get(id);
          return cm ? `تعليق ${userById.get(cm.userId)?.name ?? ""}: ${cm.body.slice(0, 50)}` : "تعليق محذوف";
        }
        return "المحل";
      };
      const events: AnalyticsEvent[] = [];
      const pushEvent = (e: Omit<AnalyticsEvent, "userName" | "userRole" | "avatarUrl" | "region"> & { region?: string; userName?: string }) => {
        const u = userById.get(e.userId);
        events.push({
          ...e,
          userName: u?.name ?? e.userName ?? "مستخدم محذوف",
          userRole: u?.role ?? "user",
          avatarUrl: avatarByUser.get(e.userId) ?? null,
          region: cleanRegion(e.region) || cleanRegion(u?.region),
        });
      };

      for (const r of reactionRows) {
        pushEvent({
          id: `reaction-${r.id}`, type: "reaction", userId: r.userId,
          action: REACTION_LABEL[r.kind] ?? "تفاعل مع",
          detail: REACTION_NAME[r.kind] ?? r.kind,
          targetType: r.targetType, targetId: r.targetId,
          targetLabel: targetLabelOf(r.targetType, r.targetId),
          at: r.createdAt.toISOString(),
        });
      }
      for (const cm of commentRows) {
        pushEvent({
          id: `comment-${cm.id}`, type: cm.parentId != null ? "reply" : "comment",
          userId: cm.userId,
          action: cm.parentId != null ? "ردّ على تعليق في" : "علّق على",
          detail: cm.body.slice(0, 160) + (cm.hidden === 1 ? " (مخفي)" : ""),
          targetType: cm.targetType, targetId: cm.targetId,
          targetLabel: targetLabelOf(cm.targetType, cm.targetId),
          at: cm.createdAt.toISOString(),
        });
      }
      for (const r of ratingRowsAll) {
        pushEvent({
          id: `rating-${r.id}`, type: "rating", userId: r.userId,
          action: `قيّم بـ${r.stars} من ٥ نجوم`,
          detail: r.review.slice(0, 160) + (r.hidden === 1 ? " (مخفي)" : ""),
          targetType: r.targetType, targetId: r.targetId,
          targetLabel: targetLabelOf(r.targetType, r.targetId),
          at: r.createdAt.toISOString(),
        });
      }
      for (const f of favoriteRows) {
        pushEvent({
          id: `favorite-${f.id}`, type: "favorite", userId: f.userId,
          action: "حفظ في المفضلة", detail: "",
          targetType: "product", targetId: f.productId,
          targetLabel: targetLabelOf("product", f.productId),
          at: f.createdAt.toISOString(),
        });
      }
      for (const f of followRows) {
        pushEvent({
          id: `follow-${f.id}`, type: "follow", userId: f.userId,
          action: "أصبح متابِعًا للمحل", detail: "",
          targetType: "store", targetId: 0, targetLabel: "العربي للمفروشات",
          at: f.createdAt.toISOString(),
        });
      }
      const ORDER_KIND_ACTION: Record<string, string> = {
        product: "أرسل طلب منتج", curtain: "أرسل طلب ستائر من الحاسبة", booking: "حجز زيارة للمحل",
      };
      const linkedInquiries = new Set<number>();
      const linkedBookings = new Set<number>();
      for (const o of orderRows) {
        if (o.refKind === "inquiry" && o.refId != null) linkedInquiries.add(o.refId);
        if (o.refKind === "booking" && o.refId != null) linkedBookings.add(o.refId);
        const inq = o.refKind === "inquiry" && o.refId != null ? inquiryById.get(o.refId) : undefined;
        const bk = o.refKind === "booking" && o.refId != null ? bookingById.get(o.refId) : undefined;
        pushEvent({
          id: `order-${o.id}`, type: "order", userId: o.userId ?? 0,
          userName: o.customerName || undefined,
          action: ORDER_KIND_ACTION[o.kind] ?? "أرسل طلبًا",
          detail: `${o.orderNumber} · ${o.title}`,
          region: inq?.region || bk?.region || "",
          targetType: o.kind === "booking" ? "booking" : "order",
          targetId: o.id,
          targetLabel: inq?.productId != null
            ? targetLabelOf("product", inq.productId)
            : (o.title || o.orderNumber),
          at: o.createdAt.toISOString(),
        });
      }
      // استفسارات وحجوزات قديمة بلا بطاقة طلب مرتبطة — تظهر أيضًا حتى لا يضيع شيء
      for (const i of inquiryRows) {
        if (linkedInquiries.has(i.id) || i.userId == null) continue;
        pushEvent({
          id: `inquiry-${i.id}`, type: "inquiry", userId: i.userId,
          action: "أرسل استفسارًا", detail: i.message.slice(0, 160),
          region: i.region,
          targetType: i.productId != null ? "product" : "order",
          targetId: i.productId ?? i.id,
          targetLabel: i.productName || "استفسار عام",
          at: i.createdAt.toISOString(),
        });
      }
      for (const b of bookingRows) {
        if (linkedBookings.has(b.id) || b.userId == null) continue;
        pushEvent({
          id: `booking-${b.id}`, type: "booking", userId: b.userId,
          action: "حجز زيارة للمحل",
          detail: `${b.visitDate}${b.visitTime ? ` ${b.visitTime}` : ""}${b.interest ? ` · ${b.interest}` : ""}`,
          region: b.region,
          targetType: "booking", targetId: b.id, targetLabel: "حجز زيارة المحل",
          at: b.createdAt.toISOString(),
        });
      }
      events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

      // الأكثر تفاعلًا من المستخدمين
      type UserAgg = {
        total: number; reactions: number; comments: number; ratings: number;
        favorites: number; orders: number; lastAt: string;
      };
      const userAgg = new Map<number, UserAgg>();
      for (const e of events) {
        if (!userById.has(e.userId)) continue;
        const a = userAgg.get(e.userId) ?? {
          total: 0, reactions: 0, comments: 0, ratings: 0, favorites: 0, orders: 0, lastAt: e.at,
        };
        a.total += 1;
        if (e.type === "reaction") a.reactions += 1;
        else if (e.type === "comment" || e.type === "reply") a.comments += 1;
        else if (e.type === "rating") a.ratings += 1;
        else if (e.type === "favorite") a.favorites += 1;
        else if (e.type === "order" || e.type === "inquiry" || e.type === "booking") a.orders += 1;
        if (e.at > a.lastAt) a.lastAt = e.at;
        userAgg.set(e.userId, a);
      }
      const topUsers = [...userAgg.entries()]
        .sort((x, y) => y[1].total - x[1].total)
        .slice(0, 10)
        .map(([userId, a]) => {
          const u = userById.get(userId);
          return {
            userId, name: u?.name ?? "مستخدم محذوف", role: u?.role ?? "user" as const,
            avatarUrl: avatarByUser.get(userId) ?? null,
            region: cleanRegion(u?.region), ...a,
          };
        });

      // الأكثر تفاعلًا معه من المحتوى (منتجات ومنشورات وعروض وصور)
      type ContentAgg = {
        targetType: "product" | "post" | "offer" | "gallery"; targetId: number;
        reactions: number; comments: number; ratings: number; favorites: number;
        ratingSum: number;
      };
      const contentAgg = new Map<string, ContentAgg>();
      const bumpContent = (type: string, id: number, field: "reactions" | "comments" | "ratings" | "favorites", stars = 0) => {
        let t = type;
        let i = id;
        // التفاعل على تعليق يُنسب للمحتوى الذي عليه التعليق
        if (t === "comment") {
          const cm = commentById.get(i);
          if (!cm) return;
          t = cm.targetType; i = cm.targetId;
        }
        if (t !== "product" && t !== "post" && t !== "offer" && t !== "gallery") return;
        const key = `${t}:${i}`;
        const a = contentAgg.get(key) ?? {
          targetType: t as ContentAgg["targetType"], targetId: i,
          reactions: 0, comments: 0, ratings: 0, favorites: 0, ratingSum: 0,
        };
        a[field] += 1;
        a.ratingSum += stars;
        contentAgg.set(key, a);
      };
      for (const r of reactionRows) bumpContent(r.targetType, r.targetId, "reactions");
      for (const cm of commentRows) if (cm.hidden !== 1) bumpContent(cm.targetType, cm.targetId, "comments");
      for (const r of visibleRatings) bumpContent(r.targetType, r.targetId, "ratings", r.stars);
      for (const f of favoriteRows) bumpContent("product", f.productId, "favorites");
      const topContent = [...contentAgg.values()]
        .map((a) => ({
          targetType: a.targetType, targetId: a.targetId,
          label: targetLabelOf(a.targetType, a.targetId),
          total: a.reactions + a.comments + a.ratings + a.favorites,
          reactions: a.reactions, comments: a.comments, ratings: a.ratings,
          favorites: a.favorites,
          ratingAvg: a.ratings ? Math.round((a.ratingSum / a.ratings) * 10) / 10 : 0,
        }))
        .sort((x, y) => y.total - x.total)
        .slice(0, 10);

      // الإعجابات بالتفصيل: على ماذا، ومن من، ومتى
      type LikeAgg = {
        targetType: AnalyticsEvent["targetType"]; targetId: number;
        kinds: Map<string, number>;
        likers: { userId: number; name: string; avatarUrl: string | null; region: string; kind: string; at: string }[];
      };
      const likeAgg = new Map<string, LikeAgg>();
      for (const r of reactionRows.slice().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())) {
        const key = `${r.targetType}:${r.targetId}`;
        const a = likeAgg.get(key) ?? {
          targetType: r.targetType, targetId: r.targetId,
          kinds: new Map<string, number>(), likers: [],
        };
        a.kinds.set(r.kind, (a.kinds.get(r.kind) ?? 0) + 1);
        if (a.likers.length < 30) {
          const u = userById.get(r.userId);
          a.likers.push({
            userId: r.userId, name: u?.name ?? "مستخدم محذوف",
            avatarUrl: avatarByUser.get(r.userId) ?? null,
            region: cleanRegion(u?.region), kind: r.kind,
            at: r.createdAt.toISOString(),
          });
        }
        likeAgg.set(key, a);
      }
      const likesByTarget = [...likeAgg.values()]
        .map((a) => ({
          targetType: a.targetType, targetId: a.targetId,
          label: targetLabelOf(a.targetType, a.targetId),
          total: [...a.kinds.values()].reduce((s, n) => s + n, 0),
          kinds: [...a.kinds.entries()].map(([kind, count]) => ({ kind, count }))
            .sort((x, y) => y.count - x.count),
          likers: a.likers,
        }))
        .sort((x, y) => y.total - x.total)
        .slice(0, 20);

      const commentsOverview = commentRows.slice(0, 50).map((cm) => {
        const u = userById.get(cm.userId);
        return {
          id: cm.id, body: cm.body, hidden: cm.hidden === 1, isReply: cm.parentId != null,
          userId: cm.userId, userName: u?.name ?? "مستخدم محذوف",
          avatarUrl: avatarByUser.get(cm.userId) ?? null,
          region: cleanRegion(u?.region),
          targetType: cm.targetType, targetId: cm.targetId,
          targetLabel: targetLabelOf(cm.targetType, cm.targetId),
          at: cm.createdAt.toISOString(),
        };
      });

      // المناطق: المتابعون والمتفاعلون حسب ما كتبه المستخدمون بأنفسهم فقط
      type RegionAgg = { followers: number; interactors: Set<number>; interactions: number };
      const regionAgg = new Map<string, RegionAgg>();
      const regionOf = (name: string) => {
        const a = regionAgg.get(name) ?? { followers: 0, interactors: new Set<number>(), interactions: 0 };
        regionAgg.set(name, a);
        return a;
      };
      for (const f of followRows) {
        const region = cleanRegion(userById.get(f.userId)?.region);
        if (region) regionOf(region).followers += 1;
      }
      for (const e of events) {
        if (!e.region) continue;
        const a = regionOf(e.region);
        a.interactions += 1;
        if (userById.has(e.userId)) a.interactors.add(e.userId);
      }
      const regions = [...regionAgg.entries()]
        .map(([region, a]) => ({
          region, followers: a.followers,
          interactors: a.interactors.size, interactions: a.interactions,
        }))
        .sort((x, y) => (y.followers + y.interactors) - (x.followers + x.interactors))
        .slice(0, 15);

      // أنماط الوقت بتوقيت صنعاء (UTC+3)
      const byDay14 = activity14.map((a) => ({
        date: a.date,
        count: events.filter((e) => dayKey(new Date(e.at)) === a.date).length,
      }));
      const byHour = Array.from({ length: 24 }, (_, hour) => ({
        hour,
        count: events.filter((e) => (new Date(e.at).getUTCHours() + 3) % 24 === hour).length,
      }));
      const peak = byHour.slice().sort((a, b) => b.count - a.count)[0];

      const analytics: z.infer<typeof analyticsSchema> = {
        interactionsTotal: events.length,
        feed: events.slice(0, 200),
        feedCounts: {
          reaction: events.filter((e) => e.type === "reaction").length,
          comment: events.filter((e) => e.type === "comment" || e.type === "reply").length,
          rating: events.filter((e) => e.type === "rating").length,
          favorite: events.filter((e) => e.type === "favorite").length,
          follow: events.filter((e) => e.type === "follow").length,
          order: events.filter((e) => e.type === "order" || e.type === "inquiry" || e.type === "booking").length,
        },
        topUsers,
        topContent,
        likesByTarget,
        commentsOverview,
        regions,
        regionCoverage: {
          usersWithRegion: userRows.filter((u) => cleanRegion(u.region)).length,
          usersTotal: userRows.length,
          followersWithRegion: followRows.filter((f) => cleanRegion(userById.get(f.userId)?.region)).length,
          followersTotal: followRows.length,
        },
        byDay14,
        byHour,
        peakHour: peak && peak.count > 0 ? peak : null,
      };
      return {
        videoAds: await Promise.all(adRows.map((a) => videoAdOut(ctx, a))),
        bookings: await (async () => {
          const byRef = new Map(orderRows.map((o) => [`${o.refKind}:${o.refId}`, o.orderNumber]));
          return bookingRows.slice().sort((a, b) => b.id - a.id).map((b) => ({
            id: b.id, customerName: b.customerName, customerPhone: b.customerPhone, region: b.region,
            visitDate: b.visitDate, visitTime: b.visitTime, interest: b.interest,
            note: b.note, status: b.status,
            orderNumber: byRef.get(`booking:${b.id}`) ?? null,
            createdAt: b.createdAt.toISOString(),
          }));
        })(),
        gallery: await Promise.all(galleryRows
          .slice().sort((a, b) => a.sortOrder - b.sortOrder || b.id - a.id)
          .map((g) => galleryOut(ctx, g))),
        ratings: await Promise.all(
          ratingRowsAll.slice(0, 200)
            .map(async (r) => {
              const author = userById.get(r.userId);
              return {
                id: r.id, targetType: r.targetType, targetId: r.targetId, stars: r.stars,
                review: r.review, hidden: r.hidden === 1, createdAt: r.createdAt.toISOString(),
                targetLabel: r.targetType === "product"
                  ? (productById.get(r.targetId)?.name ?? "منتج محذوف")
                  : r.targetType === "post"
                    ? (postById.get(r.targetId)?.text.slice(0, 60) || "منشور")
                    : "صورة من جولة المحل",
                author: {
                  id: author?.id ?? 0, name: author?.name ?? "مستخدم محذوف",
                  role: author?.role ?? "user" as const, avatarUrl: await avatarUrlOf(ctx, author),
                },
              };
            })),
        users: await Promise.all(userRows.map((u) => pubUserFull(ctx, u))),
        followers: await Promise.all(
          followRows.slice().sort((a, b) => b.id - a.id)
            .flatMap((f) => {
              const u = userById.get(f.userId);
              return u ? [{ f, u }] : [];
            })
            .map(async ({ f, u }) => ({
              id: u.id, name: u.name, role: u.role, region: u.region,
              avatarUrl: await avatarUrlOf(ctx, u),
              joinedAt: u.createdAt.toISOString(),
              followedAt: f.createdAt.toISOString(),
            }))),
        inquiries: await (async () => {
          const byRef = new Map(orderRows.map((o) => [`${o.refKind}:${o.refId}`, o.orderNumber]));
          return inquiryRows.map((i) => ({
            id: i.id, productName: i.productName, customerName: i.customerName,
            customerPhone: i.customerPhone, region: i.region, message: i.message, status: i.status,
            orderNumber: byRef.get(`inquiry:${i.id}`) ?? null,
            createdAt: i.createdAt.toISOString(),
          }));
        })(),
        offers: await Promise.all(offerRows
          .sort((a, b) => b.pinned - a.pinned || a.sortOrder - b.sortOrder || b.id - a.id)
          .map((o) => offerOut(ctx, o))),
        counts: {
          products: prods.length, categories: cats.length, users: userRows.length,
          newInquiries: inquiryRows.filter((i) => i.status === "review").length,
          posts: postRows.length, comments: commentRows.length, reactions: reactionRows.length,
          followers: followRows.length, banned: userRows.filter((u) => u.banned === 1).length, videoAds: adRows.length, bookings: bookingRows.length, newBookings: bookingRows.filter((b) => b.status === 'new').length, gallery: galleryRows.length, ratings: ratingRowsAll.length,
        },
        moderation: await Promise.all(commentRows.slice(0, 100).map(async (c) => {
          const author = userById.get(c.userId);
          return {
            id: c.id, body: c.body, hidden: c.hidden === 1, createdAt: c.createdAt.toISOString(),
            targetType: c.targetType, targetId: c.targetId,
            targetLabel: c.targetType === "product"
              ? (productById.get(c.targetId)?.name ?? "منتج محذوف")
              : c.targetType === "offer"
                ? (offerRows.find((o) => o.id === c.targetId)?.title ?? "عرض")
                : (postById.get(c.targetId)?.text.slice(0, 60) || "منشور"),
            author: {
              id: author?.id ?? 0, name: author?.name ?? "مستخدم محذوف",
              role: author?.role ?? "user" as const, avatarUrl: await avatarUrlOf(ctx, author),
            },
          };
        })),
        dashboard,
        analytics,
      };
    },
  }),

  uploadImage: defineAction({
    description: "Admin only: uploads a product photo to owned blob storage.",
    request: z.object({
      token: tokenField,
      dataBase64: z.string().min(10).max(8_000_000),
      mimeType: z.string().max(60),
    }),
    response: z.object({ key: z.string(), url: z.string() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(args.mimeType)) {
        throw new Error("الصورة يجب أن تكون JPG أو PNG أو WebP");
      }
      const binary = atob(args.dataBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const ext = args.mimeType.split("/")[1] ?? "jpg";
      const key = `products/${Date.now()}-${randomHex(6)}.${ext}`;
      await ctx.blobs.put(key, bytes, { contentType: args.mimeType });
      return { key, url: await ctx.blobs.getUrl(key) };
    },
  }),

  saveProduct: defineAction({
    description: "Admin only: creates or updates a product (price optional).",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive().nullable().default(null),
      name: z.string().trim().min(2, "اكتب اسم المنتج").max(160),
      categoryId: z.number().int().positive().nullable().default(null),
      description: z.string().trim().max(2000).default(""),
      price: z.number().int().min(0).max(1_000_000_000).nullable().default(null),
      currency: z.string().trim().max(30).default("ريال يمني"),
      showPrice: z.boolean().default(true),
      imageAsset: z.string().max(60).nullable().default(null),
      imageBlobKey: z.string().max(200).nullable().default(null),
      videoBlobKey: z.string().max(200).nullable().default(null),
      featured: z.boolean().default(false),
      available: z.boolean().default(true),
    }),
    response: z.object({ product: productSchema }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const values = {
        name: args.name.trim(), categoryId: args.categoryId,
        description: args.description, price: args.price && args.price > 0 ? args.price : null, currency: args.currency || "ريال يمني", showPrice: args.showPrice ? 1 : 0,
        imageAsset: args.imageAsset, imageBlobKey: args.imageBlobKey, videoBlobKey: args.videoBlobKey,
        featured: args.featured ? 1 : 0, available: args.available ? 1 : 0,
        updatedAt: new Date(),
      };
      const [row] = args.id
        ? await db.update(schema.products).set(values).where(eq(schema.products.id, args.id)).returning()
        : await db.insert(schema.products).values(values).returning();
      if (!row) throw new Error("تعذر حفظ المنتج");
      ctx.invalidateQueries();
      return { product: await productOut(ctx, row) };
    },
  }),

  deleteProduct: defineAction({
    description: "Admin only: deletes a product and its favorites.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.favorites).where(eq(schema.favorites.productId, args.id));
      await db.delete(schema.products).where(eq(schema.products.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveCategory: defineAction({
    description: "Admin only: creates or updates a category.",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive().nullable().default(null),
      name: z.string().trim().min(2, "اكتب اسم القسم").max(80),
      description: z.string().trim().max(400).default(""),
      imageAsset: z.string().max(60).nullable().default(null),
      imageBlobKey: z.string().max(200).nullable().default(null),
      sortOrder: z.number().int().min(0).max(999).default(0),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const values = { name: args.name.trim(), description: args.description,
        imageAsset: args.imageBlobKey || args.imageAsset === "bedroom1" ? null : args.imageAsset,
        imageBlobKey: args.imageBlobKey, sortOrder: args.sortOrder };
      if (args.id) await db.update(schema.categories).set(values).where(eq(schema.categories.id, args.id));
      else await db.insert(schema.categories).values(values);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteCategory: defineAction({
    description: "Admin only: deletes a category; its products stay uncategorized.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.update(schema.products).set({ categoryId: null }).where(eq(schema.products.categoryId, args.id));
      await db.update(schema.posts).set({ categoryId: null }).where(eq(schema.posts.categoryId, args.id));
      await db.delete(schema.categories).where(eq(schema.categories.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveOffer: defineAction({
    description: "Admin only: creates or updates an offer with optional image or video, price note, dates, pinning.",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive().nullable().default(null),
      title: z.string().trim().min(2, "اكتب عنوان العرض").max(160),
      body: z.string().trim().max(1000).default(""),
      imageBlobKey: z.string().max(200).nullable().default(null),
      videoBlobKey: z.string().max(200).nullable().default(null),
      priceNote: z.string().trim().max(120).default(""),
      price: z.number().int().min(0).max(1_000_000_000).nullable().default(null),
      currency: z.string().trim().max(30).default("ريال يمني"),
      showPrice: z.boolean().default(false),
      startsAt: z.string().trim().max(20).default(""),
      endsAt: z.string().trim().max(20).default(""),
      pinned: z.boolean().default(false),
      active: z.boolean().default(true),
      sortOrder: z.number().int().min(0).max(999).default(0),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      if (args.startsAt && args.endsAt && args.endsAt < args.startsAt) {
        throw new Error("تاريخ انتهاء العرض قبل تاريخ بدايته");
      }
      const db = ctx.db<typeof schema>();
      const values = {
        title: args.title.trim(), body: args.body,
        imageBlobKey: args.imageBlobKey, videoBlobKey: args.videoBlobKey,
        priceNote: args.priceNote.trim(), price: args.price && args.price > 0 ? args.price : null, currency: args.currency || "ريال يمني", showPrice: args.showPrice ? 1 : 0, startsAt: args.startsAt.trim(), endsAt: args.endsAt.trim(),
        pinned: args.pinned ? 1 : 0, active: args.active ? 1 : 0, sortOrder: args.sortOrder,
      };
      if (args.id) await db.update(schema.offers).set(values).where(eq(schema.offers.id, args.id));
      else await db.insert(schema.offers).values(values);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteOffer: defineAction({
    description: "Admin only: deletes an offer/announcement.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.offers).where(eq(schema.offers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateSettings: defineAction({
    description: "Admin only: updates store info (name, slogan, address, phone, WhatsApp, hours, Facebook, about).",
    request: z.object({
      token: tokenField,
      settings: z.record(z.string().max(40), z.string().max(2000)),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const allowed = Object.keys(DEFAULT_SETTINGS);
      for (const [key, value] of Object.entries(args.settings)) {
        if (!allowed.includes(key)) continue;
        await db.insert(schema.settings).values({ key, value })
          .onConflictDoUpdate({ target: schema.settings.key, set: { value } });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setUserRole: defineAction({
    description: "Admin only: promotes a user to admin or demotes an admin to user (never the last admin).",
    request: z.object({
      token: tokenField,
      userId: z.number().int().positive(),
      role: z.enum(["admin", "user"]),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      const me = await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      if (args.role === "user") {
        const admins = await db.select().from(schema.users).where(eq(schema.users.role, "admin"));
        if (admins.length <= 1) throw new Error("لا يمكن إزالة آخر مدير في المتجر");
        if (args.userId === me.id) throw new Error("لا يمكنك تنزيل صلاحيتك بنفسك");
      }
      await db.update(schema.users).set({ role: args.role }).where(eq(schema.users.id, args.userId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteUser: defineAction({
    description: "Admin only: deletes a user account (not yourself, not the last admin).",
    request: z.object({ token: tokenField, userId: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      const me = await requireAdmin(ctx, args.token);
      if (args.userId === me.id) throw new Error("لا يمكنك حذف حسابك بنفسك");
      const db = ctx.db<typeof schema>();
      const [target] = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      if (target?.role === "admin") {
        const admins = await db.select().from(schema.users).where(eq(schema.users.role, "admin"));
        if (admins.length <= 1) throw new Error("لا يمكن حذف آخر مدير في المتجر");
      }
      await db.delete(schema.sessions).where(eq(schema.sessions.userId, args.userId));
      await db.delete(schema.favorites).where(eq(schema.favorites.userId, args.userId));
      await db.delete(schema.reactions).where(eq(schema.reactions.userId, args.userId));
      await db.delete(schema.comments).where(eq(schema.comments.userId, args.userId));
      await db.delete(schema.notifications).where(eq(schema.notifications.userId, args.userId));
      await db.delete(schema.follows).where(eq(schema.follows.userId, args.userId));
      await db.delete(schema.ratings).where(eq(schema.ratings.userId, args.userId));
      await db.delete(schema.users).where(eq(schema.users.id, args.userId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  createAdminAccount: defineAction({
    description: "Admin only: creates a brand-new admin account directly (name, phone/email, temporary password set by the admin).",
    request: z.object({
      token: tokenField,
      name: z.string().trim().min(2, "اكتب اسم المدير الجديد").max(80),
      identifier: z.string().trim().min(3, "اكتب رقم الهاتف أو البريد").max(120),
      password: z.string().min(6, "كلمة المرور المؤقتة ٦ أحرف على الأقل").max(200),
    }),
    response: z.object({ ok: z.literal(true), user: userSchema }),
    async handler(ctx, args): Promise<{ ok: true; user: z.infer<typeof userSchema> }> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const identifier = normalizeIdentifier(args.identifier);
      const [existing] = await db.select().from(schema.users).where(eq(schema.users.identifier, identifier));
      if (existing) {
        throw new Error(existing.role === "admin"
          ? "هذا الرقم أو البريد مسجل لمدير من قبل"
          : "هذا الرقم أو البريد مسجل لزبون — رقِّه لمدير من قائمة المستخدمين بدل إنشاء حساب جديد");
      }
      const salt = randomHex(16);
      const [user] = await db.insert(schema.users).values({
        name: args.name.trim(), identifier,
        passwordHash: await hashPassword(args.password, salt), salt,
        role: "admin",
        phone: identifier.includes("@") ? "" : identifier,
      }).returning();
      if (!user) throw new Error("تعذر إنشاء حساب المدير");
      await ensureFollowing(db, user.id);
      ctx.invalidateQueries();
      return { ok: true, user: await pubUserFull(ctx, user) };
    },
  }),

  setInquiryStatus: defineAction({
    description: "Admin only: sets an order/inquiry status (review, contacted, completed, cancelled); the customer card reflects it.",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive(),
      status: orderStatusSchema,
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.update(schema.inquiries).set({ status: args.status }).where(eq(schema.inquiries.id, args.id));
      const ords = await db.select().from(schema.orders).where(eq(schema.orders.refId, args.id));
      for (const o of ords.filter((x) => x.refKind === "inquiry")) {
        await db.update(schema.orders).set({ status: args.status, updatedAt: new Date() })
          .where(eq(schema.orders.id, o.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteInquiry: defineAction({
    description: "Admin only: deletes an inquiry.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.inquiries).where(eq(schema.inquiries.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /* ----- social layer ----- */

  getSocial: defineAction({
    description: "Loads posts feed, comments, reaction summaries, notifications and follow state for a signed-in user or admin. Requires a valid session.",
    request: z.object({ token: tokenField }),
    response: z.object({
      posts: z.array(z.object({
        id: z.number(), text: z.string(), categoryId: z.number().nullable(),
        imageAsset: z.string().nullable(),
        imageUrl: z.string().nullable(), imageBlobKey: z.string().nullable(),
        videoUrl: z.string().nullable(), videoBlobKey: z.string().nullable(),
        price: z.number().nullable(), currency: z.string(), showPrice: z.boolean(),
        pinned: z.boolean(), hidden: z.boolean(), createdAt: z.string(), author: authorSchema,
        isNewForMe: z.boolean(),
      })),
      comments: z.array(z.object({
        id: z.number(), targetType: z.enum(["post", "product", "offer"]), targetId: z.number(),
        parentId: z.number().nullable(), body: z.string(), hidden: z.boolean(),
        createdAt: z.string(), author: authorSchema,
      })),
      reactions: z.array(z.object({
        targetType: z.enum(["post", "product", "comment", "offer"]), targetId: z.number(),
        kind: z.enum(["like", "love", "wow", "haha", "sad"]), count: z.number(), mine: z.boolean(),
      })),
      notifications: z.array(z.object({
        id: z.number(), kind: z.string(), text: z.string(), isRead: z.boolean(), createdAt: z.string(),
      })),
      unread: z.number(),
      following: z.boolean(),
      followersCount: z.number(),
      ratings: z.array(ratingSummarySchema),
      reviews: z.array(reviewSchema),
    }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const isAdmin = me.role === "admin";
      const [userRows, postRowsAll, commentRowsAll, reactionRows, notifRows, followRows, ratingRows, unseen] =
        await Promise.all([
          db.select().from(schema.users),
          db.select().from(schema.posts).orderBy(desc(schema.posts.pinned), desc(schema.posts.id)),
          db.select().from(schema.comments).orderBy(asc(schema.comments.id)).limit(1000),
          db.select().from(schema.reactions),
          db.select().from(schema.notifications)
            .where(eq(schema.notifications.userId, me.id)).orderBy(desc(schema.notifications.id)).limit(50),
          db.select({ userId: schema.follows.userId }).from(schema.follows),
          db.select().from(schema.ratings),
          unseenSets(db, me),
        ]);
      const userById = new Map(userRows.map((u) => [u.id, u]));
      const authorOf = async (userId: number): Promise<z.infer<typeof authorSchema>> => {
        const u = userById.get(userId);
        return {
          id: u?.id ?? 0, name: u?.name ?? "العربي للمفروشات",
          role: u?.role ?? "admin", avatarUrl: await avatarUrlOf(ctx, u),
        };
      };
      const postRows = postRowsAll.filter((po) => isAdmin || po.hidden === 0);
      const commentRows = commentRowsAll.filter((c) => isAdmin || c.hidden === 0);
      const summary = new Map<string, { targetType: "post" | "product" | "comment" | "offer"; targetId: number; kind: "like" | "love" | "wow" | "haha" | "sad"; count: number; mine: boolean }>();
      for (const r of reactionRows) {
        const key = `${r.targetType}:${r.targetId}:${r.kind}`;
        const entry = summary.get(key) ?? { targetType: r.targetType, targetId: r.targetId, kind: r.kind, count: 0, mine: false };
        entry.count += 1;
        if (r.userId === me.id) entry.mine = true;
        summary.set(key, entry);
      }
      const notifications = notifRows.map((n) => ({
        id: n.id, kind: n.kind, text: n.text, isRead: n.isRead === 1, createdAt: n.createdAt.toISOString(),
      }));
      const following = followRows.some((f) => f.userId === me.id);
      return {
        posts: await Promise.all(postRows.map(async (po) => {
          let imageUrl: string | null = null;
          if (po.imageBlobKey) { try { imageUrl = await ctx.blobs.getUrl(po.imageBlobKey); } catch { imageUrl = null; } }
          let videoUrl: string | null = null;
          if (po.videoBlobKey) { try { videoUrl = await ctx.blobs.getUrl(po.videoBlobKey); } catch { videoUrl = null; } }
          return {
            id: po.id, text: po.text, categoryId: po.categoryId,
            imageAsset: po.imageAsset, imageUrl, imageBlobKey: po.imageBlobKey,
            videoUrl, videoBlobKey: po.videoBlobKey,
            price: po.price, currency: po.currency, showPrice: po.showPrice === 1,
            pinned: po.pinned === 1, hidden: po.hidden === 1,
            createdAt: po.createdAt.toISOString(), author: await authorOf(po.authorId),
            isNewForMe: unseen.postIds.has(po.id),
          };
        })),
        comments: await Promise.all(commentRows.map(async (c) => ({
          id: c.id, targetType: c.targetType, targetId: c.targetId, parentId: c.parentId,
          body: c.body, hidden: c.hidden === 1, createdAt: c.createdAt.toISOString(),
          author: await authorOf(c.userId),
        }))),
        reactions: [...summary.values()],
        notifications,
        unread: notifications.filter((n) => !n.isRead).length,
        following,
        followersCount: followRows.length,
        ratings: summarizeRatings(ratingRows, me.id),
        reviews: await Promise.all(
          ratingRows.slice().sort((a, b) => b.id - a.id).slice(0, 300)
            .filter((r) => (isAdmin || r.hidden === 0) && r.review.trim() !== "")
            .map(async (r) => ({
              id: r.id, targetType: r.targetType, targetId: r.targetId, stars: r.stars,
              review: r.review, hidden: r.hidden === 1, createdAt: r.createdAt.toISOString(),
              author: await authorOf(r.userId),
            }))),
      };
    },
  }),

  savePost: defineAction({
    description: "Admin only: publishes or edits a feed post (text and/or photo), optionally assigned to a category.",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive().nullable().default(null),
      text: z.string().trim().max(3000).default(""),
      categoryId: z.number().int().positive().nullable().default(null),
      imageAsset: z.string().max(60).nullable().default(null),
      imageBlobKey: z.string().max(200).nullable().default(null),
      videoBlobKey: z.string().max(200).nullable().default(null),
      price: z.number().int().min(0).max(1_000_000_000).nullable().default(null),
      currency: z.string().trim().max(30).default("ريال يمني"),
      showPrice: z.boolean().default(false),
      pinned: z.boolean().default(false),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      const me = await requireAdmin(ctx, args.token);
      if (!args.text.trim() && !args.imageBlobKey && !args.imageAsset && !args.videoBlobKey) {
        throw new Error("اكتب نص المنشور أو أضف صورة أو فيديو");
      }
      const db = ctx.db<typeof schema>();
      const values = {
        text: args.text.trim(), categoryId: args.categoryId, imageAsset: args.imageAsset,
        imageBlobKey: args.imageBlobKey, videoBlobKey: args.videoBlobKey,
        price: args.price && args.price > 0 ? args.price : null,
        currency: args.currency || "ريال يمني", showPrice: args.showPrice ? 1 : 0,
        pinned: args.pinned ? 1 : 0,
      };
      if (args.id) await db.update(schema.posts).set(values).where(eq(schema.posts.id, args.id));
      else await db.insert(schema.posts).values({ ...values, authorId: me.id });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setPostFlags: defineAction({
    description: "Admin only: pins/unpins or hides/unhides a post.",
    request: z.object({
      token: tokenField, id: z.number().int().positive(),
      pinned: z.boolean().optional(), hidden: z.boolean().optional(),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const set: { pinned?: number; hidden?: number } = {};
      if (args.pinned !== undefined) set.pinned = args.pinned ? 1 : 0;
      if (args.hidden !== undefined) set.hidden = args.hidden ? 1 : 0;
      if (Object.keys(set).length) await db.update(schema.posts).set(set).where(eq(schema.posts.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deletePost: defineAction({
    description: "Admin only: deletes a post with its comments and reactions.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const postComments = (await db.select().from(schema.comments))
        .filter((c) => c.targetType === "post" && c.targetId === args.id);
      for (const c of postComments) {
        await db.delete(schema.reactions)
          .where(eq(schema.reactions.targetId, c.id));
      }
      await db.delete(schema.comments).where(eq(schema.comments.targetId, args.id));
      const postReactions = (await db.select().from(schema.reactions))
        .filter((r) => r.targetType === "post" && r.targetId === args.id);
      for (const r of postReactions) await db.delete(schema.reactions).where(eq(schema.reactions.id, r.id));
      await db.delete(schema.posts).where(eq(schema.posts.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  react: defineAction({
    description: "Adds, changes, or removes the signed-in user's reaction on a post, product, or comment.",
    request: z.object({
      token: tokenField,
      targetType: z.enum(["post", "product", "comment", "offer"]),
      targetId: z.number().int().positive(),
      kind: z.enum(["like", "love", "wow", "haha", "sad"]),
    }),
    response: z.object({
      ok: z.boolean(),
      reactions: z.array(z.object({
        targetType: z.enum(["post", "product", "comment", "offer"]), targetId: z.number(),
        kind: z.enum(["like", "love", "wow", "haha", "sad"]), count: z.number(), mine: z.boolean(),
      })),
    }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [mine] = await db.select().from(schema.reactions).where(and(
        eq(schema.reactions.userId, me.id),
        eq(schema.reactions.targetType, args.targetType),
        eq(schema.reactions.targetId, args.targetId),
      ));
      if (mine && mine.kind === args.kind) {
        await db.delete(schema.reactions).where(eq(schema.reactions.id, mine.id));
      } else if (mine) {
        await db.update(schema.reactions).set({ kind: args.kind }).where(eq(schema.reactions.id, mine.id));
      } else {
        await db.insert(schema.reactions).values({
          userId: me.id, targetType: args.targetType, targetId: args.targetId, kind: args.kind,
        });
      }
      const rows = await db.select().from(schema.reactions).where(and(
        eq(schema.reactions.targetType, args.targetType),
        eq(schema.reactions.targetId, args.targetId),
      ));
      const summary = new Map<string, { targetType: typeof args.targetType; targetId: number; kind: typeof args.kind; count: number; mine: boolean }>();
      for (const r of rows) {
        const entry = summary.get(r.kind) ?? { targetType: args.targetType, targetId: args.targetId, kind: r.kind, count: 0, mine: false };
        entry.count += 1;
        if (r.userId === me.id) entry.mine = true;
        summary.set(r.kind, entry);
      }
      return { ok: true, reactions: [...summary.values()] };
    },
  }),

  addComment: defineAction({
    description: "Adds a comment or reply on a post or product; notifies admins and the parent author.",
    request: z.object({
      token: tokenField,
      targetType: z.enum(["post", "product", "offer"]),
      targetId: z.number().int().positive(),
      parentId: z.number().int().positive().nullable().default(null),
      body: z.string().trim().min(1, "اكتب تعليقك").max(1000),
    }),
    response: z.object({
      ok: z.boolean(),
      comment: z.object({
        id: z.number(), targetType: z.enum(["post", "product", "offer"]), targetId: z.number(),
        parentId: z.number().nullable(), body: z.string(), hidden: z.boolean(),
        createdAt: z.string(), author: authorSchema,
      }),
    }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [comment] = await db.insert(schema.comments).values({
        userId: me.id, targetType: args.targetType, targetId: args.targetId,
        parentId: args.parentId, body: args.body.trim(),
      }).returning();
      const where = args.targetType === "post" ? "على منشور" : args.targetType === "offer" ? "على عرض" : "على منتج";
      notifyAdminsBg(db, "comment", `تعليق جديد من ${me.name} ${where}: ${args.body.trim().slice(0, 80)}`, me.id);
      if (args.parentId) {
        const parentId = args.parentId;
        void (async () => {
          const [parent] = await db.select().from(schema.comments).where(eq(schema.comments.id, parentId));
          if (parent && parent.userId !== me.id) {
            await db.insert(schema.notifications).values({
              userId: parent.userId, kind: "reply",
              text: `ردّ ${me.name} على تعليقك: ${args.body.trim().slice(0, 80)}`,
            });
          }
        })().catch(() => {});
      }
      return {
        ok: true,
        comment: {
          id: comment!.id, targetType: comment!.targetType, targetId: comment!.targetId,
          parentId: comment!.parentId, body: comment!.body, hidden: comment!.hidden === 1,
          createdAt: comment!.createdAt.toISOString(),
          author: { id: me.id, name: me.name, role: me.role, avatarUrl: await avatarUrlOf(ctx, me) },
        },
      };
    },
  }),

  deleteComment: defineAction({
    description: "Deletes a comment and its replies — admin can delete any, users only their own.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [comment] = await db.select().from(schema.comments).where(eq(schema.comments.id, args.id));
      if (!comment) return { ok: true };
      if (me.role !== "admin" && comment.userId !== me.id) {
        throw new Error("يمكنك حذف تعليقاتك فقط");
      }
      const replies = await db.select().from(schema.comments).where(eq(schema.comments.parentId, args.id));
      for (const r of replies) {
        const rs = (await db.select().from(schema.reactions))
          .filter((x) => x.targetType === "comment" && x.targetId === r.id);
        for (const x of rs) await db.delete(schema.reactions).where(eq(schema.reactions.id, x.id));
        await db.delete(schema.comments).where(eq(schema.comments.id, r.id));
      }
      const own = (await db.select().from(schema.reactions))
        .filter((x) => x.targetType === "comment" && x.targetId === args.id);
      for (const x of own) await db.delete(schema.reactions).where(eq(schema.reactions.id, x.id));
      await db.delete(schema.comments).where(eq(schema.comments.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setCommentHidden: defineAction({
    description: "Admin only: hides or unhides a comment.",
    request: z.object({ token: tokenField, id: z.number().int().positive(), hidden: z.boolean() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.update(schema.comments).set({ hidden: args.hidden ? 1 : 0 }).where(eq(schema.comments.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminEditComment: defineAction({
    description: "Admin only: edits the text of any comment (moderation).",
    request: z.object({
      token: tokenField, id: z.number().int().positive(),
      body: z.string().trim().min(1, "اكتب نص التعليق").max(2000),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.update(schema.comments).set({ body: args.body.trim() }).where(eq(schema.comments.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  banUser: defineAction({
    description: "Admin only: bans or unbans a user account; banned users cannot log in or interact.",
    request: z.object({ token: tokenField, userId: z.number().int().positive(), banned: z.boolean() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      const me = await requireAdmin(ctx, args.token);
      if (args.userId === me.id) throw new Error("لا يمكنك حظر حسابك بنفسك");
      const db = ctx.db<typeof schema>();
      const [target] = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      if (!target) throw new Error("المستخدم غير موجود");
      if (args.banned && target.role === "admin") {
        const admins = await db.select().from(schema.users).where(eq(schema.users.role, "admin"));
        if (admins.length <= 1) throw new Error("لا يمكن حظر آخر مدير في المتجر");
      }
      await db.update(schema.users).set({ banned: args.banned ? 1 : 0 }).where(eq(schema.users.id, args.userId));
      if (args.banned) await db.delete(schema.sessions).where(eq(schema.sessions.userId, args.userId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  toggleFollow: defineAction({
    description: "Ensures the signed-in user follows the store. Following is permanent for registered accounts — this never unfollows.",
    request: z.object({ token: tokenField }),
    response: z.object({ following: z.boolean() }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.follows).where(eq(schema.follows.userId, me.id));
      if (existing) return { following: true };
      await db.insert(schema.follows).values({ userId: me.id });
      await notifyAdmins(db, "follow", `${me.name} بدأ بمتابعة المتجر`, me.id);
      ctx.invalidateQueries();
      return { following: true };
    },
  }),

  markNotificationsRead: defineAction({
    description: "Marks all of the signed-in user's notifications as read.",
    request: z.object({ token: tokenField }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.update(schema.notifications).set({ isRead: 1 }).where(eq(schema.notifications.userId, me.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  uploadVideo: defineAction({
    description: "Admin only: uploads a video (MP4/WebM, up to ~22MB) to owned blob storage for posts, products, or ads.",
    request: z.object({
      token: tokenField,
      dataBase64: z.string().min(10).max(30_000_000),
      mimeType: z.string().max(60),
    }),
    response: z.object({ key: z.string(), url: z.string() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      if (!["video/mp4", "video/webm", "video/quicktime"].includes(args.mimeType)) {
        throw new Error("الفيديو يجب أن يكون MP4 أو WebM");
      }
      const binary = atob(args.dataBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const ext = args.mimeType === "video/webm" ? "webm" : "mp4";
      const key = `videos/${Date.now()}-${randomHex(6)}.${ext}`;
      await ctx.blobs.put(key, bytes, { contentType: args.mimeType });
      return { key, url: await ctx.blobs.getUrl(key) };
    },
  }),

  saveVideoAd: defineAction({
    description: "Admin only: creates or updates a video advertisement (uploaded video or direct video link).",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive().nullable().default(null),
      title: z.string().trim().min(2, "اكتب عنوان الإعلان").max(160),
      videoBlobKey: z.string().max(200).nullable().default(null),
      videoUrl: z.string().trim().max(600).default(""),
      ctaLabel: z.string().trim().max(60).default(""),
      ctaUrl: z.string().trim().max(600).default(""),
      active: z.boolean().default(true),
      sortOrder: z.number().int().min(0).max(999).default(0),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      if (!args.videoBlobKey && !args.videoUrl.trim()) {
        throw new Error("ارفع فيديو الإعلان أو ضع رابط فيديو مباشر");
      }
      if (args.videoUrl.trim() && !/^https:\/\//.test(args.videoUrl.trim())) {
        throw new Error("رابط الفيديو يجب أن يبدأ بـ https://");
      }
      const db = ctx.db<typeof schema>();
      const values = {
        title: args.title.trim(), videoBlobKey: args.videoBlobKey,
        videoUrl: args.videoUrl.trim(), ctaLabel: args.ctaLabel.trim(),
        ctaUrl: args.ctaUrl.trim(), active: args.active ? 1 : 0, sortOrder: args.sortOrder,
      };
      if (args.id) await db.update(schema.videoAds).set(values).where(eq(schema.videoAds.id, args.id));
      else await db.insert(schema.videoAds).values(values);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteVideoAd: defineAction({
    description: "Admin only: deletes a video advertisement.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.videoAds).where(eq(schema.videoAds.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  createBooking: defineAction({
    description: "Books a shop visit (name, phone, date/time, interest); notifies admins.",
    request: z.object({
      token: tokenField,
      customerName: z.string().trim().min(2, "اكتب اسمك").max(80),
      customerPhone: z.string().trim().min(5, "اكتب رقم هاتفك").max(30),
      region: z.string().trim().max(80).default(""),
      visitDate: z.string().trim().min(8, "اختر تاريخ الزيارة").max(20),
      visitTime: z.string().trim().max(20).default(""),
      interest: z.string().trim().max(80).default(""),
      note: z.string().trim().max(500).default(""),
    }),
    response: z.object({ ok: z.literal(true), order: orderSchema }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token); // لا زائر — الطلب للمسجّلين فقط
      const db = ctx.db<typeof schema>();
      const region = await captureRegion(db, me, args.region);
      const [bk] = await db.insert(schema.bookings).values({
        userId: me.id, customerName: args.customerName.trim(),
        customerPhone: args.customerPhone.trim(), region, visitDate: args.visitDate.trim(),
        visitTime: args.visitTime.trim(), interest: args.interest.trim(), note: args.note.trim(),
      }).returning();
      const order = await createOrder(db, {
        kind: "booking", refKind: "booking", refId: bk?.id ?? null,
        userId: me.id, customerName: args.customerName.trim(), customerPhone: args.customerPhone.trim(),
        title: "حجز زيارة المحل",
        details: [
          region ? `المدينة / المنطقة: ${region}` : "",
          `تاريخ الزيارة: ${args.visitDate.trim()}`,
          args.visitTime.trim() ? `الوقت: ${args.visitTime.trim()}` : "",
          args.interest.trim() ? `الاهتمام: ${args.interest.trim()}` : "",
          args.note.trim() ? `ملاحظة: ${args.note.trim()}` : "",
        ].filter(Boolean).join("\n"),
        priceText: "",
      });
      await notifyAdmins(db, "booking",
        `حجز زيارة جديد ${order.orderNumber}: ${args.customerName.trim()} — ${args.visitDate.trim()} ${args.visitTime.trim()}${args.interest.trim() ? ` (${args.interest.trim()})` : ""}`);
      ctx.invalidateQueries();
      return { ok: true as const, order: orderOut(order) };
    },
  }),

  createCurtainOrder: defineAction({
    description: "Saves a curtain-calculator order with measurements and issues a luxury order card number.",
    request: z.object({
      token: tokenField,
      customerName: z.string().trim().max(80).default(""),
      customerPhone: z.string().trim().max(30).default(""),
      region: z.string().trim().max(80).default(""),
      width: z.number().min(1).max(100000),
      height: z.number().min(1).max(100000),
      factor: z.number().min(0.5).max(10),
      panels: z.number().int().min(1).max(20),
      totalMeters: z.number().min(0).max(100000),
      rodLength: z.number().min(0).max(1000),
    }),
    response: z.object({ ok: z.literal(true), order: orderSchema }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token); // لا زائر — الطلب للمسجّلين فقط
      const db = ctx.db<typeof schema>();
      const name = args.customerName.trim() || me.name;
      const phone = args.customerPhone.trim() || me.phone;
      const region = await captureRegion(db, me, args.region);
      const details = [
        region ? `المدينة / المنطقة: ${region}` : "",
        `عرض النافذة: ${args.width} سم`,
        `الارتفاع: ${args.height} سم`,
        `معامل الكسرات: ${args.factor}×`,
        `عدد القطع: ${args.panels}`,
        `القماش المقترح: ${args.totalMeters.toFixed(1)} متر (بعرض قماش 140 سم)`,
        `طول القضيب المقترح: ${args.rodLength.toFixed(2)} متر`,
      ].filter(Boolean).join("\n");
      const [inq] = await db.insert(schema.inquiries).values({
        userId: me.id, productId: null,
        productName: "ستائر — قياس من الحاسبة",
        customerName: name, customerPhone: phone, region, message: details,
      }).returning();
      const order = await createOrder(db, {
        kind: "curtain", refKind: "inquiry", refId: inq?.id ?? null,
        userId: me.id, customerName: name, customerPhone: phone,
        title: "استفسار عن ستائر", details, priceText: "",
      });
      await notifyAdmins(db, "inquiry", `طلب ستائر جديد ${order.orderNumber} من ${name}`);
      ctx.invalidateQueries();
      return { ok: true as const, order: orderOut(order) };
    },
  }),

  setBookingStatus: defineAction({
    description: "Admin only: confirms, cancels, or completes a shop visit booking.",
    request: z.object({
      token: tokenField, id: z.number().int().positive(),
      status: z.enum(["new", "confirmed", "cancelled", "done"]),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.update(schema.bookings).set({ status: args.status }).where(eq(schema.bookings.id, args.id));
      const mapped = args.status === "confirmed" ? "contacted"
        : args.status === "done" ? "completed"
        : args.status === "cancelled" ? "cancelled" : "review";
      const ords = await db.select().from(schema.orders).where(eq(schema.orders.refId, args.id));
      for (const o of ords.filter((x) => x.refKind === "booking")) {
        await db.update(schema.orders).set({ status: mapped, updatedAt: new Date() })
          .where(eq(schema.orders.id, o.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteBooking: defineAction({
    description: "Admin only: deletes a shop visit booking.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.bookings).where(eq(schema.bookings.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveGalleryPhoto: defineAction({
    description: "Admin only: adds or updates a shop gallery photo (uploaded image blob).",
    request: z.object({
      token: tokenField,
      id: z.number().int().positive().nullable().default(null),
      imageBlobKey: z.string().min(1).max(200),
      caption: z.string().trim().max(160).default(""),
      sortOrder: z.number().int().min(0).max(999).default(0),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const values = { imageBlobKey: args.imageBlobKey, caption: args.caption.trim(), sortOrder: args.sortOrder };
      if (args.id) await db.update(schema.galleryPhotos).set(values).where(eq(schema.galleryPhotos.id, args.id));
      else await db.insert(schema.galleryPhotos).values(values);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteGalleryPhoto: defineAction({
    description: "Admin only: deletes a shop gallery photo.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.galleryPhotos).where(eq(schema.galleryPhotos.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  rate: defineAction({
    description: "Rates a product, post, or gallery photo 1-5 stars with optional written review; one rating per user, changeable.",
    request: z.object({
      token: tokenField,
      targetType: z.enum(["product", "post", "gallery", "offer"]),
      targetId: z.number().int().positive(),
      stars: z.number().int().min(1, "اختر من نجمة إلى خمس نجوم").max(5),
      review: z.string().trim().max(600).default(""),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [mine] = await db.select().from(schema.ratings).where(and(
        eq(schema.ratings.userId, me.id),
        eq(schema.ratings.targetType, args.targetType),
        eq(schema.ratings.targetId, args.targetId),
      ));
      if (mine) {
        await db.update(schema.ratings)
          .set({ stars: args.stars, review: args.review.trim(), updatedAt: new Date() })
          .where(eq(schema.ratings.id, mine.id));
      } else {
        await db.insert(schema.ratings).values({
          userId: me.id, targetType: args.targetType, targetId: args.targetId,
          stars: args.stars, review: args.review.trim(),
        });
        notifyAdminsBg(db, "rating",
          `تقييم جديد ${args.stars} نجوم من ${me.name}${args.review.trim() ? `: ${args.review.trim().slice(0, 80)}` : ""}`, me.id);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteRating: defineAction({
    description: "Admin only: deletes a star rating/review.",
    request: z.object({ token: tokenField, id: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.ratings).where(eq(schema.ratings.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setRatingHidden: defineAction({
    description: "Admin only: hides or unhides a star rating/review.",
    request: z.object({ token: tokenField, id: z.number().int().positive(), hidden: z.boolean() }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.update(schema.ratings).set({ hidden: args.hidden ? 1 : 0 }).where(eq(schema.ratings.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminEditRating: defineAction({
    description: "Admin only: edits a star rating's stars and/or written review (moderation).",
    request: z.object({
      token: tokenField, id: z.number().int().positive(),
      stars: z.number().int().min(1).max(5),
      review: z.string().trim().max(2000).default(""),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.update(schema.ratings)
        .set({ stars: args.stars, review: args.review.trim(), updatedAt: new Date() })
        .where(eq(schema.ratings.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  uploadAvatar: defineAction({
    description: "Uploads the signed-in user's profile photo.",
    request: z.object({
      token: tokenField,
      dataBase64: z.string().min(10).max(8_000_000),
      mimeType: z.string().max(60),
    }),
    response: z.object({ url: z.string() }),
    async handler(ctx, args) {
      const me = await requireUser(ctx, args.token);
      if (!["image/jpeg", "image/png", "image/webp"].includes(args.mimeType)) {
        throw new Error("الصورة يجب أن تكون JPG أو PNG أو WebP");
      }
      const binary = atob(args.dataBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const ext = args.mimeType.split("/")[1] ?? "jpg";
      const key = `avatars/${me.id}-${Date.now()}.${ext}`;
      await ctx.blobs.put(key, bytes, { contentType: args.mimeType });
      const db = ctx.db<typeof schema>();
      await db.update(schema.users).set({ avatarBlobKey: key }).where(eq(schema.users.id, me.id));
      ctx.invalidateQueries();
      return { url: await ctx.blobs.getUrl(key) };
    },
  }),

  /* ---------- إشعارات الهاتف (Web Push) ---------- */

  getPushPublicKey: defineAction({
    description: "Returns the VAPID public key for Web Push subscription. Requires a valid session.",
    request: z.object({ token: tokenField }),
    response: z.object({ publicKey: z.string() }),
    async handler(ctx, args) {
      await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const keys = await vapidKeys(db);
      return { publicKey: keys.publicKey };
    },
  }),

  savePushSubscription: defineAction({
    description: "Saves this device's Web Push subscription for the signed-in user (admins receive order/inquiry/booking/comment/registration alerts).",
    request: z.object({
      token: tokenField,
      endpoint: z.string().url().max(2000),
      p256dh: z.string().min(10).max(500),
      auth: z.string().min(5).max(500),
    }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const keys = JSON.stringify({ p256dh: args.p256dh, auth: args.auth });
      await db
        .insert(schema.pushSubscriptions)
        .values({ userId: me.id, endpoint: args.endpoint, keys })
        .onConflictDoUpdate({
          target: schema.pushSubscriptions.endpoint,
          set: { userId: me.id, keys },
        });
      return { ok: true };
    },
  }),

  deletePushSubscription: defineAction({
    description: "Removes this device's Web Push subscription for the signed-in user.",
    request: z.object({ token: tokenField, endpoint: z.string().url().max(2000) }),
    response: okSchema,
    async handler(ctx, args): Promise<z.infer<typeof okSchema>> {
      const me = await requireUser(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .select()
        .from(schema.pushSubscriptions)
        .where(eq(schema.pushSubscriptions.endpoint, args.endpoint));
      if (row && row.userId === me.id) {
        await db
          .delete(schema.pushSubscriptions)
          .where(eq(schema.pushSubscriptions.id, row.id));
      }
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
