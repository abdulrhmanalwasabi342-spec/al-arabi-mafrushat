import { createContext, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import {
Home, LayoutGrid, Heart, User, ShieldCheck, Search, Phone, MessageCircle, MapPin, Clock,
Star, X, Plus, Pencil, Trash2, Check, ChevronLeft, ChevronDown, Tag, Package, Users, Inbox, Settings,
Crown, LogOut, Camera, Facebook, Share2, CalendarCheck, Ruler, Images, LocateFixed, Play,
Pause, Volume2, VolumeX, Clapperboard, Navigation, CircleHelp, Info, Sparkles, Menu, Eye, EyeOff,
Store, Newspaper, Percent, ShoppingBag, Copy, Link2, Sofa, ClipboardList,
Activity, Lightbulb, TrendingUp, BellRing, ChartColumn,
Flame, Trophy, History, ThumbsUp, Bookmark, Send,
type LucideIcon,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
/* الخريطة (Leaflet) تُحمّل كجزء منفصل عند فتح صفحة الخريطة فقط،
   فلا تُثقل بداية الموقع ولا التنقل بين الصفحات */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let L: any = null;
let leafletPromise: Promise<void> | null = null;
function loadLeaflet(): Promise<void> {
  if (L) return Promise.resolve();
  if (!leafletPromise) {
    leafletPromise = (async () => {
      const [mod] = await Promise.all([
        import("leaflet"),
        import("leaflet/dist/leaflet.css"),
      ]);
      L = (mod as { default?: unknown }).default ?? mod;
    })();
  }
  return leafletPromise;
}
import logoImg from "./assets/logo.jpg";
import majlis1 from "./assets/majlis1.jpg";
import majlis2 from "./assets/majlis2.jpg";
import moroccan1 from "./assets/moroccan1.jpg";
import sofa1 from "./assets/sofa1.jpg";
import sofa2 from "./assets/sofa2.jpg";
import curtains1 from "./assets/curtains1.jpg";
import curtains2 from "./assets/curtains2.jpg";

const FIELDS = actionFields<typeof Actions>();

/* تسجيل الدخول عبر جوجل — Client ID علني، والتحقق كله في الخادم */
const GOOGLE_CLIENT_ID =
  "847187872455-13j728l2lpuj1m9408hm7gau4hdflbnb.apps.googleusercontent.com";

type GoogleIdApi = {
  initialize: (config: Record<string, unknown>) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
};
declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdApi } };
  }
}

let googleScriptPromise: Promise<void> | null = null;
function loadGoogleIdentity(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (googleScriptPromise) return googleScriptPromise;
  googleScriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      googleScriptPromise = null;
      reject(new Error("google script failed"));
    };
    document.head.appendChild(script);
  });
  return googleScriptPromise;
}

function GoogleG({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  );
}

const ASSETS: Record<string, string> = { majlis1, majlis2, moroccan1, sofa1, sofa2, curtains1, curtains2 };
const ASSET_LABELS: Record<string, string> = {
  majlis1: "مجلس ذهبي", majlis2: "مجلس قطني", moroccan1: "مجلس مغربي",
  sofa1: "انتريه كلاسيكي", sofa2: "طقم كنب", curtains1: "ستائر فاخرة",
  curtains2: "ستائر ومجلس",
};

/* القلب أحمر دائمًا عند الإعجاب/المفضلة — لا أزرق أبدًا */
const HEART_RED = "#e11d48";
type Store = ApiResponse<typeof api, "getStorefront">;
type Product = Store["products"][number];
type AdminData = ApiResponse<typeof api, "adminOverview">;

/* ===== سرعة التفاعل: تحديث فوري في الواجهة عند اللمس =====
   الإعجاب/التعليق/التقييم يظهر فورًا من ذاكرة الاستعلامات، والخادم
   يؤكد في الخلفية بردٍّ صغير — بلا إعادة جلب المنشورات/المتجر/الإدارة
   بعد كل ضغطة (كانت مئات الكيلوبايتات على شبكة بطيئة). عند الخطأ
   يتراجع التحديث ويظهر تنبيه. */
type ReactionRow = { targetType: string; targetId: number; kind: string; count: number; mine: boolean };
type SocialCache = {
  reactions: ReactionRow[];
  comments: { id: number; targetType: string; targetId: number; parentId: number | null; body: string; hidden: boolean; createdAt: string; author: { id: number; name: string; role: string; avatarUrl: string | null } }[];
  posts: { id: number; isNewForMe: boolean }[];
  ratings: { targetType: string; targetId: number; avg: number; count: number; mine: number; myReview: string }[];
};
type QcLike = ReturnType<typeof useQueryClient>;

function patchSocial(qc: QcLike, fn: (old: SocialCache) => SocialCache) {
  for (const [key, data] of qc.getQueriesData<SocialCache>({ queryKey: ["social"] })) {
    if (data) qc.setQueryData(key, fn(data));
  }
}
function patchStore(qc: QcLike, fn: (old: Store) => Store) {
  for (const [key, data] of qc.getQueriesData<Store>({ queryKey: ["storefront"] })) {
    if (data) qc.setQueryData(key, fn(data));
  }
}

/* تبديل تفاعلي متفائل: يعيد دالة التراجع عند فشل الخادم */
function optimisticReact(qc: QcLike, targetType: string, targetId: number, kind: string): () => void {
  let snapshot: ReactionRow[] | null = null;
  patchSocial(qc, (old) => {
    snapshot = old.reactions;
    const rows = old.reactions.map((r) => ({ ...r }));
    const mine = rows.find((r) => r.targetType === targetType && r.targetId === targetId && r.mine);
    if (mine && mine.kind === kind) {
      mine.count -= 1; mine.mine = false;
    } else {
      if (mine) { mine.count -= 1; mine.mine = false; }
      const row = rows.find((r) => r.targetType === targetType && r.targetId === targetId && r.kind === kind);
      if (row) { row.count += 1; row.mine = true; }
      else rows.push({ targetType, targetId, kind, count: 1, mine: true });
    }
    return { ...old, reactions: rows.filter((r) => r.count > 0 || r.mine) };
  });
  return () => { if (snapshot) { const snap = snapshot; patchSocial(qc, (old) => ({ ...old, reactions: snap })); } };
}

const reactInFlight = new Set<string>();
async function doReact(
  qc: QcLike, token: string | null, notify: (m: string) => void,
  targetType: "post" | "product" | "comment" | "offer", targetId: number, kind: string,
) {
  if (!token || !targetId) return;
  const guard = `${targetType}:${targetId}`;
  if (reactInFlight.has(guard)) return; // ضغطة مزدوجة سريعة لا تُرسل مرتين
  reactInFlight.add(guard);
  const rollback = optimisticReact(qc, targetType, targetId, kind);
  try {
    const res = await api.react({ token, targetType, targetId, kind: kind as "like" });
    // تأكيد الخادم: استبدل صفوف هذا الهدف فقط بالحقيقة
    patchSocial(qc, (old) => ({
      ...old,
      reactions: [
        ...old.reactions.filter((r) => !(r.targetType === targetType && r.targetId === targetId)),
        ...res.reactions,
      ],
    }));
  } catch (e) {
    rollback();
    notify(e instanceof Error ? e.message : "تعذر التفاعل");
  } finally {
    reactInFlight.delete(guard);
  }
}

/* تعليق متفائل: يظهر فورًا، ثم يُستبدل بنسخة الخادم أو يُحذف عند الخطأ */
function optimisticComment(qc: QcLike, comment: SocialCache["comments"][number]) {
  patchSocial(qc, (old) => ({ ...old, comments: [...old.comments, comment] }));
}
function settleComment(qc: QcLike, tempId: number, real: SocialCache["comments"][number] | null) {
  patchSocial(qc, (old) => ({
    ...old,
    comments: real
      ? old.comments.map((c) => (c.id === tempId ? real : c))
      : old.comments.filter((c) => c.id !== tempId),
  }));
}

/* فتح عنصر يزيل «جديد» محليًا فورًا بلا إعادة جلب أي شيء */
function patchSeenLocal(qc: QcLike, itemType: string, itemId: number) {
  patchSocial(qc, (old) => ({
    ...old,
    posts: old.posts.map((po) => (itemType === "post" && po.id === itemId ? { ...po, isNewForMe: false } : po)),
  }));
  patchStore(qc, (old) => ({
    ...old,
    unseenCount: Math.max(0, old.unseenCount - 1),
    products: old.products.map((pr) => (itemType === "product" && pr.id === itemId ? { ...pr, isNewForMe: false } : pr)),
    offers: old.offers.map((o) => (itemType === "offer" && o.id === itemId ? { ...o, isNewForMe: false } : o)),
  }));
}


type View =
  | { kind: "home" }
  | { kind: "catalog"; categoryId: number | null }
  | { kind: "product"; id: number }
  | { kind: "favorites" }
  | { kind: "feed" }
  | { kind: "notifications" }
  | { kind: "account" }
  | { kind: "about" }
  | { kind: "contact" }
  | { kind: "offers" }
  | { kind: "faq" }
  | { kind: "booking" }
  | { kind: "gallery" }
  | { kind: "curtains" }
  | { kind: "admin" };

/* أيقونات خطية رفيعة موحدة (Lucide) — ذهبية على الداكن، أطراف مستديرة،
   لا دوائر ولا مربعات عامة؛ واتساب برسمه الأصلي المعروف */
const LUCIDE: Record<string, LucideIcon> = {
  home: Home, grid: LayoutGrid, heart: Heart, user: User, shield: ShieldCheck,
  search: Search, phone: Phone, chat: MessageCircle, pin: MapPin, clock: Clock,
  star: Star, x: X, plus: Plus, edit: Pencil, trash: Trash2, check: Check,
  back: ChevronLeft, down: ChevronDown, tag: Tag, box: Package, users: Users, inbox: Inbox,
  settings: Settings, crown: Crown, logout: LogOut, camera: Camera, fb: Facebook,
  share: Share2, calendar: CalendarCheck, ruler: Ruler, gallery: Images,
  locate: LocateFixed, play: Play, pause: Pause, volume: Volume2, mute: VolumeX,
  video: Clapperboard, directions: Navigation, help: CircleHelp, info: Info,
  sparkle: Sparkles, menu: Menu, eye: Eye, eyeOff: EyeOff, store: Store, newspaper: Newspaper,
  percent: Percent, bag: ShoppingBag, copy: Copy, link: Link2, sofa: Sofa,
  clipboard: ClipboardList, activity: Activity, bulb: Lightbulb,
  trend: TrendingUp, bell: BellRing, chart: ChartColumn,
  flame: Flame, trophy: Trophy, history: History, thumbs: ThumbsUp,
  bookmark: Bookmark, send: Send,
};
/* مسارات خطية لبطاقة الطلب على الكانفس (نفس أسلوب Lucide) */
const CANVAS_ICONS: Record<string, string> = {
  chat: "M7.9 20A9 9 0 1 0 4 16.1L2 22Z",
  phone: "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z",
  pin: "M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
};
const WHATSAPP_PATH = "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z";

function Icon({ name, size = 22, filled = false }: { name: string; size?: number; filled?: boolean }) {
  if (name === "whats") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" className="shrink-0">
        <path d={WHATSAPP_PATH} />
      </svg>
    );
  }
  const Cmp = LUCIDE[name] ?? Sparkles;
  return <Cmp size={size} strokeWidth={1.9} fill={filled ? "currentColor" : "none"} aria-hidden="true" className="shrink-0" />;
}

// السعر اختياري وقت النشر: يظهر فقط إذا كتبه الأدمن وفعّل «إظهار السعر»
function shownPrice(price: number | null | undefined, currency: string, showPrice: boolean): string | null {
  if (!showPrice || price == null || price <= 0) return null;
  return `${price.toLocaleString("en-US")} ${currency}`;
}
function hasPrice(p: Product): boolean {
  return shownPrice(p.price, p.currency, p.showPrice) != null;
}
function priceText(p: Product): string {
  return shownPrice(p.price, p.currency, p.showPrice) ?? "السعر عند التواصل";
}
function offerPriceText(o: { price: number | null; currency: string; showPrice: boolean; priceNote: string }): string | null {
  if (!o.showPrice) return null;
  return shownPrice(o.price, o.currency, true) ?? (o.priceNote.trim() || null);
}
function productImage(p: Product): string | null {
  if (p.imageUrl) return p.imageUrl;
  if (p.imageAsset) return ASSETS[p.imageAsset] ?? null;
  return null;
}
type Category = Store["categories"][number];
function categoryImage(cat: Category): string | null {
  return cat.imageUrl ?? (cat.imageAsset ? ASSETS[cat.imageAsset] ?? null : null);
}
function waLink(whatsapp: string, text: string): string {
  return `https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

/* ---------- رسائل واتساب مصممة ومرتبة ----------
   قالب واحد أنيق لكل رسائل الموقع: عنوان عريض بإيموجي، خطوط فاصلة،
   أقسام بعناوين، معلومة واحدة في كل سطر، وأرقام لاتينية واضحة. */
const WA_SEP = "━━━━━━━━━━━━";
const WA_STORE = "العربي للمفروشات";
const WA_ADDRESS = "صنعاء — شارع 16، القبة الخضراء، الموازي لشارع هايل";

// أرقام لاتينية دائمًا، ونزع رموز تنسيق واتساب من نصوص المستخدم حتى لا تكسر القالب
function waClean(v: string | number | undefined | null): string {
  return String(v ?? "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[*_~`]/g, "")
    .trim();
}

type WaSection = { emoji: string; title: string; lines: (string | false | undefined | null)[] };
type WaOpts = {
  storeName?: string; address?: string; contact?: string; phone?: string; orderNumber?: string;
  /* رابط مباشر للعنصر يظهر في الرسالة قبل التذييل لسهولة الوصول إليه */
  link?: string; linkLabel?: string;
};

/* ---------- روابط مباشرة للعناصر ----------
   لكل منتج/منشور/عرض/صورة معرض رابط ثابت: عنوان الموقع الحالي + #product=ID
   (أو post/offer/gallery). فتح الرابط بعد تسجيل الدخول يأخذك للعنصر نفسه
   ويفتحه، ويُضمَّن الرابط في رسائل الواتساب والمشاركة ونسخ الرابط. */
type ItemKind = "product" | "post" | "offer" | "gallery";
const ITEM_LINK_LABELS: Record<ItemKind, string> = {
  product: "رابط المنتج", post: "رابط المنشور", offer: "رابط العرض", gallery: "رابط الصورة",
};
function itemLink(kind: ItemKind, id: number): string {
  try {
    const path = window.location.pathname.replace(/index\.html$/, "");
    return `${window.location.origin}${path}#${kind}=${id}`;
  } catch {
    return `#${kind}=${id}`;
  }
}
function parseItemHash(): { kind: ItemKind; id: number } | null {
  try {
    const m = window.location.hash.match(/^#(product|post|offer|gallery)=(\d+)$/);
    if (!m) return null;
    return { kind: m[1] as ItemKind, id: Number(m[2]) };
  } catch { return null; }
}
function setItemHash(kind: ItemKind, id: number) {
  try {
    const next = `#${kind}=${id}`;
    if (window.location.hash !== next) {
      /* الحفاظ على حالة السجل (مؤشر الرجوع) عند تحديث الرابط */
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${next}`);
    }
  } catch { /* ignore */ }
}

/* حوار/طبقة محلية (بطاقة طلب، معاينة): فتحها يضيف مدخلًا في سجل المتصفح،
   فزر رجوع الجهاز يغلقها وحدها ويبقى المستخدم في صفحته وموضعه،
   وزر الإغلاق داخلها يرجع بالسجل نفسه حتى لا يبقى مدخل وهمي */
function useHistoryLayer(open: boolean, onClose: () => void): () => void {
  const idRef = useRef(`layer-${Math.random().toString(36).slice(2, 10)}`);
  const pushedRef = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (open && !pushedRef.current) {
      pushedRef.current = true;
      try {
        window.history.pushState({ alarabiLayer: idRef.current }, "",
          `${window.location.pathname}${window.location.search}${window.location.hash}`);
      } catch { /* ignore */ }
    }
    if (!open) pushedRef.current = false;
  }, [open]);
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const layer = (e.state as { alarabiLayer?: string } | null)?.alarabiLayer;
      if (layer === idRef.current) { pushedRef.current = true; return; }
      if (pushedRef.current) { pushedRef.current = false; closeRef.current(); }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return () => { if (pushedRef.current) window.history.back(); else onClose(); };
}

// رقم دولي مقروء بمجموعات: +967 778 090 949
function formatIntlPhone(v: string | undefined | null): string {
  const d = String(v ?? "").replace(/\D/g, "");
  if (d.startsWith("967") && d.length === 12) return `+967 ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}`;
  return d ? `+${d}` : "";
}

function waMessage(o: {
  emoji: string; title: string; greeting?: string;
  sections?: WaSection[]; closing?: string;
} & WaOpts): string {
  const out: string[] = [`${o.emoji} *${waClean(o.title)}*`];
  if (o.orderNumber) out.push(`🧾 رقم الطلب: *${waClean(o.orderNumber)}*`);
  if (o.greeting) out.push(waClean(o.greeting));
  for (const s of o.sections ?? []) {
    const lines = s.lines.filter((l): l is string => Boolean(l && String(l).trim()));
    if (!lines.length) continue;
    out.push(WA_SEP, `${s.emoji} *${waClean(s.title)}*`);
    for (const l of lines) out.push(/^\s/.test(l) || /^(•|\d+\.)/.test(l) ? l : `• ${l}`);
  }
  if (o.closing) out.push(WA_SEP, `💬 ${waClean(o.closing)}`);
  /* رابط العنصر كما هو دون تنقية حتى لا تفسد رموزه */
  if (o.link) out.push(`🔗 ${o.linkLabel || "رابط العنصر"}: ${o.link}`);
  out.push(`📍 ${waClean(o.address || WA_ADDRESS)}`);
  const numbers = [
    o.contact ? `واتساب: ${formatIntlPhone(o.contact)}` : null,
    o.phone ? `اتصال: ${waClean(o.phone)}` : null,
  ].filter(Boolean);
  if (numbers.length) out.push(numbers.join("  ✦  "));
  return out.join("\n");
}

const waTitle = (what: string, o: WaOpts) => `${what} — ${o.storeName || WA_STORE}`;

// رسالة عامة: تواصل / استفسار / سؤال
function waGeneral(topic: string, o: WaOpts & { emoji?: string; title?: string } = {}): string {
  return waMessage({
    emoji: o.emoji ?? "🛋️",
    title: waTitle(o.title ?? "استفسار", o),
    greeting: "السلام عليكم ورحمة الله وبركاته،",
    closing: topic,
    link: o.link, linkLabel: o.linkLabel,
    address: o.address, contact: o.contact, phone: o.phone,
  });
}

type WaRating = { avg: number; count: number } | undefined;
const waRatingLine = (r: WaRating) =>
  r && r.count > 0 ? `التقييم: ⭐ ${waClean(r.avg)} من 5 (${waClean(r.count)} تقييم)` : null;

// استفسار / طلب منتج
function waProduct(p: Product, categoryName: string | undefined, rating: WaRating, o: WaOpts = {}): string {
  return waMessage({
    emoji: "🛋️",
    title: waTitle("استفسار عن منتج", o),
    greeting: "السلام عليكم ورحمة الله وبركاته،",
    sections: [{
      emoji: "🛋️", title: "تفاصيل المنتج",
      lines: [
        `• *${waClean(p.name)}*`,
        categoryName ? `القسم: ${waClean(categoryName)}` : null,
        hasPrice(p) ? `السعر: ${waClean(priceText(p))}` : null,
        `الحالة: ${p.available ? "متوفر ✅" : "غير متوفر حاليًا"}`,
        waRatingLine(rating),
        p.description ? `الوصف: ${waClean(p.description).slice(0, 180)}` : null,
      ],
    }],
    closing: "أريد الاستفسار عن هذا المنتج، والسعر النهائي والمقاسات والألوان المتوفرة.",
    link: itemLink("product", p.id), linkLabel: ITEM_LINK_LABELS.product,
    address: o.address, contact: o.contact, phone: o.phone, orderNumber: o.orderNumber,
  });
}

// طلب عرض
function waOffer(
  offer: { id?: number; title: string; body?: string; priceNote?: string; price?: number | null; currency?: string; showPrice?: boolean; startsAt?: string; endsAt?: string },
  rating: WaRating, o: WaOpts = {},
): string {
  return waMessage({
    emoji: "🎁",
    title: waTitle("طلب عرض", o),
    greeting: "السلام عليكم ورحمة الله وبركاته،",
    sections: [{
      emoji: "🎁", title: "تفاصيل العرض",
      lines: [
        `• *${waClean(offer.title)}*`,
        offer.showPrice && offer.price && offer.price > 0
          ? `السعر: ${waClean(shownPrice(offer.price, offer.currency ?? "ريال يمني", true))}` : null,
        offer.showPrice && offer.priceNote ? `ملاحظة السعر: ${waClean(offer.priceNote)}` : null,
        offer.body ? `الوصف: ${waClean(offer.body).slice(0, 180)}` : null,
        offer.startsAt ? `يبدأ: ${waClean(offer.startsAt)}` : null,
        offer.endsAt ? `ينتهي: ${waClean(offer.endsAt)}` : null,
        waRatingLine(rating),
      ],
    }],
    closing: "أريد طلب هذا العرض والاستفسار عن التفاصيل والتوصيل.",
    link: offer.id != null ? itemLink("offer", offer.id) : undefined, linkLabel: ITEM_LINK_LABELS.offer,
    address: o.address, contact: o.contact, phone: o.phone, orderNumber: o.orderNumber,
  });
}

// حاسبة الستائر — نفس تصميم المثال المطلوب حرفيًا
function waCurtain(a: {
  width: string; height: string; factor: number; panels: number;
  totalMeters: number; rodLength: number;
} & WaOpts): string {
  return waMessage({
    emoji: "🪟",
    title: waTitle("استفسار عن ستائر", a),
    sections: [
      {
        emoji: "📐", title: "المقاسات",
        lines: [
          `عرض النافذة: ${waClean(a.width)} سم`,
          `الارتفاع: ${waClean(a.height)} سم`,
          `معامل الكسرات: ${waClean(a.factor)}×`,
          `عدد القطع: ${waClean(a.panels)}`,
        ],
      },
      {
        emoji: "🧵", title: "الحساب التقريبي",
        lines: [
          `القماش المقترح: ${a.totalMeters.toFixed(1)} متر (بعرض قماش 140 سم)`,
          `طول القضيب المقترح: ${a.rodLength.toFixed(2)} متر`,
        ],
      },
    ],
    closing: "أريد الاستفسار عن التفصيل والتركيب والسعر.",
    address: a.address, contact: a.contact, phone: a.phone, orderNumber: a.orderNumber,
  });
}

function waDateLabel(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return waClean(date);
  return waClean(d.toLocaleDateString("ar-YE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
}
function waTimeLabel(time: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!m) return waClean(time);
  const h = Number(m[1]);
  const suffix = h >= 12 ? "مساءً" : "صباحًا";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m[2]} ${suffix}`;
}

// قائمة احتياجات / مفضلة مرقّمة
function waList(
  items: { name: string; category?: string; price?: string }[],
  o: WaOpts = {},
): string {
  const lines: string[] = [];
  items.forEach((it, i) => {
    lines.push(`${i + 1}. *${waClean(it.name)}*`);
    const meta = [it.category ? `القسم: ${waClean(it.category)}` : "", it.price ? `السعر: ${waClean(it.price)}` : ""]
      .filter(Boolean).join(" · ");
    if (meta) lines.push(`    ${meta}`);
  });
  return waMessage({
    emoji: "🧾",
    title: waTitle("قائمة احتياجاتي", o),
    greeting: "السلام عليكم ورحمة الله وبركاته،",
    sections: [{ emoji: "🛋️", title: `المنتجات المطلوبة (${items.length})`, lines }],
    closing: "أريد الاستفسار عن أسعار هذه المنتجات وتوفرها، شكرًا لكم.",
    address: o.address, contact: o.contact, phone: o.phone, orderNumber: o.orderNumber,
  });
}

// استفسار عن منشور / إعلان فيديو
function waPost(text: string, o: WaOpts & { price?: string | null; postId?: number } = {}): string {
  return waMessage({
    emoji: "📣",
    title: waTitle("استفسار عن منشور", o),
    greeting: "السلام عليكم ورحمة الله وبركاته،",
    sections: [{ emoji: "📝", title: "المنشور", lines: [
      `«${waClean(text).slice(0, 200)}»`,
      o.price ? `السعر: ${waClean(o.price)}` : null,
    ] }],
    closing: "رأيت هذا المنشور في موقعكم وأريد الاستفسار عنه.",
    link: o.postId != null ? itemLink("post", o.postId) : undefined, linkLabel: ITEM_LINK_LABELS.post,
    address: o.address, contact: o.contact, phone: o.phone, orderNumber: o.orderNumber,
  });
}
function waAd(title: string, o: WaOpts = {}): string {
  return waMessage({
    emoji: "🎬",
    title: waTitle("استفسار عن إعلان", o),
    greeting: "السلام عليكم ورحمة الله وبركاته،",
    sections: [{ emoji: "🎬", title: "الإعلان", lines: [`• *${waClean(title)}*`] }],
    closing: "رأيت إعلانكم في الموقع وأريد الاستفسار عنه.",
    address: o.address, contact: o.contact, phone: o.phone,
  });
}

// ردود الأدمن على الزبائن
function waCustomerReply(a: { customerName: string; productName?: string; message?: string; orderNumber?: string | null }): string {
  return waMessage({
    emoji: "🛋️",
    title: WA_STORE,
    orderNumber: a.orderNumber ?? undefined,
    greeting: `السلام عليكم ${waClean(a.customerName)}،`,
    sections: [{
      emoji: "📦", title: "بخصوص طلبك",
      lines: [
        a.productName ? `المنتج: ${waClean(a.productName)}` : null,
        a.message ? `طلبك: ${waClean(a.message).slice(0, 200)}` : null,
      ],
    }],
    closing: "معك فريق المحل، كيف نقدر نخدمك؟",
  });
}
function waBookingReply(a: {
  customerName: string; date: string; time?: string; interest?: string; orderNumber?: string | null;
}): string {
  return waMessage({
    emoji: "📅",
    title: `حجز زيارتك — ${WA_STORE}`,
    orderNumber: a.orderNumber ?? undefined,
    greeting: `السلام عليكم ${waClean(a.customerName)}،`,
    sections: [{
      emoji: "📅", title: "موعد زيارتك",
      lines: [
        `التاريخ: ${waDateLabel(a.date)}`,
        a.time ? `الوقت: ${waTimeLabel(a.time)}` : null,
        a.interest ? `اهتمامك: ${waClean(a.interest)}` : null,
      ],
    }],
    closing: "معك فريق المحل بخصوص حجز زيارتك، أهلًا وسهلًا بك.",
  });
}

const waStoreOpts = (store: Store): WaOpts => ({
  storeName: store.settings.storeName, address: store.settings.address,
  contact: store.settings.whatsapp, phone: store.settings.phone,
});

type OrderCardData = Store["myOrders"][number];
const ORDER_STATUS_LABELS: Record<OrderCardData["status"], string> = {
  review: "قيد المراجعة", contacted: "تم التواصل", completed: "مكتمل", cancelled: "ملغي",
};
const ORDER_KIND_LABELS: Record<OrderCardData["kind"], string> = {
  product: "طلب منتج", curtain: "طلب ستائر", booking: "حجز زيارة",
};

// رسالة واتساب من بطاقة الطلب — رقم الطلب في الأعلى دائمًا
function waOrderMessage(order: OrderCardData, o: WaOpts = {}): string {
  const emoji = order.kind === "curtain" ? "🪟" : order.kind === "booking" ? "📅" : "🛋️";
  return waMessage({
    emoji,
    title: waTitle(order.title || ORDER_KIND_LABELS[order.kind], o),
    orderNumber: order.orderNumber,
    greeting: "السلام عليكم ورحمة الله وبركاته،",
    sections: [
      { emoji: "👤", title: "بياناتي", lines: [
        `الاسم: ${waClean(order.customerName)}`,
        order.customerPhone ? `رقم الهاتف: ${waClean(order.customerPhone)}` : null,
        `الحالة: ${ORDER_STATUS_LABELS[order.status]}`,
      ] },
      { emoji: "🧾", title: "تفاصيل الطلب", lines: [
        ...order.details.split("\n").filter(Boolean),
        order.priceText ? `السعر: ${waClean(order.priceText)}` : null,
      ] },
    ],
    closing: "هذا طلبي من موقعكم، أريد تأكيده والاستفسار عن التفاصيل، شكرًا لكم.",
    address: o.address, contact: o.contact, phone: o.phone,
  });
}

/* شعار المحل — مكوّن واحد قابل للاستبدال بصورة الشعار الأصلية لاحقًا */

/* ---------- بطاقة طلب فاخرة ---------- */
function orderDateLabel(iso: string): string {
  const d = new Date(iso);
  return waClean(d.toLocaleDateString("ar-YE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }))
    + " · " + waClean(d.toLocaleTimeString("ar-YE", { hour: "numeric", minute: "2-digit" }));
}

async function renderOrderCardBlob(order: OrderCardData, store: Store): Promise<Blob> {
  const s = store.settings;
  const detailLines = order.details.split("\n").filter(Boolean);
  const W = 1080;
  const infoRows = 3 + (order.customerPhone ? 1 : 0);
  const contentEnd = 806 + infoRows * 66 + 14 + 62 + detailLines.length * 58 + (order.priceText ? 74 : 0);
  const H = contentEnd + 285;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذر إنشاء الصورة");
  try { await document.fonts.ready; } catch { /* ignore */ }
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, "#3B2416"); grad.addColorStop(0.55, "#2A190E"); grad.addColorStop(1, "#4A2E1B");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  // gold foil double frame
  ctx.strokeStyle = "#B98A3E"; ctx.lineWidth = 6;
  ctx.strokeRect(36, 36, W - 72, H - 72);
  ctx.strokeStyle = "rgba(185,138,62,.45)"; ctx.lineWidth = 2;
  ctx.strokeRect(58, 58, W - 116, H - 116);
  // dotted pattern
  ctx.fillStyle = "rgba(185,138,62,.14)";
  for (let x = 110; x < W - 90; x += 54) for (let y = 110; y < H - 90; y += 54) {
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  }
  // corner ornaments — gold L flourishes with a diamond at each corner
  const corner = (x: number, y: number, dx: number, dy: number) => {
    ctx.strokeStyle = "#D9B36A"; ctx.lineWidth = 5; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + dx * 92, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * 92);
    ctx.stroke();
    ctx.save();
    ctx.translate(x + dx * 30, y + dy * 30); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "#B98A3E"; ctx.fillRect(-11, -11, 22, 22);
    ctx.restore();
  };
  corner(84, 84, 1, 1); corner(W - 84, 84, -1, 1);
  corner(84, H - 84, 1, -1); corner(W - 84, H - 84, -1, -1);
  // soft golden glow behind the logo
  const glow = ctx.createRadialGradient(W / 2, 215, 30, W / 2, 215, 330);
  glow.addColorStop(0, "rgba(217,179,106,.38)");
  glow.addColorStop(1, "rgba(217,179,106,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, 560);
  const rr = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  ctx.direction = "rtl";
  const center = (text: string, y: number, font: string, color: string) => {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = "center";
    ctx.fillText(text, W / 2, y);
  };
  // logo in gold ring
  try {
    const img = new Image();
    img.src = logoImg;
    await img.decode();
    ctx.save();
    ctx.beginPath(); ctx.arc(W / 2, 215, 106, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
    ctx.drawImage(img, W / 2 - 106, 109, 212, 212);
    ctx.restore();
    ctx.strokeStyle = "#B98A3E"; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(W / 2, 215, 110, 0, Math.PI * 2); ctx.stroke();
  } catch { /* card still renders without logo */ }
  center(s.storeName ?? WA_STORE, 385, "700 66px Amiri, serif", "#D9B36A");
  center(s.slogan ?? "", 438, "600 34px 'IBM Plex Sans Arabic', sans-serif", "#CBB59A");
  center("✦  بطاقة طلب  ✦", 520, "700 52px Amiri, serif", "#FAF3E7");
  // order number — the hero of the card, inside a gold pill
  rr(W / 2 - 300, 548, 600, 108, 54);
  ctx.fillStyle = "rgba(185,138,62,.10)"; ctx.fill();
  ctx.strokeStyle = "#B98A3E"; ctx.lineWidth = 3.5; ctx.stroke();
  ctx.direction = "ltr";
  center(order.orderNumber, 626, "700 88px 'IBM Plex Sans Arabic', sans-serif", "#D9B36A");
  ctx.direction = "rtl";
  // status pill with a coloured dot
  const statusDot = order.status === "completed" ? "#2ea36f"
    : order.status === "cancelled" ? "#e06a5a"
    : order.status === "contacted" ? "#B49B78" : "#D9B36A";
  rr(W / 2 - 185, 672, 370, 62, 31);
  ctx.fillStyle = "rgba(255,255,255,.06)"; ctx.fill();
  ctx.strokeStyle = statusDot; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2 + 128, 703, 11, 0, Math.PI * 2);
  ctx.fillStyle = statusDot; ctx.fill();
  center(ORDER_STATUS_LABELS[order.status], 717, "700 38px 'IBM Plex Sans Arabic', sans-serif", statusDot);
  // ornament divider
  ctx.strokeStyle = "rgba(185,138,62,.7)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(150, 762); ctx.lineTo(W - 150, 762); ctx.stroke();
  center("◆", 774, "28px sans-serif", "#B98A3E");
  let y = 806;
  const row = (label: string, value: string, bold = false) => {
    ctx.textAlign = "right";
    ctx.font = "600 36px 'IBM Plex Sans Arabic', sans-serif"; ctx.fillStyle = "#CBB59A";
    ctx.fillText(label, W - 150, y);
    ctx.textAlign = "left";
    ctx.font = `${bold ? "700" : "600"} 38px 'IBM Plex Sans Arabic', sans-serif`; ctx.fillStyle = "#FAF3E7";
    ctx.fillText(value, 150, y);
    ctx.strokeStyle = "rgba(185,138,62,.18)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(150, y + 22); ctx.lineTo(W - 150, y + 22); ctx.stroke();
    y += 66;
  };
  row("نوع الطلب", ORDER_KIND_LABELS[order.kind]);
  row("الاسم", order.customerName, true);
  if (order.customerPhone) row("رقم الهاتف", waClean(order.customerPhone));
  row("التاريخ", orderDateLabel(order.createdAt));
  y += 14;
  // details panel — translucent card inside the gold frame
  const panelH = 62 + detailLines.length * 58 + (order.priceText ? 74 : 0) + 30;
  rr(118, y - 50, W - 236, panelH, 34);
  ctx.fillStyle = "rgba(255,255,255,.055)"; ctx.fill();
  ctx.strokeStyle = "rgba(185,138,62,.4)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = "right";
  ctx.font = "700 42px Amiri, serif"; ctx.fillStyle = "#D9B36A";
  ctx.fillText(order.title, W - 178, y); y += 62;
  ctx.font = "500 36px 'IBM Plex Sans Arabic', sans-serif"; ctx.fillStyle = "#FAF3E7";
  for (const line of detailLines) { ctx.fillText(`• ${waClean(line)}`, W - 178, y); y += 58; }
  if (order.priceText) {
    ctx.font = "700 46px 'IBM Plex Sans Arabic', sans-serif"; ctx.fillStyle = "#D9B36A";
    ctx.fillText(`السعر: ${waClean(order.priceText)}`, W - 178, y + 8); y += 74;
  }
  // footer — أيقونات خطية ذهبية مرسومة بنفس أسلوب أيقونات الموقع، بلا إيموجي
  center("✦   ✦   ✦", H - 243, "30px sans-serif", "#B98A3E");
  ctx.strokeStyle = "rgba(185,138,62,.7)";
  ctx.beginPath(); ctx.moveTo(150, H - 215); ctx.lineTo(W - 150, H - 215); ctx.stroke();
  const drawLineIcon = (d: string, cx: number, cy: number, size: number) => {
    ctx.save();
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = "#D9B36A";
    ctx.lineWidth = (3.4 * 24) / size;
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.stroke(new Path2D(d));
    ctx.restore();
  };
  const drawWhatsIcon = (cx: number, cy: number, size: number) => {
    drawLineIcon(CANVAS_ICONS.chat ?? "", cx, cy, size);
    drawLineIcon(CANVAS_ICONS.phone ?? "", cx, cy, size * 0.52);
  };
  // سطر العنوان: أيقونة موقع + النص، محاذاة وسطية دقيقة
  const addrText = s.address ?? WA_ADDRESS;
  ctx.font = "600 34px 'IBM Plex Sans Arabic', sans-serif";
  const addrW = ctx.measureText(addrText).width;
  const addrRight = W / 2 + (addrW + 16 + 38) / 2;
  drawLineIcon(CANVAS_ICONS.pin ?? "", addrRight - 19, H - 162, 38);
  ctx.fillStyle = "#FAF3E7"; ctx.textAlign = "center";
  ctx.fillText(addrText, addrRight - 38 - 16 - addrW / 2, H - 150);
  // سطر الأرقام: واتساب ✦ اتصال، كلٌّ بأيقونته الخطية بنفس الحجم
  ctx.font = "600 34px 'IBM Plex Sans Arabic', sans-serif";
  const groups: { icon: "whats" | "phone"; text: string }[] = [
    ...(s.whatsapp ? [{ icon: "whats" as const, text: `واتساب: ${formatIntlPhone(s.whatsapp)}` }] : []),
    ...(s.phone ? [{ icon: "phone" as const, text: `اتصال: ${waClean(s.phone)}` }] : []),
  ];
  const groupW = groups.map((g) => 38 + 14 + ctx.measureText(g.text).width);
  const sepW = groups.length > 1 ? 56 : 0;
  let gx = W / 2 + (groupW.reduce((a, b) => a + b, 0) + sepW) / 2;
  groups.forEach((g, i) => {
    const gw = groupW[i] ?? 0;
    if (g.icon === "whats") drawWhatsIcon(gx - 19, H - 107, 38);
    else drawLineIcon(CANVAS_ICONS.phone ?? "", gx - 19, H - 107, 38);
    ctx.font = "600 34px 'IBM Plex Sans Arabic', sans-serif";
    ctx.fillStyle = "#CBB59A"; ctx.textAlign = "center";
    ctx.fillText(g.text, gx - 38 - 14 - ctx.measureText(g.text).width / 2, H - 95);
    gx -= gw;
    if (i < groups.length - 1) {
      ctx.font = "26px sans-serif"; ctx.fillStyle = "#B98A3E"; ctx.textAlign = "center";
      ctx.fillText("✦", gx - sepW / 2, H - 95);
      gx -= sepW;
    }
  });
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
  if (!blob) throw new Error("تعذر إنشاء الصورة");
  return blob;
}

function saveOrderCardBlob(blob: Blob, orderNumber: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `${orderNumber}.png`;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function downloadOrderCardPng(order: OrderCardData, store: Store): Promise<void> {
  saveOrderCardBlob(await renderOrderCardBlob(order, store), order.orderNumber);
}

function OrderCard({ order, store, whatsapp, notify }: {
  order: OrderCardData; store: Store; whatsapp: string; notify: (m: string) => void;
}) {
  const s = store.settings;
  const [saving, setSaving] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fallbackHint, setFallbackHint] = useState(false);
  /* معاينة البطاقة طبقة في السجل: رجوع الجهاز يغلقها وحدها */
  const closePreview = useHistoryLayer(!!previewUrl, () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  });
  // الإرسال الأساسي: البطاقة كصورة فاخرة عبر مشاركة الجوال (واتساب يستقبلها كصورة)،
  // لأن روابط wa.me لا تستطيع إرفاق صور. إن لم يدعم الجهاز مشاركة الملفات:
  // تُحفظ الصورة تلقائيًا ثم تُفتح محادثة واتساب النصية لإرفاقها يدويًا.
  async function shareImage() {
    setSaving(true);
    setFallbackHint(false);
    try {
      const blob = await renderOrderCardBlob(order, store);
      const file = new File([blob], `${order.orderNumber}.png`, { type: "image/png" });
      const nav = navigator as Navigator & {
        share?: (d: { files?: File[]; title?: string; text?: string }) => Promise<void>;
        canShare?: (d: { files?: File[] }) => boolean;
      };
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], title: `بطاقة طلب ${order.orderNumber}`,
          text: waOrderMessage(order, waStoreOpts(store)) });
      } else {
        saveOrderCardBlob(blob, order.orderNumber);
        setFallbackHint(true);
        notify("تم حفظ صورة البطاقة — أرفقها في المحادثة 📸");
        window.open(waLink(whatsapp, waOrderMessage(order, waStoreOpts(store))), "_blank", "noopener");
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      notify("تعذر مشاركة صورة البطاقة من هذا المتصفح");
    } finally { setSaving(false); }
  }
  async function previewImage() {
    setSaving(true);
    try {
      const blob = await renderOrderCardBlob(order, store);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch { notify("تعذر إنشاء صورة البطاقة"); }
    finally { setSaving(false); }
  }
  const statusColor = order.status === "completed" ? "bg-emerald-400/20 text-emerald-300 ring-emerald-300/50"
    : order.status === "cancelled" ? "bg-red-400/20 text-red-300 ring-red-300/50"
    : order.status === "contacted" ? "bg-[#B49B78]/20 text-[#E8D9BE] ring-[#B49B78]/50"
    : "bg-[#B98A3E]/25 text-[#D9B36A] ring-[#B98A3E]/60";
  return (
    <div>
      <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#4A2E1B] via-[#2A190E] to-[#3B2416] p-6 text-[#FAF3E7] shadow-2xl ring-2 ring-[#B98A3E] sm:p-8">
        <div className="pattern-bg pointer-events-none absolute inset-0 opacity-40" />
        <div className="pointer-events-none absolute inset-3 rounded-[1.7rem] border border-[#B98A3E]/40" />
        <div className="relative">
          <div className="text-center">
            <img src={logoImg} alt={`شعار ${s.storeName ?? WA_STORE}`}
              className="mx-auto h-28 w-28 rounded-full bg-white object-cover shadow-[0_10px_35px_-8px_rgba(185,138,62,.7)] ring-[3px] ring-[#B98A3E]" />
            <p className="mt-3 font-display text-3xl font-bold text-[#D9B36A]">{s.storeName ?? WA_STORE}</p>
            {s.slogan ? <p className="mt-0.5 text-sm font-semibold text-[#CBB59A]">{s.slogan}</p> : null}
            <p className="mt-4 font-display text-2xl font-bold">✦ بطاقة طلب ✦</p>
            <p dir="ltr" className="mt-1 whitespace-nowrap font-display text-4xl font-bold tracking-[0.08em] text-[#D9B36A] sm:text-5xl sm:tracking-[0.12em]">{order.orderNumber}</p>
            <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-bold ring-1 ${statusColor}`}>
              ● {ORDER_STATUS_LABELS[order.status]}
            </span>
          </div>
          <div className="my-5 flex items-center gap-3 text-[#B98A3E]">
            <span className="h-px flex-1 bg-[#B98A3E]/60" /><span>◆</span><span className="h-px flex-1 bg-[#B98A3E]/60" />
          </div>
          <dl className="space-y-2.5 text-[15px]">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="font-semibold text-[#CBB59A]">نوع الطلب</dt>
              <dd className="font-bold">{ORDER_KIND_LABELS[order.kind]}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="font-semibold text-[#CBB59A]">الاسم</dt>
              <dd className="font-bold">{order.customerName}</dd>
            </div>
            {order.customerPhone ? (
              <div className="flex items-baseline justify-between gap-4">
                <dt className="font-semibold text-[#CBB59A]">رقم الهاتف</dt>
                <dd dir="ltr" className="font-bold">{waClean(order.customerPhone)}</dd>
              </div>
            ) : null}
            <div className="flex items-baseline justify-between gap-4">
              <dt className="font-semibold text-[#CBB59A]">التاريخ</dt>
              <dd className="text-start font-semibold">{orderDateLabel(order.createdAt)}</dd>
            </div>
          </dl>
          <div className="mt-5 rounded-2xl bg-white/[0.06] p-4 ring-1 ring-[#B98A3E]/35">
            <p className="font-display text-xl font-bold text-[#D9B36A]">{order.title}</p>
            {order.details ? (
              <ul className="mt-2 space-y-1.5 leading-relaxed">
                {order.details.split("\n").filter(Boolean).map((line, i) => (
                  <li key={i} className="flex gap-2"><span className="text-[#B98A3E]">•</span><span>{line}</span></li>
                ))}
              </ul>
            ) : null}
            {order.priceText ? (
              <p className="mt-3 font-display text-2xl font-bold text-[#D9B36A]">السعر: {order.priceText}</p>
            ) : null}
          </div>
          <div className="mt-5 space-y-1.5 border-t border-[#B98A3E]/40 pt-4 text-center text-sm leading-relaxed">
            <p className="flex items-center justify-center gap-2 font-semibold">
              <span className="shrink-0 text-[#D9B36A]"><Icon name="pin" size={17} /></span>
              {s.address ?? WA_ADDRESS}
            </p>
            <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[#CBB59A]">
              <span className="inline-flex items-center gap-1.5">
                <span className="text-[#D9B36A]"><Icon name="whats" size={16} /></span>
                واتساب: <span dir="ltr">{formatIntlPhone(whatsapp)}</span>
              </span>
              {s.phone ? (
                <>
                  <span className="text-[#B98A3E]" aria-hidden="true">✦</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-[#D9B36A]"><Icon name="phone" size={16} /></span>
                    اتصال: <span dir="ltr">{waClean(s.phone)}</span>
                  </span>
                </>
              ) : null}
            </p>
          </div>
        </div>
      </div>
      <button type="button" disabled={saving} onClick={() => void shareImage()}
        className="btn-wa mt-4 w-full py-3.5 text-lg">
        <Icon name="camera" size={22} /> {saving ? "جارٍ تجهيز صورة البطاقة…" : "إرسال البطاقة كصورة 📸"}
      </button>
      <p className="mt-2 text-center text-sm font-semibold text-[var(--dim)]">
        يفتح مشاركة جوالك — اختر واتساب لتصل البطاقة للمحل كصورة فاخرة
      </p>
      {fallbackHint ? (
        <p role="status" className="mt-3 rounded-2xl bg-[var(--cocoa)]/12 px-4 py-3 text-center font-bold text-[var(--cocoa)]">
          تم حفظ صورة البطاقة — أرفقها في المحادثة 📸
          <span className="mt-0.5 block text-sm font-semibold text-[var(--dim)]">
            إن لم تُفتح محادثة واتساب، اضغط «إرسال نصي عبر واتساب» ثم أرفق الصورة المحفوظة
          </span>
        </p>
      ) : null}
      <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:justify-center [&>*]:px-3 sm:[&>*]:px-6">
        <a href={waLink(whatsapp, waOrderMessage(order, waStoreOpts(store)))} target="_blank" rel="noreferrer"
          className={ghostBtn}>
          <Icon name="whats" size={18} /> إرسال نصي عبر واتساب
        </a>
        <button type="button" disabled={saving} className={ghostBtn}
          onClick={async () => {
            setSaving(true);
            try { await downloadOrderCardPng(order, store); notify("تم حفظ بطاقة الطلب كصورة 📸"); }
            catch { notify("تعذر حفظ البطاقة كصورة من هذا المتصفح"); }
            finally { setSaving(false); }
          }}>
          <Icon name="camera" size={18} /> حفظ البطاقة كصورة
        </button>
        <button type="button" disabled={saving} className={ghostBtn} onClick={() => void previewImage()}>
          <Icon name="gallery" size={18} /> معاينة كاملة
        </button>
        <button type="button" className={ghostBtn}
          onClick={async () => {
            try { await navigator.clipboard.writeText(order.orderNumber); notify(`تم نسخ رقم الطلب ${order.orderNumber} 📋`); }
            catch { notify(`رقم طلبك: ${order.orderNumber}`); }
          }}>
          <Icon name="check" size={18} /> نسخ رقم الطلب
        </button>
      </div>
      {previewUrl ? (
        <div className="fadein fixed inset-0 z-[90] flex flex-col bg-black/95 p-4 pb-safe" role="dialog" aria-modal="true"
          aria-label={`معاينة صورة بطاقة طلب ${order.orderNumber}`}>
          <div className="mx-auto flex w-full max-w-2xl items-center justify-between py-2 text-white">
            <p dir="ltr" className="font-display text-xl font-bold tracking-widest text-[#D9B36A]">{order.orderNumber}.png</p>
            <button type="button" aria-label="إغلاق المعاينة"
              onClick={closePreview}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 transition active:scale-90">
              <Icon name="x" size={19} />
            </button>
          </div>
          <div className="flex flex-1 items-center justify-center overflow-auto">
            <img src={previewUrl} alt={`صورة بطاقة طلب ${order.orderNumber} — ${order.title}`}
              className="max-h-full max-w-full rounded-2xl shadow-2xl" />
          </div>
          <div className="mx-auto grid w-full max-w-2xl grid-cols-1 gap-2.5 pt-3 min-[420px]:grid-cols-2 sm:flex sm:flex-wrap sm:justify-center">
            <button type="button" disabled={saving} className={goldBtn}
              onClick={async () => {
                try { await downloadOrderCardPng(order, store); notify("تم حفظ بطاقة الطلب كصورة 📸"); }
                catch { notify("تعذر حفظ البطاقة كصورة"); }
              }}>
              <Icon name="camera" size={19} /> حفظ الصورة
            </button>
            <button type="button" disabled={saving}
              className="btn-wa"
              onClick={() => void shareImage()}>
              <Icon name="camera" size={19} /> إرسال البطاقة كصورة 📸
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function OrderCardModal({ order, store, whatsapp, notify, onClose }: {
  order: OrderCardData; store: Store; whatsapp: string; notify: (m: string) => void; onClose: () => void;
}) {
  /* بطاقة الطلب طبقة في السجل: رجوع الجهاز يغلقها ويبقى في صفحته */
  const close = useHistoryLayer(true, onClose);
  return (
    <div className="fadein fixed inset-0 z-[80] overflow-y-auto bg-black/85 p-4 pb-safe" role="dialog" aria-modal="true"
      aria-label={`بطاقة طلب ${order.orderNumber}`}>
      <div className="mx-auto max-w-md py-4">
        <div className="mb-3 flex items-center justify-between text-white">
          <p className="font-display text-xl font-bold">تم استلام طلبك 🎉</p>
          <button type="button" aria-label="إغلاق بطاقة الطلب" onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 transition active:scale-90">
            <Icon name="x" size={19} />
          </button>
        </div>
        <OrderCard order={order} store={store} whatsapp={whatsapp} notify={notify} />
        <button type="button" className={`${ghostBtn} mt-4 w-full`} onClick={close}>إغلاق</button>
      </div>
    </div>
  );
}

function Logo({ size = 48, withName = false, storeName = "العربي للمفروشات", slogan }: {
  size?: number; withName?: boolean; storeName?: string; slogan?: string;
}) {
  return (
    <span className="inline-flex items-center gap-3">
      <span className="logo-ring shrink-0" style={{ width: size, height: size }}>
        <img src={logoImg} alt={`شعار ${storeName}`} width={size} height={size} />
      </span>
      {withName ? (
        <span className="text-start">
          <span className="block font-display text-xl font-bold leading-tight">{storeName}</span>
          {slogan ? <span className="block text-[11px] font-semibold text-[var(--accent-strong)]">{slogan}</span> : null}
        </span>
      ) : null}
    </span>
  );
}

/* علامة «جديد» لكل مستخدم: تبقى حتى يفتح العنصر بنفسه ويضغطه
   (isNewForMe من الخادم)، فتزول عنده وحده وتبقى عند غيره.
   مجرد مرور البطاقة أثناء التمرير لا يزيلها أبدًا. */
function useMarkSeenOnOpen(
  itemType: "post" | "offer", itemId: number, isNewForMe: boolean, token: string | null,
) {
  const qc = useQueryClient();
  const doneRef = useRef(false);
  return () => {
    if (!isNewForMe || !token || doneRef.current) return;
    doneRef.current = true;
    patchSeenLocal(qc, itemType, itemId);
    void api.markSeen({ token, itemType, itemId }).catch(() => { doneRef.current = false; });
  };
}
function NewBadge({ count }: { count?: number }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#a93226]/95 px-2 py-0.5 text-[10px] sm:px-2.5 sm:text-[11px] font-bold leading-tight text-white shadow-sm ring-1 ring-white/25">
      <Icon name="sparkle" size={11} /> جديد{count && count > 1 ? ` · ${count}` : ""}
    </span>
  );
}

type RatingSummary = Store["ratings"][number];
function ratingOf(ratings: RatingSummary[] | undefined, type: string, id: number): RatingSummary | undefined {
  return ratings?.find((r) => r.targetType === type && r.targetId === id);
}

function Stars({ value, size = 18 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`التقييم ${value} من ٥ نجوم`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= Math.round(value) ? "text-[#C08A2D]" : "text-[var(--border)]"}>
          <Icon name="star" size={size} filled={n <= Math.round(value)} />
        </span>
      ))}
    </span>
  );
}

/* التقييم بالنجوم مرة واحدة فقط: من لم يقيّم يرى النجوم، وضغطة نجمة
   تحفظ فورًا بلا زر حفظ وبلا خانة رأي منفصلة — الكتابة في
   التعليقات، ثم يختفي نموذج التقييم نهائيًا وتبقى شارة صغيرة
   «تقييمك: ★٥» والتعليقات فقط، في كل مرة يفتح فيها الورقة بعدها */
function StarRating({ summary, targetType, targetId, me, token, notify, openAuth, reviews = [] }: {
  summary: RatingSummary | undefined;
  targetType: "product" | "post" | "gallery" | "offer"; targetId: number;
  me: Store["me"]; token: string | null; notify: (m: string) => void; openAuth: () => void;
  reviews?: { id: number; stars: number; review: string; createdAt: string; author: { name: string; avatarUrl: string | null } }[];
}) {
  const qc = useQueryClient();
  const [hover, setHover] = useState(0);
  const [pop, setPop] = useState(0);
  const [busy, setBusy] = useState(false);
  /* تقييم حُفظ للتو في هذه الجلسة: يخفي النجوم فورًا قبل وصول التحديث */
  const [justRated, setJustRated] = useState(0);
  const mine = summary?.mine || justRated;
  async function rate(stars: number) {
    if (!me || !token) { openAuth(); notify("سجّل الدخول لتقييم هذا بالنجوم ⭐"); return; }
    setBusy(true); setPop(stars); setJustRated(stars);
    patchSocial(qc, (old) => {
      const rows = old.ratings.map((r) => ({ ...r }));
      const row = rows.find((r) => r.targetType === targetType && r.targetId === targetId);
      if (row) { row.avg = Math.round(((row.avg * row.count + stars) / (row.count + 1)) * 10) / 10; row.count += 1; row.mine = stars; }
      else rows.push({ targetType, targetId, avg: stars, count: 1, mine: stars, myReview: "" });
      return { ...old, ratings: rows };
    });
    try {
      await api.rate({ token, targetType, targetId, stars, review: summary?.myReview ?? "" });
      notify(`شكرًا! قيّمت بـ ${stars} ${stars === 1 ? "نجمة" : "نجوم"} ⭐`);
    } catch (e) {
      setJustRated(0);
      notify(e instanceof Error ? e.message : "تعذر حفظ التقييم");
    } finally { setBusy(false); }
  }
  const reviewsList = reviews.length ? (
    <div className="mt-3 space-y-3">
      {reviews.map((r) => (
        <div key={r.id} className="flex gap-3 rounded-2xl bg-[var(--surface2)]/60 p-3.5">
          <Avatar name={r.author.name} url={r.author.avatarUrl} size={38} />
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 font-bold">{r.author.name} <Stars value={r.stars} size={14} /></p>
            <p className="leading-relaxed text-[var(--dim)]">{r.review}</p>
            <p className="text-xs text-[var(--dim)]">{timeAgo(r.createdAt)}</p>
          </div>
        </div>
      ))}
    </div>
  ) : null;
  if (mine) {
    return (
      <div>
        <p className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#C08A2D]/15 px-2.5 py-0.5 text-xs font-bold text-[#8F6827]">
            <Icon name="star" size={13} filled /> تقييمك: {mine}
          </span>
          {summary && summary.count > 0 ? (
            <span className="text-xs font-semibold text-[var(--dim)]">المتوسط {summary.avg} ({summary.count} تقييم)</span>
          ) : null}
        </p>
        {reviewsList}
      </div>
    );
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-0.5" role="radiogroup" aria-label="قيّم بالنجوم من ١ إلى ٥">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={false} disabled={busy}
              aria-label={`قيّم بـ ${n} ${n === 1 ? "نجمة" : "نجوم"}`}
              onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)}
              onClick={() => void rate(n)}
              className={`flex h-11 w-10 items-center justify-center transition hover:scale-125 active:scale-90 ${pop === n ? "pop" : ""} ${hover >= n ? "text-[#C08A2D]" : "text-[var(--border)]"}`}>
              <Icon name="star" size={26} />
            </button>
          ))}
        </span>
        {summary && summary.count > 0 ? (
          <span className="text-sm font-bold">{summary.avg} <span className="font-semibold text-[var(--dim)]">({summary.count} تقييم)</span></span>
        ) : (
          <span className="text-sm font-semibold text-[var(--dim)]">كن أول من يقيّم</span>
        )}
      </div>
      {reviewsList}
    </div>
  );
}

function directionsLink(query: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
}

// Exact saved pin wins for directions; otherwise fall back to the address text.
function storeDestination(s: Record<string, string>): string {
  if (s.mapPinExact === "1" && s.mapLat && s.mapLng) return `${s.mapLat},${s.mapLng}`;
  return s.mapQuery || s.address || "العربي للمفروشات صنعاء";
}

// Parse "lat, lng" or a pasted Google Maps link into coordinates.
function parseMapInput(text: string): { lat: number; lng: number } | null {
  const t = text.trim()
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/, // google.com/maps/@lat,lng,zoom
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, // google place data segment
    /[?&](?:q|query|destination|ll|center)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i,
    /^(-?\d+(?:\.\d+)?)\s*[,،]\s*(-?\d+(?:\.\d+)?)$/, // plain "lat, lng"
  ];
  for (const p of patterns) {
    const m = t.match(p);
    if (!m) continue;
    const lat = Number(m[1]); const lng = Number(m[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)
      && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0)) {
      return { lat, lng };
    }
  }
  return null;
}

// Esri street tiles (Arabic labels, warm tones) — tile.openstreetmap.org
// blocks this app with 403, and CARTO basemaps now require an API key
// (verified: they return an "API KEY REQUIRED" placeholder tile).
function addStoreTiles(map: any) {
  const tiles = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
    attribution: "&copy; Esri &copy; OpenStreetMap",
  }).addTo(map);
  // If the primary provider ever blocks/fails, swap once to OpenTopoMap
  // so the map never shows blocked-tile placeholders again.
  let tileErrors = 0;
  tiles.on("tileerror", () => {
    tileErrors += 1;
    if (tileErrors < 3) return;
    map.removeLayer(tiles);
    L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
      maxZoom: 17,
      subdomains: "abc",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a>',
    }).addTo(map);
  });
}

async function fileToVideoUpload(file: File): Promise<{ dataBase64: string; mimeType: string; preview: string; name: string }> {
  if (file.size > 22 * 1024 * 1024) throw new Error("حجم الفيديو أكبر من ٢٢ ميجا — اختر فيديو أقصر أو مضغوطًا");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(file);
  });
  return {
    dataBase64: dataUrl.split(",")[1] ?? "",
    mimeType: file.type || "video/mp4",
    preview: URL.createObjectURL(file),
    name: file.name,
  };
}

function VideoPlayer({ src, title, autoPlayMuted = false, autoPlayInView = false, className = "" }: {
  src: string; title: string; autoPlayMuted?: boolean; autoPlayInView?: boolean; className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(autoPlayMuted);
  const [muted, setMuted] = useState(true);
  useEffect(() => {
    if (!autoPlayInView || !ref.current) return;
    const el = ref.current;
    const obs = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) void el.play().catch(() => undefined);
        else el.pause();
      }
    }, { threshold: 0.45 });
    obs.observe(el);
    return () => obs.disconnect();
  }, [autoPlayInView]);
  return (
    <div className={`relative overflow-hidden bg-black ${className}`}>
      <video ref={ref} src={src} title={title} playsInline preload="metadata"
        autoPlay={autoPlayMuted} muted={muted} loop={autoPlayMuted || autoPlayInView}
        className="max-h-[48dvh] w-full object-contain"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onClick={() => { if (ref.current?.paused) void ref.current.play(); else ref.current?.pause(); }} />
      {!playing ? (
        <button type="button" aria-label={`تشغيل فيديو: ${title}`}
          onClick={() => void ref.current?.play()}
          className="absolute inset-0 flex items-center justify-center bg-black/35">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--gold)] text-[#3B2416] shadow-2xl transition active:scale-90">
            <Icon name="play" size={30} />
          </span>
        </button>
      ) : null}
      <div className="absolute bottom-3 end-3 flex gap-2">
        <button type="button" aria-label={playing ? "إيقاف الفيديو مؤقتًا" : "تشغيل الفيديو"}
          onClick={() => { if (ref.current?.paused) void ref.current.play(); else ref.current?.pause(); }}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur transition active:scale-90">
          <Icon name={playing ? "pause" : "play"} size={18} />
        </button>
        <button type="button" aria-label={muted ? "تشغيل صوت الفيديو" : "كتم صوت الفيديو"}
          onClick={() => setMuted((m) => !m)}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur transition active:scale-90">
          <Icon name={muted ? "mute" : "volume"} size={18} />
        </button>
      </div>
    </div>
  );
}

function openNowStatus(): { open: boolean; label: string } {
  const now = new Date();
  const day = now.getDay(); // 0 الأحد … 6 السبت
  const mins = now.getHours() * 60 + now.getMinutes();
  const sched: Record<number, [number, number]> = {
    6: [9 * 60, 23 * 60], 0: [9 * 60, 23 * 60], 1: [9 * 60, 23 * 60],
    2: [9 * 60, 23 * 60], 3: [9 * 60, 23 * 60], 4: [9 * 60, 22 * 60], 5: [15 * 60, 22 * 60],
  };
  const [from, to] = sched[day] ?? [9 * 60, 23 * 60];
  const open = mins >= from && mins < to;
  const fmt = (m: number) => {
    const h = Math.floor(m / 60); const mm = m % 60;
    const suffix = h >= 12 ? "مساءً" : "صباحًا"; const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${suffix}`;
  };
  return open
    ? { open, label: `مفتوح الآن · يغلق ${fmt(to)}` }
    : { open, label: mins < from ? `مغلق الآن · يفتح اليوم ${fmt(from)}` : "مغلق الآن · يفتح غدًا" };
}

function ShareButtons({ text, notify, compact = false, row = false }: { text: string; notify: (m: string) => void; compact?: boolean; row?: boolean }) {
  async function copy() {
    try { await navigator.clipboard.writeText(text); notify("تم نسخ التفاصيل، الصقها أينما تريد 📋"); }
    catch { notify("تعذر النسخ من المتصفح"); }
  }
  async function share() {
    const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
    if (nav.share) { try { await nav.share({ text }); return; } catch { /* fall through */ } }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }
  const cls = row
    ? `${ghostBtn} w-full px-3`
    : compact
    ? "inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--surface2)]/60 px-4 py-2 font-bold text-[var(--dim)] transition active:scale-95"
    : ghostBtn;
  return (
    <>
      <button type="button" className={cls} onClick={() => void share()} aria-label="مشاركة عبر واتساب">
        <Icon name="share" size={compact ? 17 : 18} /> مشاركة
      </button>
      <button type="button" className={cls} onClick={() => void copy()} aria-label="نسخ التفاصيل">
        <Icon name="copy" size={compact ? 17 : 18} /> {row ? "نسخ" : "نسخ التفاصيل"}
      </button>
    </>
  );
}

const inputCls = "min-h-[52px] w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-base text-[var(--text)] placeholder:text-[var(--dim)]";
const goldBtn = "btn-gold";
const greenBtn = "btn-wa";
const ghostBtn = "btn-ghost";
/* شبكة موحدة لكل الصفحات: نفس الهوامش والإيقاع العمودي، والعرض حسب نوع المحتوى */
const pageCls = "mx-auto w-full max-w-6xl px-3 pt-4 sm:px-6 sm:pt-8";
const pageMidCls = "mx-auto w-full max-w-4xl px-4 pt-6 sm:px-6 sm:pt-8";
const pageNarrowCls = "mx-auto w-full max-w-2xl px-4 pt-6 sm:px-6 sm:pt-8";
const cardCls = "rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6";

/* ---------- إشعارات الهاتف (Web Push) ----------
   زر واحد يفعّل إشعارات الطلبات والاستفسارات على هذا الجهاز:
   يطلب إذن الإشعارات، يشترك عبر PushManager بمفتاح VAPID من الخادم،
   ويحفظ الاشتراك. المدير تصله تنبيهات الطلبات فورًا على هاتفه. */
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function PushNotifyCard({ token, notify, isAdmin }: {
  token: string; notify: (m: string) => void; isAdmin: boolean;
}) {
  const supported =
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  const [state, setState] = useState<"loading" | "off" | "on" | "denied" | "unsupported">(
    supported ? "loading" : "unsupported",
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supported) return;
    let alive = true;
    (async () => {
      try {
        if (Notification.permission === "denied") {
          if (alive) setState("denied");
          return;
        }
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (alive) setState(sub ? "on" : "off");
      } catch {
        if (alive) setState("off");
      }
    })();
    return () => { alive = false; };
  }, [supported]);

  async function enable() {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        notify("لم يُسمح بالإشعارات — فعّلها من إعدادات المتصفح ثم حاول مرة أخرى");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await api.getPushPublicKey({ token });
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
      const json = sub.toJSON();
      await api.savePushSubscription({
        token,
        endpoint: sub.endpoint,
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
      });
      setState("on");
      notify("تم تفعيل إشعارات الطلبات على هذا الجهاز ✓");
    } catch {
      notify("تعذر تفعيل الإشعارات الآن — حاول مرة أخرى");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await api.deletePushSubscription({ token, endpoint: sub.endpoint }).catch(() => {});
        await sub.unsubscribe().catch(() => {});
      }
      setState("off");
      notify("تم إيقاف إشعارات هذا الجهاز");
    } catch {
      notify("تعذر الإيقاف الآن — حاول مرة أخرى");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`${cardCls} mb-6 text-start`}>
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--walnut)] text-[#D9B36A]">
          <Icon name="bell" size={23} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-bold leading-snug">إشعارات الطلبات على هاتفك</h2>
          <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
            {isAdmin
              ? "فعّلها ليصلك تنبيه فوري على هاتفك عند كل طلب أو استفسار أو حجز زيارة أو تعليق أو تسجيل جديد."
              : "فعّلها ليصلك تنبيه على هاتفك من المحل عند الحاجة."}
          </p>
          {state === "unsupported" ? (
            <p className="mt-2 text-sm font-semibold text-[var(--dim)]">
              هذا المتصفح لا يدعم إشعارات الهاتف. على آيفون: أضف الموقع إلى الشاشة الرئيسية أولًا (مشاركة ← إضافة إلى الشاشة الرئيسية) ثم افتحه منها وفعّل الإشعارات.
            </p>
          ) : state === "denied" ? (
            <p className="mt-2 text-sm font-semibold text-[var(--danger)]">
              الإشعارات محظورة لهذا الموقع — اسمح بها من إعدادات المتصفح (أيقونة القفل بجانب الرابط) ثم عد وفعّلها.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {state === "on" ? (
                <>
                  <span role="status" className="inline-flex min-h-[48px] items-center gap-2 rounded-[14px] border border-[var(--border)] bg-[var(--surface2)] px-5 py-2.5 font-bold text-[var(--accent-strong)]">
                    <Icon name="check" size={18} /> مفعّلة على هذا الجهاز ✓
                  </span>
                  <button type="button" className={ghostBtn} disabled={busy} onClick={() => void disable()}>
                    إيقاف
                  </button>
                </>
              ) : (
                <button type="button" className={goldBtn} disabled={busy || state === "loading"} onClick={() => void enable()}>
                  <Icon name="bell" size={19} /> {busy ? "جارٍ التفعيل…" : "تفعيل إشعارات الطلبات"}
                </button>
              )}
            </div>
          )}
          <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
            على آيفون: أضف الموقع إلى الشاشة الرئيسية أولًا ثم افتحه منها لتفعيل الإشعارات.
          </p>
        </div>
      </div>
    </div>
  );
}

/* الواجهة أزرار ورموز: شبكة أزرار أنيقة بأيقونات، والضغط على واحد يُظهر قسمه
   (واحد مفتوح فقط، مع زر إغلاق واضح). اللوحات تبقى مركّبة مخفية حتى لا تضيع الكتابة. */
type AccordionItem = { key: string; icon: string; label: string; badge?: string; content: ReactNode };

/* ---------- عارض الصور الغامر بنفس فكرة مشغّل الفيديو ----------
   الضغط على أي صورة (منتج/منشور/عرض/معرض) يفتحها بملء الشاشة على خلفية
   داكنة، وكل الأزرار داخل العارض: إعجاب/تفاعل، تعليقات وتقييم، مشاركة،
   حفظ في المفضلة، واتساب، ونسخ الرابط المباشر. العنوان والوصف واسم المحل
   وشعاره بالأسفل، وعدّاد ونقاط للصور المتعددة. السحب يمينًا/يسارًا أو
   لأعلى/أسفل للتنقل بين عناصر نفس السياق كالريلز، والتقريب بالقرص أو
   النقر المزدوج مع التحريك يبقى يعمل، والأزرار تختفي أثناء التقريب.
   خارج العارض تبقى البطاقات مصغّرة دون تكرار صف الأزرار الكامل. */
type PhotoItem = {
  key?: string;
  src: string;
  alt: string;
  title?: string;
  caption?: string;
  priceText?: string | null;
  storeName?: string;
  targetType?: ItemKind;
  targetId?: number;
  productId?: number;
  shareText?: string;
  whatsappHref?: string;
  isNewForMe?: boolean;
  detailLabel?: string;
  onOpenDetail?: () => void;
};
type PhotoState = { items: PhotoItem[]; index: number } | null;
const PhotoCtx = createContext<(items: PhotoItem[], index?: number) => void>(() => {});
function usePhotoViewer() { return useContext(PhotoCtx); }

/* بطاقة صورة مصغّرة خارج العارض: صورة + سعر ووصف مختصر فوقها، والضغط
   يفتحها غامرة وكل التفاعل داخلها — مثل بطاقة الفيديو تمامًا */
function ImageThumb({ src, alt, title, onOpen, className = "aspect-[4/3] max-h-[260px]", caption, price, compact = false }: {
  src: string; alt: string; title: string; onOpen: () => void; className?: string;
  caption?: string; price?: string | null;
  /* compact = مربّع صغير في شبكة الخلاصة: شارة نوع وسعر فقط،
     والوصف والأزرار تحت الصورة أو داخل العارض — لا نص فوقها */
  compact?: boolean;
}) {
  return (
    <button type="button" onClick={onOpen} aria-label={`فتح الصورة بملء الشاشة: ${title}`}
      className={`group relative block w-full overflow-hidden bg-black text-start ${className}`}>
      <img src={src} alt={alt} loading="lazy" draggable={false}
        className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/20" aria-hidden="true" />
      <span className={`absolute inline-flex items-center gap-1 rounded-full bg-black/55 font-bold text-[#D9B36A] backdrop-blur ${compact ? "start-2 top-2 px-2 py-0.5 text-[10.5px]" : "start-3 top-3 gap-1.5 px-3 py-1 text-xs"}`}>
        <Icon name="gallery" size={compact ? 12 : 14} /> صورة
      </span>
      {compact ? (
        price ? (
          <span className="absolute bottom-2 start-2 max-w-[85%] truncate rounded-full bg-[var(--gold)] px-2 py-px text-[11.5px] font-bold text-[#3B2416]">{price}</span>
        ) : null
      ) : caption || price ? (
        <span className="absolute inset-x-0 bottom-0 block p-3 text-white">
          {price ? (
            <span className="mb-1.5 inline-block rounded-full bg-[var(--gold)] px-3 py-0.5 font-display text-base font-bold text-[#3B2416]">{price}</span>
          ) : null}
          {caption ? <span className="line-clamp-2 block font-semibold leading-relaxed drop-shadow">{caption}</span> : null}
          <span className="mt-1 block text-xs font-bold text-[#D9B36A]">اضغط للمشاهدة والتفاعل داخل الصورة</span>
        </span>
      ) : (
        <span className="absolute inset-x-0 bottom-0 block p-4 text-xs font-bold text-[#D9B36A]">اضغط للمشاهدة والتفاعل داخل الصورة</span>
      )}
    </button>
  );
}


/* ارتفاع الشاشة المرئية فعليًا: عندما تفتح لوحة المفاتيح على الجوال
   تنكمش الشاشة المرئية بينما يبقى التخطيط كما هو، فتختفي الحقول
   السفلية خلف اللوحة. نتتبع visualViewport لنرفع ورقة التعليقات
   فوق اللوحة ونبقي حقل الكتابة ظاهرًا دائمًا. */
function useKeyboardInset(): { inset: number; visibleHeight: number; offsetTop: number } {
  const [state, setState] = useState(() => ({
    inset: 0,
    visibleHeight: typeof window !== "undefined" ? window.innerHeight : 800,
    offsetTop: 0,
  }));
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setState({ inset, visibleHeight: vv.height, offsetTop: vv.offsetTop });
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return state;
}

/* ورقة التعليقات داخل العارض/المشغّل: ترويسة ثابتة، قائمة تتمرير،
   وحقل كتابة مثبّت أسفل الورقة فوق لوحة المفاتيح دائمًا */
function CommentsSheet({ title, onClose, header, children, footer }: {
  title: string;
  onClose: () => void;
  header?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}) {
  const { inset, visibleHeight, offsetTop } = useKeyboardInset();
  /* مع لوحة المفاتيح: الورقة ملتصقة بأسفل الشاشة المرئية نفسها
     (قمتها عند offsetTop وارتفاعها بقية المرئي) فلا ترتفع كلها
     ولا يختفي حقل الكتابة خلف اللوحة؛ وبدونها ورقة سفلية عادية */
  const keyboardOpen = inset > 40;
  return (
    <div className="fadein absolute inset-x-0 z-30 flex flex-col overflow-hidden rounded-t-[1.75rem] bg-[var(--surface)] text-[var(--text)] shadow-2xl"
      style={keyboardOpen
        ? { top: offsetTop + 10, height: Math.max(300, visibleHeight - 10) }
        : { bottom: 0, height: "78dvh", maxHeight: Math.max(300, visibleHeight - 8) }}
      role="dialog" aria-label="التعليقات والتقييم">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3">
        <p className="font-display text-lg font-bold">{title}</p>
        <button type="button" aria-label="إغلاق التعليقات" onClick={onClose}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface2)] transition active:scale-90">
          <Icon name="x" size={18} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
        {header}
        {children}
      </div>
      <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface)] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        {footer}
      </div>
    </div>
  );
}

function PhotoViewer({ state, onClose, sheetOpen, onSheetChange, onIndexChange, socialProps, favoriteIds, toggleFav, storeName, whatsapp }: {
  state: NonNullable<PhotoState>;
  onClose: () => void;
  /* ورقة التعليقات يديرها سجل الرجوع في التطبيق: رجوع الجهاز يغلقها أولًا */
  sheetOpen: boolean;
  onSheetChange: (open: boolean, replace?: boolean) => void;
  onIndexChange?: (index: number) => void;
  socialProps: SocialProps;
  favoriteIds: number[];
  toggleFav: (id: number) => void;
  storeName: string;
  whatsapp: string;
}) {
  const [index, setIndex] = useState(state.index);
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [gesturing, setGesturing] = useState(false);
  const [chrome, setChrome] = useState(true);
  const setSheetOpen = onSheetChange;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [captionOpen, setCaptionOpen] = useState(false);
  const [flashHeart, setFlashHeart] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; scale: number; startX: number; startY: number; tx: number; ty: number; moved: boolean } | null>(null);
  const tapTimer = useRef<number | undefined>(undefined);
  const pressTimer = useRef<number | undefined>(undefined);
  const seenDone = useRef(new Set<string>());
  const refresh = useSocialRefresh();
  const qc = useQueryClient();
  const item = state.items[index] ?? state.items[0]!;
  const many = state.items.length > 1;
  const zoomed = scale > 1.05;
  const showChrome = chrome && !zoomed;

  const socialTarget = item.targetType && item.targetType !== "gallery" && item.targetId != null
    ? { type: item.targetType, id: item.targetId }
    : null;
  const rows = socialTarget
    ? (socialProps.social?.reactions ?? []).filter((r) => r.targetType === socialTarget.type && r.targetId === socialTarget.id)
    : [];
  const reactionTotal = rows.reduce((sum, r) => sum + r.count, 0);
  const mine = rows.find((r) => r.mine);
  const mineInfo = REACTIONS.find((r) => r.kind === mine?.kind);
  const commentCount = socialTarget
    ? (socialProps.social?.comments ?? []).filter((c) => c.targetType === socialTarget.type && c.targetId === socialTarget.id).length
    : 0;
  const ratingSummary = item.targetType && item.targetId != null
    ? ratingOf(socialProps.social?.ratings, item.targetType, item.targetId)
    : undefined;
  const isFav = item.productId != null && favoriteIds.includes(item.productId);
  const shareText = item.shareText
    ?? `${item.title || item.caption || item.alt} — ${item.storeName || storeName}`
      + (item.targetType && item.targetId != null ? `\n🔗 ${ITEM_LINK_LABELS[item.targetType]}: ${itemLink(item.targetType, item.targetId)}` : "");
  const whatsappHref = item.whatsappHref
    ?? waLink(whatsapp, waGeneral(
      `رأيت «${item.title || item.alt}» في موقعكم وأريد الاستفسار عنه.${item.priceText ? ` السعر المعروض: ${item.priceText}.` : ""}`,
      {
      storeName: item.storeName || storeName, contact: whatsapp,
      link: item.targetType && item.targetId != null ? itemLink(item.targetType, item.targetId) : undefined,
      linkLabel: item.targetType ? ITEM_LINK_LABELS[item.targetType] : undefined,
    }));

  

  function reset() { setScale(1); setTx(0); setTy(0); }
  function goTo(i: number) {
    const next = Math.min(state.items.length - 1, Math.max(0, i));
    if (next === index) { reset(); return; }
    setIndex(next); onIndexChange?.(next);
    reset();
    setSheetOpen(false, true); setPickerOpen(false); setCaptionOpen(false); setChrome(true);
  }
  function like(kind: ReactionKind = "like") {
    if (!socialTarget) return;
    if (!socialProps.me) { socialProps.openAuth(); return; }
    setPickerOpen(false);
    void doReact(qc, socialProps.token, socialProps.notify, socialTarget.type, socialTarget.id, kind);
  }
  async function share() {
    const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
    if (nav.share) { try { await nav.share({ text: shareText }); return; } catch { /* fall through */ } }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener");
  }
  async function copyLink() {
    if (!item.targetType || item.targetId == null) return;
    try {
      await navigator.clipboard.writeText(itemLink(item.targetType, item.targetId));
      socialProps.notify(`تم نسخ ${ITEM_LINK_LABELS[item.targetType]} 🔗`);
    } catch { socialProps.notify("تعذر نسخ الرابط من المتصفح"); }
  }

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  /* فتح العنصر في العارض يزيل علامة «جديد» عند هذا المستخدم وحده،
     ويُحدَّث رابط الصفحة لرابط العنصر المباشر */
  useEffect(() => {
    if (item.targetType && item.targetId != null) setItemHash(item.targetType, item.targetId);
    if (!item.isNewForMe || !socialTarget || !socialProps.token) return;
    const key = `${socialTarget.type}-${socialTarget.id}`;
    if (seenDone.current.has(key)) return;
    seenDone.current.add(key);
    patchSeenLocal(qc, socialTarget.type, socialTarget.id);
    void api.markSeen({ token: socialProps.token, itemType: socialTarget.type, itemId: socialTarget.id })
      .catch(() => { seenDone.current.delete(key); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  /* تجهيز الصورتين المجاورتين حتى يكون التنقل فوريًا */
  useEffect(() => {
    for (const i of [index - 1, index + 1]) {
      const src = state.items[i]?.src;
      if (src) { const pre = new Image(); pre.src = src; }
    }
  }, [index, state.items]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if (sheetOpen) setSheetOpen(false); else onClose(); }
      if (sheetOpen) return;
      if (e.key === "ArrowDown" || e.key === "ArrowLeft") goTo(index + 1);
      if (e.key === "ArrowUp" || e.key === "ArrowRight") goTo(index - 1);
      if (e.key === "+" || e.key === "=") setScale((v) => Math.min(4, v * 1.25));
      if (e.key === "-") setScale((v) => Math.max(1, v / 1.25));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, sheetOpen]);

  function onPointerDown(e: React.PointerEvent) {
    if (sheetOpen) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setGesturing(true);
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      window.clearTimeout(tapTimer.current);
      tapTimer.current = undefined;
      gesture.current = { dist: Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y), scale, startX: e.clientX, startY: e.clientY, tx, ty, moved: true };
    } else {
      gesture.current = { dist: 0, scale, startX: e.clientX, startY: e.clientY, tx, ty, moved: false };
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    const g = gesture.current;
    if (pts.length === 2 && g.dist > 0) {
      const d = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
      setScale(Math.min(4, Math.max(1, g.scale * (d / g.dist))));
      g.moved = true;
    } else if (pts.length === 1) {
      const dx = e.clientX - g.startX, dy = e.clientY - g.startY;
      if (Math.abs(dx) + Math.abs(dy) > 8) g.moved = true;
      if (scale > 1) { setTx(g.tx + dx); setTy(g.ty + dy); }
      else if (many) {
        if (Math.abs(dx) >= Math.abs(dy)) { setTx(dx * 0.6); setTy(0); }
        else { setTy(dy * 0.6); setTx(0); }
      }
    }
  }
  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size > 0) return;
    setGesturing(false);
    if (!g) return;
    gesture.current = null;
    if (scale <= 1.05 && g.moved && many) {
      const dx = e.clientX - g.startX, dy = e.clientY - g.startY;
      if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 60) { goTo(index + (dx < 0 ? 1 : -1)); return; }
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 60) { goTo(index + (dy < 0 ? 1 : -1)); return; }
      reset();
      return;
    }
    if (scale <= 1.05) reset();
    if (!g.moved) {
      /* نقرة: إظهار/إخفاء الأزرار — ونقرتان: تقريب/تصغير */
      if (tapTimer.current) {
        window.clearTimeout(tapTimer.current);
        tapTimer.current = undefined;
        if (scale > 1) reset(); else setScale(2.5);
      } else {
        tapTimer.current = window.setTimeout(() => {
          tapTimer.current = undefined;
          setChrome((v) => !v);
        }, 300);
      }
    }
  }

  const railBtn = "flex h-11 w-11 min-h-11 items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur transition active:scale-90";
  const railLabel = "mt-1 text-center text-[11px] font-bold leading-none text-white drop-shadow";
  const chromeCls = `transition-opacity duration-300 ${showChrome ? "opacity-100" : "pointer-events-none opacity-0"}`;

  return (
    <div className="fadein fixed inset-0 z-[85] bg-black" role="dialog" aria-modal="true" aria-label={`عرض صورة: ${item.alt}`}>
      <div className="relative mx-auto h-dvh w-full max-w-[560px] overflow-hidden bg-black">
        {/* خلفية ضبابية من الصورة نفسها لملء الشاشة بأناقة */}
        <img src={item.src} alt="" aria-hidden="true" draggable={false}
          className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-2xl" />
        <div className="absolute inset-0 touch-none select-none"
          onPointerDown={onPointerDown} onPointerMove={onPointerMove}
          onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          onWheel={(e) => setScale((v) => Math.min(4, Math.max(1, v * (e.deltaY < 0 ? 1.12 : 0.89))))}>
          <img key={item.key ?? item.src} src={item.src} alt={item.alt} draggable={false}
            className="h-full w-full object-contain"
            style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})`, transition: gesturing ? "none" : "transform .25s ease" }} />
        </div>
        <div className={`pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 to-transparent ${chromeCls}`} aria-hidden="true" />
        <div className={`pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-black/85 via-black/40 to-transparent ${chromeCls}`} aria-hidden="true" />

        {flashHeart ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <span className="pop flex h-20 w-20 items-center justify-center rounded-full bg-black/45 text-4xl backdrop-blur">❤️</span>
          </div>
        ) : null}

        {/* الشريط العلوي: إغلاق + عدّاد + إعادة الحجم عند التقريب */}
        <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-3 pt-safe">
          <button type="button" aria-label="إغلاق الصورة" onClick={onClose} className={`${railBtn} mt-3`}>
            <Icon name="x" size={22} />
          </button>
          {many ? (
            <span className={`mt-3 rounded-full bg-black/45 px-3 py-1 text-xs font-bold text-white backdrop-blur ${chromeCls}`} dir="ltr">
              {index + 1} / {state.items.length}
            </span>
          ) : <span />}
          {zoomed ? (
            <button type="button" aria-label="إعادة حجم الصورة" onClick={reset}
              className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-black/55 px-4 font-bold text-[#D9B36A] backdrop-blur transition active:scale-95">
              <Icon name="gallery" size={16} /> الحجم الطبيعي
            </button>
          ) : (
            <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-xs font-bold text-[#D9B36A] backdrop-blur ${chromeCls}`}>
              <Icon name="gallery" size={13} /> صورة
            </span>
          )}
        </div>

        {/* أزرار جانبية داخل العارض — تختفي أثناء التقريب */}
        <div className={`absolute bottom-[7.5rem] end-3 z-20 flex flex-col items-center gap-2.5 transition-opacity ${sheetOpen ? "pointer-events-none opacity-0" : ""} ${chromeCls}`}>
          {socialTarget ? (
            <>
              <div className="relative flex flex-col items-center">
                {pickerOpen ? (
                  <div className="floatup absolute bottom-full end-0 z-10 mb-2 flex gap-1 rounded-full bg-black/70 p-1.5 backdrop-blur" role="group" aria-label="اختر تفاعلك">
                    {REACTIONS.map((r) => (
                      <button key={r.kind} type="button" onClick={() => like(r.kind)} aria-label={r.label} title={r.label}
                        className="flex h-11 w-11 items-center justify-center rounded-full text-2xl transition hover:scale-125">
                        {r.glyph}
                      </button>
                    ))}
                  </div>
                ) : null}
                <button type="button"
                  aria-label={mineInfo ? `تفاعلك: ${mineInfo.label} — اضغط للإلغاء، واضغط مطولًا للتغيير` : "أعجبني — اضغط مطولًا لاختيار تفاعل"}
                  onClick={() => {
                    if (!mine) { setFlashHeart(true); window.setTimeout(() => setFlashHeart(false), 650); }
                    like(mine ? (mine.kind as ReactionKind) : "like");
                  }}
                  onPointerDown={() => { pressTimer.current = window.setTimeout(() => setPickerOpen(true), 480); }}
                  onPointerUp={() => window.clearTimeout(pressTimer.current)}
                  onPointerLeave={() => window.clearTimeout(pressTimer.current)}
                  className={railBtn} style={mine ? { color: HEART_RED } : undefined}>
                  {mineInfo && mineInfo.kind !== "like"
                    ? <span className="text-[26px] leading-none">{mineInfo.glyph}</span>
                    : <Icon name="heart" size={27} filled={!!mine} />}
                </button>
                <span className={railLabel}>{reactionTotal > 0 ? reactionTotal : "إعجاب"}</span>
              </div>
              <div className="flex flex-col items-center">
                <button type="button" aria-label={`التعليقات والتقييم (${commentCount})`} onClick={() => setSheetOpen(true)} className={railBtn}>
                  <Icon name="chat" size={26} />
                </button>
                <span className={railLabel}>{commentCount > 0 ? commentCount : "تعليق"}</span>
              </div>
            </>
          ) : item.targetType === "gallery" && item.targetId != null ? (
            <div className="flex flex-col items-center">
              <button type="button" aria-label="قيّم هذه الصورة بالنجوم" onClick={() => setSheetOpen(true)}
                className={`${railBtn} text-[#D9B36A]`}>
                <Icon name="star" size={26} filled={!!ratingSummary?.mine} />
              </button>
              <span className={railLabel}>
                {ratingSummary && ratingSummary.count > 0 ? `${ratingSummary.avg} (${ratingSummary.count})` : "تقييم"}
              </span>
            </div>
          ) : null}
          {item.productId != null ? (
            <div className="flex flex-col items-center">
              <button type="button" aria-label={isFav ? "إزالة من المفضلة" : "حفظ في المفضلة"}
                onClick={() => toggleFav(item.productId!)}
                className={`${railBtn} ${isFav ? "text-[#e11d48]" : ""}`}>
                <Icon name="bookmark" size={25} filled={isFav} />
              </button>
              <span className={railLabel}>{isFav ? "محفوظ" : "حفظ"}</span>
            </div>
          ) : null}
          <div className="flex flex-col items-center">
            <button type="button" aria-label="مشاركة" onClick={() => void share()} className={railBtn}>
              <Icon name="send" size={24} />
            </button>
            <span className={railLabel}>مشاركة</span>
          </div>
          <div className="flex flex-col items-center">
            <a href={whatsappHref} target="_blank" rel="noreferrer" aria-label="اطلب عبر واتساب"
              className="flex h-11 w-11 min-h-11 items-center justify-center rounded-full bg-[#128c4b]/90 text-white shadow-lg ring-1 ring-white/15 backdrop-blur transition active:scale-90">
              <Icon name="whats" size={24} />
            </a>
            <span className={railLabel}>واتساب</span>
          </div>
        </div>

        {/* أزرار تنقل للشاشات الكبيرة */}
        {many ? (
          <div className={`absolute end-3 top-24 z-20 hidden flex-col gap-2 md:flex ${chromeCls}`}>
            <button type="button" aria-label="الصورة السابقة" disabled={index === 0} onClick={() => goTo(index - 1)}
              className={`${railBtn} rotate-180 disabled:opacity-35`}>
              <Icon name="down" size={20} />
            </button>
            <button type="button" aria-label="الصورة التالية" disabled={index >= state.items.length - 1} onClick={() => goTo(index + 1)}
              className={`${railBtn} disabled:opacity-35`}>
              <Icon name="down" size={20} />
            </button>
          </div>
        ) : null}

        {/* الوصف واسم المحل بالأسفل داخل العارض */}
        <div className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 px-4 pb-safe ${showChrome ? "[&_button]:pointer-events-auto" : ""} ${chromeCls}`}>
          <div className="pe-[4.5rem]">
            <div className="flex flex-wrap items-center gap-2.5">
              <Logo size={42} />
              <p className="font-display text-lg font-bold text-white drop-shadow">{item.storeName || storeName}</p>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-[#D9B36A] backdrop-blur">
                <Icon name="crown" size={11} /> تتابع المحل ✓
              </span>
              {item.isNewForMe ? <NewBadge /> : null}
              {item.priceText ? (
                <span className="rounded-full bg-[var(--gold)] px-3 py-0.5 font-display text-base font-bold text-[#3B2416]">{item.priceText}</span>
              ) : null}
            </div>
            {item.title ? (
              <p className="mt-1.5 font-bold text-white drop-shadow">{item.title}</p>
            ) : null}
            {item.caption && item.caption !== item.title ? (
              <button type="button" onClick={() => setCaptionOpen((v) => !v)} aria-expanded={captionOpen}
                className="mt-1 block w-full text-start">
                <span className={`whitespace-pre-wrap break-words leading-relaxed text-white/95 drop-shadow ${captionOpen ? "" : "line-clamp-2"}`}>
                  {item.caption}
                </span>
                {item.caption.length > 90 ? (
                  <span className="text-sm font-bold text-[#D9B36A]">{captionOpen ? "إخفاء" : "المزيد…"}</span>
                ) : null}
              </button>
            ) : null}
            <div className="mt-2.5 flex flex-wrap items-center gap-2 pb-3">
              {item.onOpenDetail ? (
                <button type="button" onClick={() => item.onOpenDetail?.()}
                  className="btn-gold min-h-11 px-5">
                  {item.detailLabel || "عرض التفاصيل"} <Icon name="back" size={16} />
                </button>
              ) : null}
              {item.targetType && item.targetId != null ? (
                <button type="button" onClick={() => void copyLink()} aria-label={`نسخ ${ITEM_LINK_LABELS[item.targetType]}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/15 px-4 font-bold text-white backdrop-blur transition active:scale-95">
                  <Icon name="link" size={16} /> نسخ الرابط
                </button>
              ) : null}
              {many && index < state.items.length - 1 ? (
                <span className="text-xs font-semibold text-white/60">اسحب للأعلى أو جانبًا للصورة التالية</span>
              ) : (
                <span className="text-xs font-semibold text-white/60">قرّب بإصبعين أو انقر مرتين</span>
              )}
            </div>
          </div>
          {many ? (
            <div className="flex items-center justify-center gap-1.5 pb-3" aria-hidden="true">
              {state.items.slice(0, 15).map((im, i) => (
                <span key={(im.key ?? im.src) + i}
                  className={`h-2 rounded-full transition-all ${i === index ? "w-6 bg-[#D9B36A]" : "w-2 bg-white/35"}`} />
              ))}
              {state.items.length > 15 ? <span className="text-xs font-bold text-white/60">…</span> : null}
            </div>
          ) : null}
        </div>

        {/* ورقة التعليقات والتقييم داخل العارض — حقل الكتابة مثبّت فوق لوحة المفاتيح */}
        {sheetOpen && item.targetType && item.targetId != null ? (
          <CommentsSheet
            title={socialTarget ? `التعليقات${commentCount ? ` (${commentCount})` : ""}` : "تقييم الصورة"}
            onClose={() => setSheetOpen(false)}
            header={(
              <StarRating targetType={item.targetType} targetId={item.targetId}
                summary={ratingSummary}
                me={socialProps.me} token={socialProps.token} notify={socialProps.notify}
                openAuth={socialProps.openAuth} />
            )}
            footer={socialTarget ? (
              <CommentComposer {...socialProps} targetType={socialTarget.type} targetId={socialTarget.id} />
            ) : null}>
            {socialTarget ? (
              <div className="mt-2 border-t border-[var(--border)] pt-1">
                <CommentsList {...socialProps} targetType={socialTarget.type} targetId={socialTarget.id} />
              </div>
            ) : null}
          </CommentsSheet>
        ) : null}
      </div>
    </div>
  );
}

/* عناصر عارض الصور من بيانات المحل الحقيقية، مع رابطها المباشر في
   رسالة الواتساب والمشاركة */
function productPhotoItem(p: Product, o: {
  storeName: string; whatsapp: string; categoryName?: string;
  rating?: WaRating; storeOpts?: WaOpts; onOpenDetail?: () => void;
}): PhotoItem | null {
  const img = productImage(p);
  if (!img) return null;
  return {
    key: `product-${p.id}`, src: img, alt: p.name,
    title: p.name, caption: p.description || undefined,
    priceText: shownPrice(p.price, p.currency, p.showPrice),
    storeName: o.storeName, targetType: "product", targetId: p.id, productId: p.id,
    isNewForMe: p.isNewForMe,
    shareText: waProduct(p, o.categoryName, o.rating, { ...o.storeOpts, contact: o.whatsapp }),
    whatsappHref: waLink(o.whatsapp, waProduct(p, o.categoryName, o.rating, { ...o.storeOpts, contact: o.whatsapp })),
    detailLabel: "عرض المنتج", onOpenDetail: o.onOpenDetail,
  };
}
function postPhotoItem(post: Post, storeName: string, whatsapp: string): PhotoItem | null {
  const img = post.imageUrl ?? (post.imageAsset ? ASSETS[post.imageAsset] : null);
  if (!img) return null;
  const price = shownPrice(post.price, post.currency, post.showPrice);
  return {
    key: `post-${post.id}`, src: img,
    alt: post.text.slice(0, 80) || "صورة منشور المحل",
    title: post.text.slice(0, 80) || "منشور المحل",
    caption: post.text || undefined, priceText: price,
    storeName, targetType: "post", targetId: post.id, isNewForMe: post.isNewForMe,
    shareText: waPost(post.text, { storeName, postId: post.id, contact: whatsapp, price }),
    whatsappHref: waLink(whatsapp, waPost(post.text, { storeName, postId: post.id, price, contact: whatsapp })),
  };
}
function offerPhotoItem(offer: Offer, storeName: string, whatsapp: string, rating?: WaRating): PhotoItem | null {
  if (!offer.imageUrl) return null;
  return {
    key: `offer-${offer.id}`, src: offer.imageUrl, alt: offer.title,
    title: offer.title, caption: offer.body || undefined,
    priceText: offerPriceText(offer),
    storeName, targetType: "offer", targetId: offer.id, isNewForMe: offer.isNewForMe,
    shareText: waOffer(offer, rating, { contact: whatsapp }),
    whatsappHref: waLink(whatsapp, waOffer(offer, rating, { contact: whatsapp })),
  };
}

/* ---------- مشغّل فيديو بملء الشاشة بأسلوب الريلز ----------
   الضغط على أي فيديو (منشور/عرض/منتج/إعلان) يفتحه غامرًا بملء الشاشة:
   كل الأزرار داخل المشغّل (إعجاب/تعليقات/مشاركة/حفظ/واتساب)، الوصف واسم
   المحل بالأسفل، شريط تقدم، كتم/تشغيل، والسحب لأعلى/أسفل للتنقل بين
   الفيديوهات. خارج المشغّل تبقى البطاقة مصغّرة: صورة + زر تشغيل + مدة. */
type ReelItem = {
  key: string;
  src: string;
  title: string;
  caption?: string;
  priceText?: string | null;
  storeName: string;
  targetType?: "post" | "offer" | "product";
  targetId?: number;
  productId?: number;
  shareText: string;
  whatsappHref?: string;
};
type ReelsState = { items: ReelItem[]; index: number } | null;
const ReelsCtx = createContext<(items: ReelItem[], index?: number) => void>(() => {});
function useReels() { return useContext(ReelsCtx); }

function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/* بطاقة فيديو مصغّرة خارج المشغّل: إطار من الفيديو + زر تشغيل + المدة */
function VideoThumb({ src, title, onOpen, className = "aspect-[4/3] max-h-[260px]", caption, price, compact = false }: {
  src: string; title: string; onOpen: () => void; className?: string;
  caption?: string; price?: string | null;
  /* compact = مربّع صغير في شبكة الخلاصة: زر تشغيل صغير ومدة وسعر فقط */
  compact?: boolean;
}) {
  const [dur, setDur] = useState<number | null>(null);
  return (
    <button type="button" onClick={onOpen} aria-label={`تشغيل الفيديو بملء الشاشة: ${title}`}
      className={`group relative block w-full overflow-hidden bg-black text-start ${className}`}>
      <video src={src} title={title} playsInline muted preload="metadata" aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          setDur(v.duration);
          if (v.duration > 0.3) { try { v.currentTime = 0.1; } catch { /* ignore */ } }
        }} />
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/25" aria-hidden="true" />
      <span className={`absolute inline-flex items-center gap-1 rounded-full bg-black/55 font-bold text-[#D9B36A] backdrop-blur ${compact ? "start-2 top-2 px-2 py-0.5 text-[10.5px]" : "start-3 top-3 gap-1.5 px-3 py-1 text-xs"}`}>
        <Icon name="video" size={compact ? 12 : 14} /> فيديو
      </span>
      {dur != null ? (
        <span className={`absolute rounded-full bg-black/65 font-bold text-white backdrop-blur ${compact ? "bottom-2 end-2 px-1.5 py-px text-[10.5px]" : "bottom-3 end-3 px-2.5 py-0.5 text-xs"}`} dir="ltr">
          {fmtDuration(dur)}
        </span>
      ) : null}
      <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
        <span className={`flex items-center justify-center rounded-full bg-[var(--gold)]/95 text-[#3B2416] shadow-2xl ring-4 ring-black/25 transition group-active:scale-90 ${compact ? "h-11 w-11" : "h-14 w-14"}`}>
          <Icon name="play" size={compact ? 20 : 26} filled />
        </span>
      </span>
      {compact ? (
        price ? (
          <span className="absolute bottom-2 start-2 max-w-[70%] truncate rounded-full bg-[var(--gold)] px-2 py-px text-[11.5px] font-bold text-[#3B2416]">{price}</span>
        ) : null
      ) : caption || price ? (
        <span className="absolute inset-x-0 bottom-0 block p-3 pe-16 text-white">
          {price ? (
            <span className="mb-1.5 inline-block rounded-full bg-[var(--gold)] px-3 py-0.5 font-display text-base font-bold text-[#3B2416]">{price}</span>
          ) : null}
          {caption ? <span className="line-clamp-2 block font-semibold leading-relaxed drop-shadow">{caption}</span> : null}
          <span className="mt-1 block text-xs font-bold text-[#D9B36A]">اضغط للمشاهدة والتفاعل داخل الفيديو</span>
        </span>
      ) : null}
    </button>
  );
}

/* اختيار الكتم يبقى داخل الجلسة: الفيديو يفتح بصوت مباشرة دائمًا،
   ولا يبقى صامتًا إلا إذا كتمه المستخدم بنفسه */
let reelsMutedPref = false;

function ReelsPlayer({ state, onClose, sheetOpen, onSheetChange, onIndexChange, socialProps, favoriteIds, toggleFav }: {
  state: NonNullable<ReelsState>;
  onClose: () => void;
  sheetOpen: boolean;
  onSheetChange: (open: boolean, replace?: boolean) => void;
  onIndexChange?: (index: number) => void;
  socialProps: SocialProps;
  favoriteIds: number[];
  toggleFav: (id: number) => void;
}) {
  const [index, setIndex] = useState(state.index);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(reelsMutedPref);
  const [autoMuted, setAutoMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [flash, setFlash] = useState<"play" | "pause" | "heart" | null>(null);
  const setSheetOpen = onSheetChange;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [captionOpen, setCaptionOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const touchY = useRef<number | null>(null);
  const tapTimer = useRef<number | undefined>(undefined);
  const pressTimer = useRef<number | undefined>(undefined);
  const refresh = useSocialRefresh();
  const item = state.items[index] ?? state.items[0]!;
  const many = state.items.length > 1;

  const rows = item.targetType && item.targetId != null
    ? (socialProps.social?.reactions ?? []).filter((r) => r.targetType === item.targetType && r.targetId === item.targetId)
    : [];
  const reactionTotal = rows.reduce((sum, r) => sum + r.count, 0);
  const mine = rows.find((r) => r.mine);
  const mineInfo = REACTIONS.find((r) => r.kind === mine?.kind);
  const commentCount = item.targetType && item.targetId != null
    ? (socialProps.social?.comments ?? []).filter((c) => c.targetType === item.targetType && c.targetId === item.targetId).length
    : 0;
  const isFav = item.productId != null && favoriteIds.includes(item.productId);

  const qc = useQueryClient();

  function showFlash(kind: "play" | "pause" | "heart") {
    setFlash(kind);
    window.setTimeout(() => setFlash((f) => (f === kind ? null : f)), 650);
  }
  function goTo(i: number) {
    const next = Math.min(state.items.length - 1, Math.max(0, i));
    if (next === index) return;
    setIndex(next); onIndexChange?.(next);
    setTime(0); setDuration(0); setSheetOpen(false, true); setPickerOpen(false); setCaptionOpen(false);
  }
  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) { void v.play().catch(() => undefined); showFlash("play"); }
    else { v.pause(); showFlash("pause"); }
  }
  function like(kind: ReactionKind = "like") {
    if (!item.targetType || item.targetId == null) return;
    if (!socialProps.me) { socialProps.openAuth(); return; }
    setPickerOpen(false);
    void doReact(qc, socialProps.token, socialProps.notify, item.targetType, item.targetId, kind);
  }
  function onVideoTap() {
    if (tapTimer.current) {
      window.clearTimeout(tapTimer.current);
      tapTimer.current = undefined;
      if (item.targetType && !mine) like("like");
      showFlash("heart");
      return;
    }
    tapTimer.current = window.setTimeout(() => { tapTimer.current = undefined; togglePlay(); }, 260);
  }
  async function share() {
    const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
    if (nav.share) { try { await nav.share({ text: item.shareText }); return; } catch { /* fall through */ } }
    window.open(`https://wa.me/?text=${encodeURIComponent(item.shareText)}`, "_blank", "noopener");
  }
  async function copyLink() {
    if (!item.targetType || item.targetId == null) return;
    try {
      await navigator.clipboard.writeText(itemLink(item.targetType, item.targetId));
      socialProps.notify(`تم نسخ ${ITEM_LINK_LABELS[item.targetType]} 🔗`);
    } catch { socialProps.notify("تعذر نسخ الرابط من المتصفح"); }
  }
  /* الصوت يعمل فورًا عند فتح الفيديو، وزر الكتم يحفظ اختيار المستخدم
     لبقية الجلسة والتنقل بين الفيديوهات */
  function setSound(nextMuted: boolean) {
    reelsMutedPref = nextMuted;
    setMuted(nextMuted);
    setAutoMuted(false);
    const v = videoRef.current;
    if (v) {
      v.muted = nextMuted;
      if (!nextMuted) { v.volume = 1; void v.play().catch(() => undefined); }
    }
  }

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  useEffect(() => {
    if (item.targetType && item.targetId != null) setItemHash(item.targetType, item.targetId);
    const v = videoRef.current;
    if (!v) return;
    /* أول ما يشتغل الفيديو يشتغل الصوت معه مباشرة (ضغطة الفتح إذن المستخدم)،
       ويبقى الصوت عند التنقل للفيديو التالي ما لم يكتمه المستخدم بنفسه */
    v.muted = reelsMutedPref;
    v.volume = 1;
    setMuted(reelsMutedPref);
    setAutoMuted(false);
    void v.play().catch(() => {
      if (reelsMutedPref) return;
      /* المتصفح منع الصوت التلقائي نادرًا: شغّل مؤقتًا وأظهر زر تشغيل الصوت،
         وأول لمسة على الفيديو تفعّله */
      v.muted = true;
      setMuted(true);
      setAutoMuted(true);
      void v.play().catch(() => undefined);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if (sheetOpen) setSheetOpen(false); else onClose(); }
      if (e.key === "ArrowDown") goTo(index + 1);
      if (e.key === "ArrowUp") goTo(index - 1);
      if (e.key === " ") { e.preventDefault(); togglePlay(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, sheetOpen]);

  const railBtn = "flex h-11 w-11 min-h-11 items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur transition active:scale-90";
  const railLabel = "mt-1 text-center text-[11px] font-bold leading-none text-white drop-shadow";

  return (
    <div className="fadein fixed inset-0 z-[85] bg-black" role="dialog" aria-modal="true" aria-label={`مشغّل فيديو: ${item.title}`}>
      <div className="relative mx-auto h-dvh w-full max-w-[560px] overflow-hidden bg-black"
        onPointerDownCapture={(e) => {
          if (autoMuted && (e.target as HTMLElement).tagName === "VIDEO") setSound(false);
        }}
        onTouchStart={(e) => { touchY.current = e.touches[0]?.clientY ?? null; }}
        onTouchEnd={(e) => {
          if (sheetOpen || touchY.current == null) return;
          const endY = e.changedTouches[0]?.clientY ?? touchY.current;
          const dy = endY - touchY.current;
          touchY.current = null;
          if (dy < -60) goTo(index + 1);
          else if (dy > 60) goTo(index - 1);
        }}>
        <video key={item.key} ref={videoRef} src={item.src} title={item.title}
          playsInline loop autoPlay muted={muted} preload="auto"
          className="absolute inset-0 h-full w-full object-contain"
          onClick={onVideoTap}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)} />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 to-transparent" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/85 via-black/40 to-transparent" aria-hidden="true" />

        {flash ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <span className="pop flex h-20 w-20 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur">
              {flash === "heart"
                ? <span className="text-4xl">❤️</span>
                : <Icon name={flash === "play" ? "play" : "pause"} size={38} filled />}
            </span>
          </div>
        ) : null}

        {/* الشريط العلوي: إغلاق + عدّاد + كتم */}
        <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-3 pt-safe">
          <button type="button" aria-label="إغلاق الفيديو" onClick={onClose} className={`${railBtn} mt-3`}>
            <Icon name="x" size={22} />
          </button>
          {many ? (
            <span className="mt-3 rounded-full bg-black/45 px-3 py-1 text-xs font-bold text-white backdrop-blur" dir="ltr">
              {index + 1} / {state.items.length}
            </span>
          ) : <span />}
          <button type="button" aria-label={muted ? "تشغيل الصوت" : "كتم الصوت"}
            onClick={() => setSound(!muted)}
            className={`${railBtn} mt-3`}>
            <Icon name={muted ? "mute" : "volume"} size={21} />
          </button>
        </div>

        {/* أزرار جانبية داخل المشغّل */}
        <div className={`absolute bottom-28 end-3 z-20 flex flex-col items-center gap-2.5 transition-opacity ${sheetOpen ? "pointer-events-none opacity-0" : ""}`}>
          {item.targetType && item.targetId != null ? (
            <>
              <div className="relative flex flex-col items-center">
                {pickerOpen ? (
                  <div className="floatup absolute bottom-full end-0 z-10 mb-2 flex gap-1 rounded-full bg-black/70 p-1.5 backdrop-blur" role="group" aria-label="اختر تفاعلك">
                    {REACTIONS.map((r) => (
                      <button key={r.kind} type="button" onClick={() => like(r.kind)} aria-label={r.label} title={r.label}
                        className="flex h-11 w-11 items-center justify-center rounded-full text-2xl transition hover:scale-125">
                        {r.glyph}
                      </button>
                    ))}
                  </div>
                ) : null}
                <button type="button"
                  aria-label={mineInfo ? `تفاعلك: ${mineInfo.label} — اضغط للإلغاء، واضغط مطولًا للتغيير` : "أعجبني — اضغط مطولًا لاختيار تفاعل"}
                  onClick={() => like(mine ? (mine.kind as ReactionKind) : "like")}
                  onPointerDown={() => { pressTimer.current = window.setTimeout(() => setPickerOpen(true), 480); }}
                  onPointerUp={() => window.clearTimeout(pressTimer.current)}
                  onPointerLeave={() => window.clearTimeout(pressTimer.current)}
                  className={railBtn} style={mine ? { color: HEART_RED } : undefined}>
                  {mineInfo && mineInfo.kind !== "like"
                    ? <span className="text-[26px] leading-none">{mineInfo.glyph}</span>
                    : <Icon name="heart" size={27} filled={!!mine} />}
                </button>
                <span className={railLabel}>{reactionTotal > 0 ? reactionTotal : "إعجاب"}</span>
              </div>
              <div className="flex flex-col items-center">
                <button type="button" aria-label={`التعليقات والتقييم (${commentCount})`} onClick={() => setSheetOpen(true)} className={railBtn}>
                  <Icon name="chat" size={26} />
                </button>
                <span className={railLabel}>{commentCount > 0 ? commentCount : "تعليق"}</span>
              </div>
            </>
          ) : null}
          {item.productId != null ? (
            <div className="flex flex-col items-center">
              <button type="button" aria-label={isFav ? "إزالة من المفضلة" : "حفظ في المفضلة"}
                onClick={() => toggleFav(item.productId!)}
                className={`${railBtn} ${isFav ? "text-[#e11d48]" : ""}`}>
                <Icon name="bookmark" size={25} filled={isFav} />
              </button>
              <span className={railLabel}>{isFav ? "محفوظ" : "حفظ"}</span>
            </div>
          ) : null}
          <div className="flex flex-col items-center">
            <button type="button" aria-label="مشاركة الفيديو" onClick={() => void share()} className={railBtn}>
              <Icon name="send" size={24} />
            </button>
            <span className={railLabel}>مشاركة</span>
          </div>
          {item.whatsappHref ? (
            <div className="flex flex-col items-center">
              <a href={item.whatsappHref} target="_blank" rel="noreferrer" aria-label="اطلب عبر واتساب"
                className="flex h-11 w-11 min-h-11 items-center justify-center rounded-full bg-[#128c4b]/90 text-white shadow-lg ring-1 ring-white/15 backdrop-blur transition active:scale-90">
                <Icon name="whats" size={24} />
              </a>
              <span className={railLabel}>واتساب</span>
            </div>
          ) : null}
        </div>

        {muted ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-64 flex justify-center px-4">
            <button type="button" onClick={() => setSound(false)} aria-label="تشغيل صوت الفيديو"
              className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-black/65 px-5 font-bold text-white shadow-2xl ring-1 ring-[#B98A3E]/70 backdrop-blur transition active:scale-95">
              <Icon name="volume" size={19} /> اضغط لتشغيل الصوت
            </button>
          </div>
        ) : null}

        {/* الوصف واسم المحل بالأسفل داخل المشغّل */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-4 pb-safe [&_button]:pointer-events-auto [&_[role=slider]]:pointer-events-auto">
          <div className="pe-[4.5rem]">
            <div className="flex flex-wrap items-center gap-2.5">
              <Logo size={42} />
              <p className="font-display text-lg font-bold text-white drop-shadow">{item.storeName}</p>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-[#D9B36A] backdrop-blur">
                <Icon name="crown" size={11} /> تتابع المحل ✓
              </span>
              {item.priceText ? (
                <span className="rounded-full bg-[var(--gold)] px-3 py-0.5 font-display text-base font-bold text-[#3B2416]">{item.priceText}</span>
              ) : null}
            </div>
            {item.title && item.title !== item.caption ? (
              <p className="mt-1.5 font-bold text-white drop-shadow">{item.title}</p>
            ) : null}
            {item.caption ? (
              <button type="button" onClick={() => setCaptionOpen((v) => !v)} aria-expanded={captionOpen}
                className="mt-1 block w-full text-start">
                <span className={`whitespace-pre-wrap break-words leading-relaxed text-white/95 drop-shadow ${captionOpen ? "" : "line-clamp-2"}`}>
                  {item.caption}
                </span>
                {item.caption.length > 90 ? (
                  <span className="text-sm font-bold text-[#D9B36A]">{captionOpen ? "إخفاء" : "المزيد…"}</span>
                ) : null}
              </button>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {item.targetType && item.targetId != null ? (
                <button type="button" onClick={() => void copyLink()} aria-label={`نسخ ${ITEM_LINK_LABELS[item.targetType]}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/15 px-4 font-bold text-white backdrop-blur transition active:scale-95">
                  <Icon name="link" size={16} /> نسخ الرابط
                </button>
              ) : null}
              {many && index < state.items.length - 1 ? (
                <span className="text-xs font-semibold text-white/60">اسحب للأعلى للفيديو التالي</span>
              ) : null}
            </div>
          </div>
          {/* شريط التقدم + الوقت المتبقي + تشغيل/إيقاف */}
          <div className="mt-3 flex items-center gap-3 pb-3">
            <button type="button" aria-label={playing ? "إيقاف الفيديو مؤقتًا" : "تشغيل الفيديو"} onClick={togglePlay}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition active:scale-90">
              <Icon name={playing ? "pause" : "play"} size={24} filled />
            </button>
            <div dir="ltr" role="slider" aria-label="تقديم الفيديو" aria-valuemin={0}
              aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(time)}
              className="relative h-11 flex-1 cursor-pointer"
              onClick={(e) => {
                const v = videoRef.current;
                if (!v || !duration) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                v.currentTime = ratio * duration;
                setTime(v.currentTime);
              }}>
              <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-white/30" aria-hidden="true" />
              <span className="absolute start-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[#D9B36A]" aria-hidden="true"
                style={{ width: `${duration ? Math.min(100, (time / duration) * 100) : 0}%` }} />
              <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow" aria-hidden="true"
                style={{ left: `${duration ? Math.min(100, (time / duration) * 100) : 0}%` }} />
            </div>
            <span className="shrink-0 text-sm font-bold text-white/85" dir="ltr">-{fmtDuration(Math.max(0, duration - time))}</span>
          </div>
        </div>

        {/* أزرار تنقل للشاشات الكبيرة */}
        {many ? (
          <div className="absolute end-3 top-24 z-20 hidden flex-col gap-2 md:flex">
            <button type="button" aria-label="الفيديو السابق" disabled={index === 0} onClick={() => goTo(index - 1)}
              className={`${railBtn} rotate-180 disabled:opacity-35`}>
              <Icon name="down" size={20} />
            </button>
            <button type="button" aria-label="الفيديو التالي" disabled={index >= state.items.length - 1} onClick={() => goTo(index + 1)}
              className={`${railBtn} disabled:opacity-35`}>
              <Icon name="down" size={20} />
            </button>
          </div>
        ) : null}

        {/* ورقة التعليقات والتقييم داخل المشغّل — حقل الكتابة مثبّت فوق لوحة المفاتيح */}
        {sheetOpen && item.targetType && item.targetId != null ? (
          <CommentsSheet
            title={`التعليقات${commentCount ? ` (${commentCount})` : ""}`}
            onClose={() => setSheetOpen(false)}
            header={(
              <StarRating targetType={item.targetType} targetId={item.targetId}
                summary={ratingOf(socialProps.social?.ratings, item.targetType, item.targetId)}
                me={socialProps.me} token={socialProps.token} notify={socialProps.notify}
                openAuth={socialProps.openAuth} />
            )}
            footer={(
              <CommentComposer {...socialProps} targetType={item.targetType} targetId={item.targetId} />
            )}>
            <div className="mt-2 border-t border-[var(--border)] pt-1">
              <CommentsList {...socialProps} targetType={item.targetType} targetId={item.targetId} />
            </div>
          </CommentsSheet>
        ) : null}
      </div>
    </div>
  );
}

function IconAccordion({ items, initial = null, cols = 2 }: { items: AccordionItem[]; initial?: string | null; cols?: 2 | 3 }) {
  const [open, setOpen] = useState<string | null>(initial);
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set(initial ? [initial] : []));
  const panelRef = useRef<HTMLDivElement>(null);
  function toggle(key: string) {
    const next = open === key ? null : key;
    setOpen(next);
    if (next) setSeen((prev) => new Set(prev).add(next));
    if (next) {
      window.setTimeout(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
    }
  }
  return (
    <div>
      <div className={`grid grid-cols-2 gap-2.5 ${cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-3"}`} role="group" aria-label="أقسام الصفحة">
        {items.map((item, i) => {
          const active = open === item.key;
          const lastOdd = items.length % 2 === 1 && i === items.length - 1;
          return (
            <button key={item.key} type="button" onClick={() => toggle(item.key)}
              aria-expanded={active} aria-controls={`panel-${item.key}`}
              className={`flex min-h-[58px] items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-start transition active:scale-[.98] ${lastOdd ? "col-span-2 sm:col-span-1" : ""} ${active
                ? "border-[#B98A3E] bg-[var(--surface2)] shadow-md"
                : "border-[var(--border)] bg-[var(--surface)] shadow-sm hover:border-[#B98A3E]/70"}`}>
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${active
                ? "border-[#F5E7C8]/60 bg-gradient-to-b from-[#D9B36A] to-[#B98A3E] text-[#3B2416]"
                : "border-[#B98A3E]/35 bg-[#B98A3E]/10 text-[var(--accent-strong)]"}`}>
                <Icon name={item.icon} size={19} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold leading-snug">{item.label}</span>
                {item.badge ? <span className="block text-xs font-semibold text-[var(--dim)]">{item.badge}</span> : null}
              </span>
              <span className={`shrink-0 text-[var(--accent-strong)] transition-transform duration-300 ${active ? "rotate-90" : "-rotate-90"}`}>
                <Icon name="back" size={16} />
              </span>
            </button>
          );
        })}
      </div>
      <div ref={panelRef} className="scroll-mt-24">
        {items.map((item) => (
          <section key={item.key} id={`panel-${item.key}`} hidden={open !== item.key}
            className={`${cardCls} fadein mt-3`} aria-label={item.label}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-display text-xl font-bold sm:text-2xl">
                <span className="text-[var(--accent-strong)]"><Icon name={item.icon} size={19} /></span>
                {item.label}
              </h2>
              <button type="button" onClick={() => setOpen(null)} aria-label={`إغلاق ${item.label}`}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface2)]/60 transition hover:border-[#B98A3E] active:scale-90">
                <Icon name="x" size={17} />
              </button>
            </div>
            {seen.has(item.key) ? item.content : null}
          </section>
        ))}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[15px] font-bold">{label}</span>
      {children}
    </label>
  );
}

/* حقل كلمة مرور بزر عين 👁 داخل الحقل (في طرف النهاية، يسارًا في RTL):
   الضغط يُظهر/يخفي، والأيقونة خطية أنيقة eye / eye-off */
function PasswordInput({ type: _type, className: _className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      <input {...props} type={show ? "text" : "password"} className={`${inputCls} pe-11`} />
      {/* عين صغيرة رفيعة بلا دائرة كبيرة — منطقة لمس مريحة وبصر خفيف */}
      <button type="button" aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} aria-pressed={show}
        title={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
        onClick={(e) => { e.preventDefault(); setShow((v) => !v); }}
        className="absolute end-0.5 top-1/2 flex h-11 w-10 -translate-y-1/2 items-center justify-center text-[var(--dim)] opacity-80 transition hover:text-[var(--accent-strong)] hover:opacity-100 focus-visible:outline-none focus-visible:text-[var(--accent-strong)] active:scale-90">
        <Icon name={show ? "eyeOff" : "eye"} size={18} />
      </button>
    </span>
  );
}

/* السعر اختياري وقت النشر: الأدمن يضيفه إن أراد، وزر «إظهار السعر» يتحكم بظهوره */
function PriceFields({ price, currency, showPrice, onChange, hint }: {
  price: string; currency: string; showPrice: boolean;
  onChange: (patch: { price?: string; currency?: string; showPrice?: boolean }) => void;
  hint: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface2)]/50 p-4">
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        <Field label="السعر (اختياري)">
          <input className={inputCls} inputMode="numeric" value={price} aria-label="السعر الاختياري"
            onChange={(e) => onChange({ price: e.target.value.replace(/[^\d]/g, "") })}
            placeholder="اتركه فارغًا إن لم ترد سعرًا" />
        </Field>
        <Field label="العملة">
          <input {...FIELDS.saveProduct.currency} className={inputCls} value={currency} aria-label="عملة السعر"
            onChange={(e) => onChange({ currency: e.target.value })} />
        </Field>
      </div>
      <label className="mt-3 flex cursor-pointer items-center gap-2.5 font-bold">
        <input type="checkbox" checked={showPrice} aria-label="إظهار السعر"
          onChange={(e) => onChange({ showPrice: e.target.checked })}
          className="h-6 w-6 shrink-0 accent-[#A87C36]" />
        إظهار السعر للزوار
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${showPrice && price ? "bg-[var(--cocoa)]/15 text-[var(--cocoa)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
          {showPrice && price ? "السعر ظاهر" : "السعر مخفي"}
        </span>
      </label>
      <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">{hint}</p>
    </div>
  );
}

function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-3 text-center sm:mb-6">
      <div className="mb-1.5 flex items-center justify-center gap-3 text-[var(--gold)] sm:mb-2">
        <span className="h-px w-10 bg-[var(--gold)]" />
        <Icon name="sparkle" size={16} />
        <span className="h-px w-10 bg-[var(--gold)]" />
      </div>
      <h2 className="whitespace-nowrap font-display text-[21px] font-bold leading-tight sm:text-3xl">{title}</h2>
      {sub ? <p className="mx-auto mt-0.5 max-w-md text-[12.5px] leading-relaxed text-[var(--dim)] sm:mt-1 sm:text-[15px]">{sub}</p> : null}
    </div>
  );
}

function EmptyState({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="pattern-bg rounded-3xl border border-dashed border-[var(--border)] px-6 py-12 text-center">
      <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--gold)]">
        <Icon name="sparkle" size={26} />
      </div>
      <p className="font-display text-xl font-bold">{title}</p>
      {sub ? <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">{sub}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/* ---------- product card ---------- */

function ProductCard({ p, categoryName, isFav, onOpen, onFav, whatsapp, rating, storeOpts, photoFeed }: {
  p: Product; categoryName?: string; isFav: boolean;
  onOpen: () => void; onFav: () => void; whatsapp: string;
  rating?: WaRating; storeOpts?: WaOpts;
  /* صور نفس القائمة: الضغط على الصورة يفتحها غامرة وكل الأزرار داخلها،
     والسحب يتنقل بين منتجات القائمة؛ والاسم يفتح صفحة المنتج */
  photoFeed?: PhotoItem[]; photoIndex?: number;
}) {
  const img = productImage(p);
  const openPhoto = usePhotoViewer();
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border sm:rounded-3xl border-[var(--border)] bg-[var(--surface)] shadow-sm transition hover:shadow-xl">
      <div className="relative">
        <button type="button"
          onClick={() => (img && photoFeed?.length
            ? openPhoto(photoFeed, Math.max(0, photoFeed.findIndex((x) => x.key === `product-${p.id}`)))
            : onOpen())}
          aria-label={img && photoFeed?.length ? `فتح صورة ${p.name} بملء الشاشة` : `عرض ${p.name}`}
          className="relative block w-full overflow-hidden">
          {img ? (
            <>
              <img src={img} alt={p.name} className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" decoding="async" />
            </>
          ) : (
            <div className="pattern-bg flex aspect-[4/3] w-full items-center justify-center text-[var(--gold)]">
              <Icon name="box" size={44} />
            </div>
          )}
        </button>
        {p.videoUrl ? (
          <span className="absolute bottom-1.5 end-1.5 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] sm:bottom-3 sm:end-3 sm:px-3 sm:py-1 sm:text-xs font-bold text-white">
            <Icon name="play" size={12} /> فيديو
          </span>
        ) : null}
        <span className="absolute top-1.5 start-1.5 flex flex-col items-start gap-1 sm:top-3 sm:start-3 sm:gap-1.5">
          {p.isNewForMe ? <NewBadge /> : null}
          {p.featured ? (
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[var(--walnut)]/85 px-2.5 py-0.5 text-[10.5px] font-bold leading-tight text-[#D9B36A] ring-1 ring-[#B98A3E]/50">
              <Icon name="star" size={13} /> مميز
            </span>
          ) : null}
        </span>
        {!p.available ? (
          <span className="absolute bottom-1.5 start-1.5 rounded-full bg-[var(--danger)] px-2 py-0.5 text-[10px] sm:bottom-3 sm:start-3 sm:px-3 sm:py-1 sm:text-xs font-bold text-white">غير متوفر حاليًا</span>
        ) : null}
        <button type="button" onClick={onFav} aria-label={isFav ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}
          className={`absolute top-1.5 end-1.5 flex h-8 w-8 min-h-8 items-center justify-center rounded-full shadow-sm backdrop-blur-sm transition active:scale-90 sm:top-3 sm:end-3 sm:h-11 sm:min-h-11 sm:w-11 ${isFav ? "bg-white/95 text-[#e11d48] ring-1 ring-[#e11d48]/40" : "bg-black/35 text-white ring-1 ring-white/25 hover:bg-black/50"}`}>
          <Icon name="heart" size={17} filled={isFav} />
        </button>
      </div>
      <div className="flex flex-1 flex-col p-2 sm:p-3">
        {categoryName ? <p className="truncate text-[10px] font-semibold text-[var(--accent-strong)] sm:text-[11px]">{categoryName}</p> : null}
        <button type="button" onClick={onOpen} className="mt-0.5 block min-h-0 text-start" aria-label={`عرض ${p.name}`}>
          <h3 className="line-clamp-2 font-display text-[12.5px] font-bold leading-snug sm:text-[15px]">{p.name}</h3>
        </button>
        {p.ratingCount > 0 ? (
          <p className="mt-0.5 flex items-center gap-1 text-[11px] font-bold text-[#C08A2D] sm:mt-1 sm:text-[13px]">
            <Icon name="star" size={14} filled /> {p.ratingAvg}
            <span className="font-semibold text-[var(--dim)]">({p.ratingCount})</span>
          </p>
        ) : null}
        <div className="mt-auto flex items-center justify-between gap-1.5 pt-1.5 sm:gap-2 sm:pt-2.5">
          <span className={`min-w-0 leading-tight sm:truncate font-bold ${!hasPrice(p) ? "text-[10.5px] leading-tight text-[var(--accent-strong)] sm:text-[12px]" : "text-[13px] text-[var(--text)] sm:text-[15px]"}`}>{priceText(p)}</span>
          <a href={waLink(whatsapp, waProduct(p, categoryName, rating, storeOpts))} target="_blank" rel="noreferrer"
            aria-label={`استفسر واتساب عن ${p.name}`} title="استفسر واتساب"
            className="flex h-8 w-8 min-h-8 shrink-0 items-center justify-center rounded-full bg-[#128c4b]/90 text-white shadow transition active:scale-95 sm:h-11 sm:min-h-11 sm:w-11">
            <Icon name="whats" size={18} />
          </a>
        </div>
      </div>
    </article>
  );
}

/* ---------- auth modal ---------- */

/* شاشة الدخول: لا يوجد زائر — غير المسجّل يرى هذه الشاشة فقط (شعار المحل
   واسمه وشعاره والدخول بجوجل أو الهاتف/البريد)، وبعد الدخول يفتح الموقع كاملًا.
   entry = شاشة كاملة عند فتح الموقع؛ بدونها نافذة منبثقة. */
function AuthModal({ hasAdmin, onClose, onAuthed, notify, entry }: {
  hasAdmin: boolean; onClose: () => void;
  onAuthed: (token: string) => void; notify: (msg: string) => void;
  entry?: { storeName: string; slogan: string };
}) {
  const [tab, setTab] = useState<"login" | "register">(hasAdmin ? "login" : "register");
  const [name, setName] = useState("");
  const [region, setRegion] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [googleFailed, setGoogleFailed] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement>(null);

  /* رد جوجل: نرسل رمز الهوية للخادم ليتحقق منه ويربطه بالحساب.
     إن كان البريد مسجلًا من قبل (كحساب المدير) يدخل لحسابه نفسه بصلاحياته. */
  async function handleGoogleCredential(credential: string) {
    setError("");
    setBusy(true);
    try {
      const res = await api.googleLogin({ credential });
      onAuthed(res.token);
      notify(res.isFirstAdmin
        ? "أهلًا بك! أنت أول مسجل، فأصبحت مدير المتجر بكل الصلاحيات 👑"
        : res.isNew
          ? `أهلًا بك ${res.user.name}، تم إنشاء حسابك عبر جوجل وأصبحت متابعًا للمحل ❤️`
          : `أهلًا بعودتك ${res.user.name}`);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(/[\u0600-\u06FF]/.test(msg) ? msg
        : "تعذر الدخول عبر جوجل الآن — حاول مرة أخرى أو سجّل برقم الهاتف أو البريد");
    } finally { setBusy(false); }
  }
  const googleHandlerRef = useRef(handleGoogleCredential);
  googleHandlerRef.current = handleGoogleCredential;

  useEffect(() => {
    let cancelled = false;
    loadGoogleIdentity()
      .then(() => {
        if (cancelled || !window.google?.accounts?.id) return;
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response: { credential?: string }) => {
            if (response.credential) void googleHandlerRef.current(response.credential);
            else setError("تعذر الدخول عبر جوجل — سجّل بالهاتف أو البريد");
          },
          error_callback: () => {
            setError("تعذر الدخول عبر جوجل — سجّل بالهاتف أو البريد");
          },
          auto_select: false,
          cancel_on_tap_outside: true,
          ux_mode: "popup",
          context: "signin",
          itp_support: true,
        });
        setGoogleReady(true);
      })
      .catch(() => { if (!cancelled) setGoogleFailed(true); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const el = googleBtnRef.current;
    if (!googleReady || !el || !window.google?.accounts?.id) return;
    el.innerHTML = "";
    const width = Math.min(400, Math.max(240, Math.floor(el.clientWidth) || 320));
    window.google.accounts.id.renderButton(el, {
      type: "standard",
      theme: "outline",
      size: "large",
      text: tab === "register" ? "signup_with" : "signin_with",
      shape: "pill",
      logo_alignment: "left",
      locale: "ar",
      width,
    });
  }, [googleReady, tab]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (tab === "register" && name.trim().length < 2) { setError("اكتب اسمك الكامل"); return; }
    if (identifier.trim().length < 3) { setError("اكتب رقم الهاتف أو البريد الإلكتروني"); return; }
    if (password.length < 6) { setError("كلمة المرور ٦ أحرف على الأقل"); return; }
    setBusy(true);
    // Same normalization the server applies: Arabic-Indic digits → Latin,
    // phone separators dropped, email lowercased.
    let cleanId = identifier.trim().toLowerCase()
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
    if (!cleanId.includes("@")) cleanId = cleanId.replace(/[\s\-()]/g, "");
    try {
      if (tab === "register") {
        const res = await api.register({
          name: name.trim(), identifier: cleanId, password,
          phone: cleanId.includes("@") ? "" : cleanId,
          region: region.trim(),
        });
        onAuthed(res.token);
        notify(res.isFirstAdmin
          ? "أهلًا بك! أنت أول مسجل، فأصبحت مدير المتجر بكل الصلاحيات 👑"
          : `أهلًا بك ${res.user.name}، تم إنشاء حسابك وأصبحت متابعًا للمحل ❤️`);
      } else {
        const res = await api.login({ identifier: cleanId, password });
        onAuthed(res.token);
        notify(`أهلًا بعودتك ${res.user.name}`);
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      const issues = (err as { issues?: { path?: unknown }[] } | null)?.issues;
      const field = Array.isArray(issues)
        ? issues.map((i) => (Array.isArray(i.path) ? String(i.path[0] ?? "") : "")).find(Boolean)
        : undefined;
      const fieldMsg: Record<string, string> = {
        name: "اكتب اسمك الكامل (حرفان على الأقل)",
        identifier: "اكتب رقم هاتف أو بريدًا إلكترونيًا صحيحًا",
        password: "كلمة المرور ٦ أحرف على الأقل",
        phone: "رقم الهاتف غير صحيح",
      };
      setError(/[\u0600-\u06FF]/.test(msg) ? msg
        : (field && fieldMsg[field]) || "تعذر إتمام العملية الآن — تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى");
    } finally { setBusy(false); }
  }

  const card = (
      <div className="rise w-full max-w-md rounded-[2rem] border border-[#B98A3E]/40 bg-[var(--bg)] p-6 shadow-2xl sm:p-7">
        {entry ? null : (
          <div className="mb-5 flex items-start justify-between">
            <Logo size={64} />
            <button type="button" onClick={onClose} aria-label="إغلاق" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)]">
              <Icon name="x" size={18} />
            </button>
          </div>
        )}

        {!hasAdmin ? (
          <p className="mb-5 flex items-center justify-center gap-2 rounded-2xl border border-[var(--gold)] bg-[var(--surface2)] px-4 py-3 text-center text-sm font-bold">
            <span className="text-[var(--gold)]"><Icon name="crown" size={20} /></span>
            أول حساب يُسجَّل يصبح مدير المحل
          </p>
        ) : null}

        <div className="mb-5 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface2)] p-1">
          {([["login", "تسجيل الدخول"], ["register", "حساب جديد"]] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => { setTab(key); setError(""); }}
              className={`min-h-11 rounded-full py-2.5 font-bold transition ${tab === key ? "bg-gradient-to-b from-[#D9B36A] to-[#B98A3E] text-[#3B2416] shadow-md" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
              {label}
            </button>
          ))}
        </div>

        <div className="mb-5">
          <div ref={googleBtnRef} aria-label={tab === "register" ? "إنشاء حساب عبر جوجل" : "الدخول عبر جوجل"}
            className={`flex min-h-11 items-center justify-center ${busy ? "pointer-events-none opacity-60" : ""}`} />
          {!googleReady && !googleFailed ? (
            <p className="flex min-h-11 items-center justify-center gap-2.5 rounded-full border border-[var(--border)] bg-white px-5 font-bold text-[#3c4043]" role="status">
              <GoogleG /> جارٍ التحميل…
            </p>
          ) : null}
          {googleFailed ? (
            <p role="alert" className="rounded-xl bg-[var(--danger)]/10 px-4 py-3 text-center text-sm font-semibold text-[var(--danger)]">
              تعذر تحميل زر جوجل — سجّل بالهاتف أو البريد
            </p>
          ) : null}
          <div className="mt-5 flex items-center gap-3" aria-hidden="true">
            <span className="h-px flex-1 bg-[var(--border)]" />
            <span className="text-[13px] font-semibold text-[var(--dim)]">أو بالهاتف / البريد</span>
            <span className="h-px flex-1 bg-[var(--border)]" />
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {tab === "register" ? (
            <>
              <Field label="الاسم الكامل">
                <input {...FIELDS.register.name} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: أحمد محمد" autoComplete="name" />
              </Field>
              <Field label="المدينة / المنطقة (اختياري)">
                <input {...FIELDS.register.region} className={inputCls} value={region} onChange={(e) => setRegion(e.target.value)} placeholder="مثال: صنعاء — هايل" autoComplete="address-level2" />
              </Field>
            </>
          ) : null}
          <Field label="رقم الهاتف أو البريد الإلكتروني">
            <input {...FIELDS.register.identifier} className={inputCls} value={identifier} onChange={(e) => setIdentifier(e.target.value)}
              placeholder="77xxxxxxx أو name@mail.com" autoComplete="username" dir="ltr" style={{ textAlign: "right" }} />
          </Field>
          <Field label="كلمة المرور">
            <PasswordInput {...FIELDS.register.password} value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder="٦ أحرف على الأقل" autoComplete={tab === "login" ? "current-password" : "new-password"} />
          </Field>
          {error ? <p role="alert" className="rounded-xl bg-[var(--danger)]/10 px-4 py-3 text-sm font-semibold text-[var(--danger)]">{error}</p> : null}
          <button type="submit" disabled={busy} className={`${goldBtn} w-full text-lg`}>
            {busy ? "جارٍ التنفيذ…" : tab === "login" ? "دخول" : "إنشاء الحساب"}
          </button>
        </form>
      </div>
  );
  if (entry) {
    return (
      <div className="pattern-bg relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[#2A190E] px-4 py-10 pt-safe pb-safe">
        <img src={majlis1} alt="" aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#2A190E]/70 via-[#2A190E]/55 to-[#2A190E]" aria-hidden="true" />
        <div className="rise relative mb-7 flex flex-col items-center text-center">
          <Logo size={112} />
          <h1 className="mt-4 font-display text-4xl font-bold text-[#FAF3E7]">{entry.storeName}</h1>
          <p className="mt-1.5 font-display text-xl text-[#D9B36A]">{entry.slogan}</p>
        </div>
        <div className="relative flex w-full justify-center">{card}</div>
      </div>
    );
  }
  return (
    <div className="fadein fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="تسجيل الدخول أو إنشاء حساب">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto pb-safe">{card}</div>
    </div>
  );
}

/* ---------- main app ---------- */

export function App() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => {
    try { return localStorage.getItem("alarabi_token"); } catch { return null; }
  });
  const [view, setView] = useState<View>({ kind: "home" });
  const [authOpen, setAuthOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [footerHoursOpen, setFooterHoursOpen] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | undefined>(undefined);

  function notify(msg: string) {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    // رسالة أطول تبقى أطول قليلًا حتى تُقرأ، ثم تختفي وحدها
    const ms = Math.min(8000, Math.max(4200, 3200 + msg.length * 60));
    toastTimer.current = window.setTimeout(() => setToast(""), ms);
  }
  function dismissToast() {
    window.clearTimeout(toastTimer.current);
    setToast("");
  }

  /* لا زائر: المحتوى يُطلب بجلسة صالحة فقط، وقبل الدخول هوية المحل الأساسية */
  const entryQ = useQuery({
    queryKey: ["entry"],
    queryFn: () => api.getEntry({}),
    enabled: !token,
  });
  const storeQ = useQuery({
    queryKey: ["storefront", token],
    queryFn: () => api.getStorefront({ token: token ?? "" }),
    enabled: !!token,
  });
  const socialQ = useQuery({
    queryKey: ["social", token],
    queryFn: () => api.getSocial({ token: token ?? "" }),
    enabled: !!token,
  });
  const store = storeQ.data;
  const me = store?.me ?? null;
  const isAdmin = me?.role === "admin";
  /* لا علامة مائية على الصور لأحد — المدير والمستخدم يريانها نظيفة.
     إعفاء المدير من روادع الحفظ يقرره الخادم حسب دور الجلسة. */
  const adminExempt = store?.adminExempt === true;
  const [photo, setPhoto] = useState<PhotoState>(null);
  const [reels, setReels] = useState<ReelsState>(null);
  /* رابط مباشر (#post=ID ونحوه): يبقى منتظرًا حتى تسجيل الدخول وتحميل
     البيانات، ثم يأخذ المستخدم للعنصر نفسه ويفتحه */
  const [pendingLink, setPendingLink] = useState(parseItemHash);
  const [adminTab, setAdminTabState] = useState("overview");
  const [photoSheet, setPhotoSheet] = useState(false);
  const [reelsSheet, setReelsSheet] = useState(false);

  /* ===== سجل الرجوع الموحّد =====
     كل صفحة وعارض صورة ومشغّل فيديو وورقة تعليقات وقائمة وقسم إدارة
     مدخلٌ في سجل المتصفح مع موضع تمريره. زر رجوع الجهاز (أو زر الإغلاق
     داخل العارض) يعود للمدخل السابق نفسه: نفس الصفحة ونفس التمرير،
     وورقة التعليقات تُغلق أولًا قبل العارض، والعارض قبل الصفحة */
  type NavEntry = {
    view: View; scrollY: number;
    photo: PhotoState; reels: ReelsState;
    photoSheet: boolean; reelsSheet: boolean;
    authOpen: boolean; menuOpen: boolean; adminTab: string;
  };
  const navStack = useRef<NavEntry[]>([]);
  const navIndex = useRef(0);
  const navReady = useRef(false);
  function entryUrl(e: NavEntry): string {
    let hash = "";
    const photoItem = e.photo?.items[e.photo.index];
    const reelItem = e.reels?.items[e.reels.index];
    if (photoItem?.targetType && photoItem.targetId != null) hash = `#${photoItem.targetType}=${photoItem.targetId}`;
    else if (reelItem?.targetType && reelItem.targetId != null) hash = `#${reelItem.targetType}=${reelItem.targetId}`;
    else if (e.view.kind === "product") hash = `#product=${e.view.id}`;
    return `${window.location.pathname}${window.location.search}${hash}`;
  }
  /* التمرير قد يكون داخل حاوية الشل لا النافذة: نكتشف العنصر القابل
     للتمرير فعليًا ونحفظ موضعه ونعيده كما هو */
  function getScroller(): Element | null {
    /* اصعد من المحتوى: أول جدٍّ بفيض تمرير فعلي هو الحاوية الحقيقية */
    let el: Element | null = document.querySelector("main");
    while (el && el !== document.body) {
      const overflowY = getComputedStyle(el).overflowY;
      if ((overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay")
        && el.scrollHeight > el.clientHeight + 4) return el;
      el = el.parentElement;
    }
    return document.scrollingElement;
  }
  function getScrollY(): number {
    return getScroller()?.scrollTop ?? window.scrollY;
  }
  function snapshot(overrides: Partial<NavEntry> = {}): NavEntry {
    return {
      view, scrollY: getScrollY(), photo, reels,
      photoSheet, reelsSheet, authOpen, menuOpen, adminTab, ...overrides,
    };
  }
  function scheduleScroll(y: number) {
    const go = () => {
      const scroller = getScroller();
      if (scroller) scroller.scrollTop = y;
      window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
    };
    requestAnimationFrame(go);
    window.setTimeout(go, 60);
    window.setTimeout(go, 250);
  }
  function applyEntry(e: NavEntry, scroll = true) {
    setView(e.view); setPhoto(e.photo); setReels(e.reels);
    setPhotoSheet(e.photoSheet); setReelsSheet(e.reelsSheet);
    setAuthOpen(e.authOpen); setMenuOpen(e.menuOpen); setAdminTabState(e.adminTab);
    if (scroll) scheduleScroll(e.scrollY);
  }
  function pushEntry(entry: NavEntry, replace = false, scroll = true) {
    /* احفظ موضع تمرير الصفحة الحالية قبل مغادرتها للرجوع إليه تمامًا */
    const cur = navStack.current[navIndex.current];
    if (cur && !photo && !reels) cur.scrollY = getScrollY();
    navStack.current = navStack.current.slice(0, navIndex.current + 1);
    navStack.current.push(entry);
    navIndex.current += 1;
    try {
      const state = { alarabiNav: navIndex.current };
      if (replace) window.history.replaceState(state, "", entryUrl(entry));
      else window.history.pushState(state, "", entryUrl(entry));
    } catch { /* ignore */ }
    applyEntry(entry, scroll);
  }
  function navigate(next: View) {
    if (JSON.stringify(next) === JSON.stringify(view) && !photo && !reels && !authOpen) {
      setMenuOpen(false); scheduleScroll(0); return;
    }
    /* التنقل من القائمة يستبدل مدخلها فلا يعيد الرجوع فتحها */
    pushEntry(snapshot({
      view: next, scrollY: 0, photo: null, reels: null,
      photoSheet: false, reelsSheet: false, authOpen: false, menuOpen: false,
    }), menuOpen);
  }
  function goBack() {
    if (navIndex.current > 0) window.history.back();
    else navigate({ kind: "home" });
  }
  function openPhoto(items: PhotoItem[], index = 0) {
    pushEntry(snapshot({ photo: { items, index }, photoSheet: false, menuOpen: false }), false, false);
  }
  function openReels(items: ReelItem[], index = 0) {
    pushEntry(snapshot({ reels: { items, index }, reelsSheet: false, menuOpen: false }), false, false);
  }
  function closeOverlay() {
    if (navIndex.current > 0) window.history.back();
    else { setPhoto(null); setReels(null); setPhotoSheet(false); setReelsSheet(false); }
  }
  function changeSheet(which: "photo" | "reels", open: boolean, replace = false) {
    const isOpen = which === "photo" ? photoSheet : reelsSheet;
    if (open === isOpen) return;
    if (open) {
      pushEntry(snapshot(which === "photo" ? { photoSheet: true } : { reelsSheet: true }), false, false);
    } else if (replace) {
      const cur = navStack.current[navIndex.current];
      if (cur) { if (which === "photo") cur.photoSheet = false; else cur.reelsSheet = false; }
      if (which === "photo") setPhotoSheet(false); else setReelsSheet(false);
    } else if (navIndex.current > 0) {
      window.history.back();
    } else if (which === "photo") setPhotoSheet(false); else setReelsSheet(false);
  }
  function noteViewerIndex(which: "photo" | "reels", index: number) {
    for (const e of navStack.current) {
      if (which === "photo" && e.photo && photo && e.photo.items === photo.items) {
        e.photo = { ...e.photo, index };
      }
      if (which === "reels" && e.reels && reels && e.reels.items === reels.items) {
        e.reels = { ...e.reels, index };
      }
    }
  }
  function openAuth() {
    if (authOpen) return;
    pushEntry(snapshot({ authOpen: true, menuOpen: false }), false, false);
  }
  function closeAuth() {
    if (navIndex.current > 0) window.history.back();
    else setAuthOpen(false);
  }
  function toggleMenu() {
    if (menuOpen) { if (navIndex.current > 0) window.history.back(); else setMenuOpen(false); }
    else pushEntry(snapshot({ menuOpen: true }), false, false);
  }
  function closeMenu() {
    if (!menuOpen) return;
    if (navIndex.current > 0) window.history.back();
    else setMenuOpen(false);
  }
  function navigateAdminTab(tab: string) {
    if (tab === adminTab) return;
    pushEntry(snapshot({ adminTab: tab, scrollY: 0, menuOpen: false }));
  }
  function navigateCatalogCategory(categoryId: number | null) {
    if (view.kind === "catalog" && view.categoryId === categoryId) return;
    pushEntry(snapshot({
      view: { kind: "catalog", categoryId }, scrollY: getScrollY(), menuOpen: false,
    }), false, false);
  }
  useEffect(() => {
    if (!navReady.current) {
      navReady.current = true;
      const first = snapshot();
      navStack.current = [first];
      navIndex.current = 0;
      try { window.history.replaceState({ alarabiNav: 0 }, "", entryUrl(first)); } catch { /* ignore */ }
    }
    const onPop = (e: PopStateEvent) => {
      const idx = (e.state as { alarabiNav?: number } | null)?.alarabiNav;
      if (typeof idx !== "number") return; /* طبقة محلية يعالجها خطّافها */
      const entry = navStack.current[idx];
      if (!entry) return;
      navIndex.current = idx;
      setPendingLink(null);
      applyEntry(entry);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* موضع التمرير الحالي يُحفظ باستمرار في مدخل الصفحة */
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (photo || reels || authOpen) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const cur = navStack.current[navIndex.current];
        if (cur) cur.scrollY = getScrollY();
      });
    };
    /* capture يلتقط تمرير الحاوية الداخلية أيضًا */
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => { window.removeEventListener("scroll", onScroll, { capture: true }); cancelAnimationFrame(raf); };
  }, [photo, reels, authOpen]);
  useEffect(() => {
    if (view.kind === "product") setItemHash("product", view.id);
  }, [view]);
  useEffect(() => {
    if (!pendingLink || !store) return;
    const { kind, id } = pendingLink;
    const name = store.settings.storeName ?? "العربي للمفروشات";
    const wa = store.settings.whatsapp ?? "967778090949";
    const scrollToItem = () => {
      window.setTimeout(() => {
        document.getElementById(`${kind}-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 450);
    };
    if (kind === "product") {
      if (!store.products.some((x) => x.id === id)) { setPendingLink(null); notify("هذا المنتج لم يعد موجودًا"); return; }
      setPendingLink(null);
      navigate({ kind: "product", id });
      return;
    }
    if (kind === "post") {
      const posts = socialQ.data?.posts;
      if (!posts) return; /* انتظر تحميل المنشورات */
      const post = posts.find((x) => x.id === id);
      setPendingLink(null);
      if (!post) { notify("هذا المنشور لم يعد موجودًا"); return; }
      const items = posts.map((x) => postPhotoItem(x, name, wa)).filter((x): x is PhotoItem => !!x);
      const idx = items.findIndex((x) => x.targetId === id);
      if (idx >= 0) {
        pushEntry(snapshot({ view: { kind: "feed" }, scrollY: 0, photo: { items, index: idx } }), false, false);
        return;
      }
      if (post.videoUrl) {
        pushEntry(snapshot({ view: { kind: "feed" }, scrollY: 0, reels: { items: [{
          key: `post-${post.id}`, src: post.videoUrl,
          title: post.text.slice(0, 80) || "فيديو منشور المحل",
          caption: post.text || undefined,
          priceText: shownPrice(post.price, post.currency, post.showPrice),
          storeName: name, targetType: "post", targetId: post.id,
          shareText: waPost(post.text, { storeName: name, postId: post.id, contact: wa, price: shownPrice(post.price, post.currency, post.showPrice) }),
          whatsappHref: waLink(wa, waPost(post.text, { storeName: name, postId: post.id, price: shownPrice(post.price, post.currency, post.showPrice), contact: wa })),
        }], index: 0 } }), false, false);
        return;
      }
      navigate({ kind: "feed" });
      scrollToItem();
      return;
    }
    if (kind === "offer") {
      const offer = store.offers.find((x) => x.id === id);
      setPendingLink(null);
      if (!offer) { notify("هذا العرض لم يعد موجودًا"); return; }
      const items = store.offers
        .map((x) => offerPhotoItem(x, name, wa, ratingOf(store.ratings, "offer", x.id)))
        .filter((x): x is PhotoItem => !!x);
      const idx = items.findIndex((x) => x.targetId === id);
      if (idx >= 0) {
        pushEntry(snapshot({ view: { kind: "offers" }, scrollY: 0, photo: { items, index: idx } }), false, false);
        return;
      }
      if (offer.videoUrl) {
        pushEntry(snapshot({ view: { kind: "offers" }, scrollY: 0, reels: { items: [{
          key: `offer-${offer.id}`, src: offer.videoUrl, title: offer.title,
          caption: offer.body || undefined, priceText: offerPriceText(offer),
          storeName: name, targetType: "offer", targetId: offer.id,
          shareText: waOffer(offer, ratingOf(store.ratings, "offer", offer.id), { contact: wa }),
          whatsappHref: waLink(wa, waOffer(offer, ratingOf(store.ratings, "offer", offer.id), { contact: wa })),
        }], index: 0 } }), false, false);
        return;
      }
      navigate({ kind: "offers" });
      scrollToItem();
      return;
    }
    /* gallery */
    const photos = store.gallery.filter((g) => g.imageUrl);
    setPendingLink(null);
    const idx = photos.findIndex((g) => g.id === id);
    if (idx >= 0) {
      pushEntry(snapshot({ view: { kind: "gallery" }, scrollY: 0, photo: {
        items: photos.map((g) => ({
          key: `gallery-${g.id}`, src: g.imageUrl ?? "",
          alt: g.caption || "صورة من جولة المحل",
          title: g.caption || "من جولة المحل", storeName: name,
          targetType: "gallery" as const, targetId: g.id,
        })),
        index: idx,
      } }), false, false);
    } else {
      navigate({ kind: "gallery" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingLink, store, socialQ.data]);
  const [covered, setCovered] = useState(false);

  /* روادع حفظ/لقطة الشاشة للمستخدم المسجّل فقط — الأدمن معفى تمامًا.
     تنبيه: متصفحات الجوال لا تمنع لقطة نظام التشغيل فعليًا؛ هذه روادع فقط. */
  useEffect(() => {
    if (adminExempt) { document.body.classList.remove("no-save"); setCovered(false); return; }
    document.body.classList.add("no-save");
    let lastNotice = 0;
    const notice = () => {
      const now = Date.now();
      if (now - lastNotice < 6000) return;
      lastNotice = now;
      notify("صور المحل للعرض داخل الموقع — راسلنا واتساب وسنرسل لك أي صورة تريدها");
    };
    const inField = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    const onContext = (e: MouseEvent) => { if (!inField(e.target)) { e.preventDefault(); notice(); } };
    const onDrag = (e: DragEvent) => {
      if (e.target instanceof HTMLImageElement) { e.preventDefault(); notice(); }
    };
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key === "PrintScreen" || ((e.ctrlKey || e.metaKey) && (k === "s" || k === "p"))) {
        e.preventDefault(); notice();
      }
    };
    const onVis = () => {
      if (document.hidden) setCovered(true);
      else window.setTimeout(() => setCovered(false), 500);
    };
    /* فقدان تركيز النافذة (تبديل تطبيق/نافذة لقطة) يخفي المحتوى أيضًا،
       ويعود عند رجوع التركيز */
    const onBlur = () => setCovered(true);
    const onFocus = () => { if (!document.hidden) window.setTimeout(() => setCovered(false), 350); };
    document.addEventListener("contextmenu", onContext);
    document.addEventListener("dragstart", onDrag);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      document.body.classList.remove("no-save");
      document.removeEventListener("contextmenu", onContext);
      document.removeEventListener("dragstart", onDrag);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminExempt]);

  useEffect(() => {
    if (!token || !storeQ.isError) return;
    const msg = storeQ.error instanceof Error ? storeQ.error.message : "";
    if (msg.includes("تسجيل الدخول") || msg.includes("حظر")) {
      try { localStorage.removeItem("alarabi_token"); } catch { /* ignore */ }
      setToken(null);
      notify(msg);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, storeQ.isError, storeQ.error]);

  function onAuthed(newToken: string) {
    try { localStorage.setItem("alarabi_token", newToken); } catch { /* ignore */ }
    setToken(newToken);
  }
  async function logout() {
    if (token) { try { await api.logout({ token }); } catch { /* ignore */ } }
    try { localStorage.removeItem("alarabi_token"); } catch { /* ignore */ }
    setToken(null);
    /* خروج: سجل جديد من الرئيسية حتى لا يرجع لصفحات الحساب */
    const home = snapshot({
      view: { kind: "home" }, scrollY: 0, photo: null, reels: null,
      photoSheet: false, reelsSheet: false, authOpen: false, menuOpen: false, adminTab: "overview",
    });
    navStack.current = [home];
    navIndex.current = 0;
    try { window.history.replaceState({ alarabiNav: 0 }, "", entryUrl(home)); } catch { /* ignore */ }
    applyEntry(home);
    notify("تم تسجيل الخروج، نراك قريبًا");
  }

  function toggleFav(productId: number) {
    if (!token) return;
    const wasFav = store?.favoriteIds.includes(productId) ?? false;
    patchStore(queryClient, (old) => ({
      ...old,
      favoriteIds: wasFav ? old.favoriteIds.filter((id) => id !== productId) : [...old.favoriteIds, productId],
    }));
    void api.toggleFavorite({ token, productId }).catch((e) => {
      patchStore(queryClient, (old) => ({
        ...old,
        favoriteIds: wasFav ? [...old.favoriteIds, productId] : old.favoriteIds.filter((id) => id !== productId),
      }));
      notify(e instanceof Error ? e.message : "تعذر تحديث المفضلة");
    });
  }

  if (!token) {
    if (entryQ.isPending) {
      return (
        <div className="pattern-bg flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#2A190E] px-6 text-center">
          <Logo size={128} />
          <p className="font-display text-2xl font-bold text-[#FAF3E7]">العربي للمفروشات</p>
          <p className="text-sm text-[#CBB59A]">جارٍ تجهيز المحل…</p>
        </div>
      );
    }
    const entry = entryQ.data ?? { storeName: "العربي للمفروشات", slogan: "فخامة وجودة بأسعار جملة الجملة", hasAdmin: true };
    return (
      <>
        <AuthModal hasAdmin={entry.hasAdmin} onClose={() => {}} onAuthed={onAuthed} notify={notify}
          entry={{ storeName: entry.storeName, slogan: entry.slogan }} />
        {toast ? (
          <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[70] flex justify-center px-4 pb-safe" role="status">
            <p className="pointer-events-auto max-w-md rounded-2xl border border-[#B98A3E]/60 bg-[var(--walnut)] px-5 py-3 text-center font-semibold leading-relaxed text-[#FAF3E7] shadow-2xl">{toast}</p>
          </div>
        ) : null}
      </>
    );
  }
  if (storeQ.isPending) {
    return (
      <div className="pattern-bg flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <Logo size={128} />
        <p className="font-display text-2xl font-bold">العربي للمفروشات</p>
        <p className="text-sm text-[var(--dim)]">جارٍ تجهيز المحل…</p>
      </div>
    );
  }
  if (storeQ.isError || !store) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="font-display text-2xl font-bold">تعذر تحميل المتجر</p>
        <p className="text-sm text-[var(--dim)]">تحقق من اتصالك وحاول مرة أخرى</p>
        <button type="button" className={goldBtn} onClick={() => void storeQ.refetch()}>إعادة المحاولة</button>
      </div>
    );
  }

  const s = store.settings;
  const storeName = s.storeName ?? "العربي للمفروشات";
  const whatsapp = s.whatsapp ?? "967778090949";
  const catName = (id: number | null) => store.categories.find((c) => c.id === id)?.name;
  const shared = { store, whatsapp, catName, toggleFav, notify, go: navigate, back: goBack };
  const socialProps: SocialProps = {
    social: socialQ.data, me, token, notify, openAuth,
    categories: store.categories,
  };

  type NavItem = { key: string; label: string; icon: string; active: boolean; action: () => void; badge?: number };
  const mainLinks: NavItem[] = [
    { key: "home", label: "الرئيسية", icon: "home", active: view.kind === "home", badge: store.unseenCount, action: () => navigate({ kind: "home" }) },
    { key: "catalog", label: "المنتجات", icon: "grid", active: view.kind === "catalog" || view.kind === "product", action: () => navigate({ kind: "catalog", categoryId: null }) },
    { key: "feed", label: "المنشورات", icon: "newspaper", active: view.kind === "feed", action: () => navigate({ kind: "feed" }) },
    { key: "offers", label: "العروض", icon: "percent", active: view.kind === "offers", action: () => navigate({ kind: "offers" }) },
  ];
  const moreLinks: NavItem[] = [
    { key: "about", label: "من نحن", icon: "store", active: view.kind === "about", action: () => navigate({ kind: "about" }) },
    { key: "gallery", label: "جولة المحل", icon: "gallery", active: view.kind === "gallery", action: () => navigate({ kind: "gallery" }) },
    { key: "booking", label: "حجز زيارة", icon: "calendar", active: view.kind === "booking", action: () => navigate({ kind: "booking" }) },
    { key: "curtains", label: "حاسبة الستائر", icon: "ruler", active: view.kind === "curtains", action: () => navigate({ kind: "curtains" }) },
    { key: "faq", label: "الأسئلة الشائعة", icon: "help", active: view.kind === "faq", action: () => navigate({ kind: "faq" }) },
    { key: "contact", label: "تواصل معنا والخريطة", icon: "pin", active: view.kind === "contact", action: () => navigate({ kind: "contact" }) },
  ];
  const bottomNav: NavItem[] = [
    mainLinks[0]!, mainLinks[1]!, mainLinks[2]!,
    { key: "favorites", label: "المفضلة", icon: "heart", active: view.kind === "favorites", badge: store.favoriteIds.length, action: () => navigate({ kind: "favorites" }) },
    { key: "account", label: "حسابي", icon: "user", active: view.kind === "account", action: () => navigate({ kind: "account" }) },
  ];
  const moreActive = moreLinks.some((l) => l.active);

  /* تجهيز مسبق عند لمس زر التنقل: البيانات من الذاكرة أصلًا، ونحدّثها
     في الخلفية إن قدمت، ونحمّل الخريطة قبل فتح صفحة التواصل */
  function prefetchFor(key: string) {
    if (!token) return;
    void queryClient.prefetchQuery({ queryKey: ["social", token], queryFn: () => api.getSocial({ token }) });
    void queryClient.prefetchQuery({ queryKey: ["storefront", token], queryFn: () => api.getStorefront({ token }) });
    if (key === "admin" && isAdmin) {
      void queryClient.prefetchQuery({ queryKey: ["admin", token], queryFn: () => api.adminOverview({ token }) });
    }
    if (key === "contact") void loadLeaflet();
  }

  return (
    <PhotoCtx.Provider value={openPhoto}>
    <ReelsCtx.Provider value={openReels}>
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      {/* header — شريط واحد أنيق: روابط رئيسية + «المزيد» */}
      <header className="sticky top-0 z-40 border-b border-[#B98A3E]/35 bg-[#2A190E]/92 pt-safe shadow-[0_10px_35px_-15px_rgba(0,0,0,.8)] backdrop-blur-xl">
        <div className="relative mx-auto flex max-w-6xl items-center gap-1.5 px-2.5 py-1.5 sm:gap-3 sm:px-4 sm:py-2">
          <button type="button" onClick={() => navigate({ kind: "home" })} aria-label="العودة للرئيسية"
            className="flex min-h-9 shrink-0 items-center gap-2 text-start sm:min-h-11 sm:gap-2.5 transition active:scale-95">
<span className="-m-[5px] block scale-[.8] sm:m-0 sm:scale-100"><Logo size={46} /></span>
            <span className="leading-tight">
              <span className="block font-display text-[15px] font-bold leading-tight text-[#FAF3E7] sm:text-xl">{storeName}</span>
              <span className="hidden text-[11px] font-semibold text-[#CBB59A] sm:block">{s.slogan}</span>
            </span>
          </button>

          <nav className="mx-auto hidden items-center gap-1 lg:flex" aria-label="التنقل الرئيسي">
            {mainLinks.map((item) => (
              <button key={item.key} type="button" onClick={item.action} onPointerDown={() => prefetchFor(item.key)} onMouseEnter={() => prefetchFor(item.key)} aria-current={item.active ? "page" : undefined}
                aria-label={item.badge ? `${item.label} — ${item.badge} جديد لم تفتحه بعد` : item.label}
                className={`relative min-h-11 rounded-xl px-3.5 py-2 font-bold transition ${item.active
                  ? "bg-gradient-to-b from-[#D9B36A] to-[#B98A3E] text-[#3B2416] shadow-md"
                  : "text-[#F0E2C8] hover:bg-white/[.07] hover:text-white"}`}>
                {item.label}
                {item.badge ? (
                  <span className="absolute -top-1.5 -end-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--danger)] px-1 text-[11px] font-bold text-white ring-2 ring-[#2A190E]">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            ))}
            <button type="button" onClick={toggleMenu} aria-expanded={menuOpen} aria-haspopup="true"
              className={`relative inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 py-2 font-bold transition ${moreActive || menuOpen
                ? "bg-gradient-to-b from-[#D9B36A] to-[#B98A3E] text-[#3B2416] shadow-md"
                : "text-[#F0E2C8] hover:bg-white/[.07] hover:text-white"}`}>
              المزيد
              <span className={`inline-block transition-transform ${menuOpen ? "rotate-90" : "-rotate-90"}`}>
                <Icon name="back" size={15} />
              </span>
            </button>
          </nav>

          <div className="ms-auto flex shrink-0 items-center gap-1 sm:gap-1.5 lg:ms-0">
            <button type="button" aria-label="المفضلة"
              onClick={() => (me ? navigate({ kind: "favorites" }) : openAuth())}
              className={`icon-btn hidden sm:inline-flex ${view.kind === "favorites" ? "is-active" : ""} ${store.favoriteIds.length ? "!text-[#ff3355]" : ""}`}>
              <Icon name="heart" size={19} filled={store.favoriteIds.length > 0} />
              {store.favoriteIds.length ? (
                <span className="absolute -top-1 -end-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--danger)] px-1 text-[11px] font-bold text-white">{store.favoriteIds.length}</span>
              ) : null}
            </button>
            {me ? (
              <button type="button" onClick={() => navigate({ kind: "notifications" })} aria-label="الإشعارات"
                className={`icon-btn ${view.kind === "notifications" ? "is-active" : ""}`}>
                <Icon name="inbox" size={19} />
                {(socialQ.data?.unread ?? 0) > 0 ? (
                  <span className="absolute -top-1 -end-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--danger)] px-1 text-[11px] font-bold text-white">
                    {socialQ.data?.unread}
                  </span>
                ) : null}
              </button>
            ) : null}
            {isAdmin ? (
              <button type="button" onClick={() => navigate({ kind: "admin" })} aria-label="الإدارة"
                className={`inline-flex h-9 min-h-9 items-center gap-1.5 rounded-xl px-2.5 font-bold ring-1 sm:h-11 sm:min-h-11 sm:px-3 ring-[#B98A3E]/70 transition active:scale-95 ${view.kind === "admin"
                  ? "bg-gradient-to-b from-[#D9B36A] to-[#B98A3E] text-[#3B2416]"
                  : "bg-[#B98A3E]/15 text-[#D9B36A] hover:bg-[#B98A3E]/30"}`}>
                <Icon name="shield" size={18} />
                <span className="hidden md:inline">الإدارة</span>
              </button>
            ) : null}
            <button type="button" aria-label={me ? "حسابي" : "تسجيل الدخول"}
              onClick={() => (me ? navigate({ kind: "account" }) : openAuth())}
              className={`icon-btn hidden sm:inline-flex ${view.kind === "account" ? "is-active" : ""}`}>
              <Icon name="user" size={19} />
            </button>
            <a href={waLink(whatsapp, waGeneral("أريد الاستفسار عن منتجاتكم وأسعارها.", { storeName, address: s.address }))}
              target="_blank" rel="noreferrer" aria-label="راسلنا واتساب"
              className="icon-btn !w-auto gap-1.5 px-3 font-bold text-[#FAF3E7] [&>svg]:text-[#8fe3b0]">
              <Icon name="whats" size={18} />
              <span className="hidden xl:inline">واتساب</span>
            </a>
            <button type="button" onClick={toggleMenu} aria-expanded={menuOpen} aria-haspopup="true"
              aria-label="قائمة المزيد من الصفحات"
              className={`icon-btn lg:hidden ${menuOpen || moreActive ? "is-active" : ""}`}>
              <Icon name={menuOpen ? "x" : "menu"} size={20} />
            </button>
          </div>

          {menuOpen ? (
            <>
              <button type="button" aria-label="إغلاق القائمة" onClick={closeMenu}
                className="fixed inset-0 z-40 cursor-default bg-black/45 backdrop-blur-[2px]" />
              <div className="floatup absolute inset-x-3 top-[calc(100%+10px)] z-50 overflow-hidden rounded-3xl bg-[#3B2416] p-2.5 shadow-2xl ring-1 ring-[#B98A3E]/60 sm:inset-x-auto sm:end-4 sm:w-80"
                role="menu" aria-label="المزيد من الصفحات">
                <p className="px-3 pb-1.5 pt-2 font-display text-base font-bold text-[#D9B36A]">✦ المزيد من صفحات المحل</p>
                <div className="grid grid-cols-2 gap-1 sm:grid-cols-1">
                  {moreLinks.map((item) => (
                    <button key={item.key} type="button" role="menuitem" onClick={item.action}
                      aria-current={item.active ? "page" : undefined}
                      className={`flex min-h-[50px] items-center gap-2.5 rounded-xl border px-2.5 py-2 text-start text-[15px] font-bold transition active:scale-[.98] ${item.active
                        ? "border-[#B98A3E]/70 bg-[#B98A3E]/15 text-[#D9B36A]"
                        : "border-transparent text-[#FAF3E7] hover:border-[#B98A3E]/35 hover:bg-white/[.06]"}`}>
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border ${item.active ? "border-[#B98A3E]/60 bg-[#B98A3E]/20 text-[#D9B36A]" : "border-[#B98A3E]/30 bg-[#B98A3E]/10 text-[#D9B36A]"}`}>
                        <Icon name={item.icon} size={18} />
                      </span>
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1 border-t border-[#B98A3E]/25 pt-2 lg:hidden">
                  {mainLinks.map((item) => (
                    <button key={item.key} type="button" role="menuitem" onClick={item.action}
                      className={`flex min-h-11 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-start text-[15px] font-bold transition active:scale-[.98] ${item.active ? "border-[#B98A3E]/60 bg-[#B98A3E]/15 text-[#D9B36A]" : "border-transparent text-[#F0E2C8] hover:border-[#B98A3E]/35 hover:bg-white/[.06]"}`}>
                      <Icon name={item.icon} size={17} /> {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </div>
      </header>

      <main className="pb-10 md:pb-12 scroll-mt-24">
        {view.kind === "home" ? <HomeView {...shared} {...socialProps} /> : null}
        {view.kind === "catalog" ? <CatalogView {...shared} {...socialProps} initialCategory={view.categoryId}
            onCategoryChange={navigateCatalogCategory} /> : null}
        {view.kind === "product" ? (
          <ProductView {...shared} {...socialProps} productId={view.id} />
        ) : null}
        {view.kind === "favorites" ? <FavoritesView {...shared} /> : null}
        {view.kind === "feed" ? <FeedView {...shared} {...socialProps} /> : null}
        {view.kind === "notifications" && me ? <NotificationsView {...socialProps} go={navigate} /> : null}
        {view.kind === "account" && me ? (
          <AccountView store={store} token={token ?? ""} notify={notify} logout={logout} go={navigate} social={socialQ.data} whatsapp={whatsapp} />
        ) : null}
        {view.kind === "about" ? <AboutView {...shared} /> : null}
        {view.kind === "contact" ? <ContactView {...shared} /> : null}
        {view.kind === "offers" ? <OffersView {...shared} {...socialProps} /> : null}
        {view.kind === "faq" ? <FaqView {...shared} /> : null}
        {view.kind === "booking" ? <BookingView {...shared} me={me} token={token} openAuth={openAuth} /> : null}
        {view.kind === "gallery" ? <GalleryView {...shared} me={me} token={token} openAuth={openAuth} /> : null}
        {view.kind === "curtains" ? <CurtainCalcView {...shared} me={me} token={token} openAuth={openAuth} /> : null}
        {view.kind === "admin" && isAdmin ? (
          <AdminView store={store} token={token ?? ""} notify={notify} go={navigate} social={socialQ.data} me={me} openAuth={openAuth}
            tab={adminTab} onTabChange={navigateAdminTab} />
        ) : null}
      </main>

      <footer className="border-t border-[#B98A3E]/40 bg-[var(--walnut)] text-[#FAF3E7]">
        <div className="mx-auto w-full max-w-3xl px-4 pb-20 pt-3 sm:px-6 md:pb-4">
          {/* صف مدمج واحد: شعار صغير + الاسم والشعار + أزرار تواصل صغيرة */}
          <div className="flex items-center gap-2.5">
            <Logo size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-[17px] font-bold leading-tight text-[#D9B36A]">{storeName}</p>
              <p className="truncate text-[11px] leading-tight text-[#CBB59A]">{s.slogan}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <a href={`tel:+967${(s.phone ?? "").replace(/\D/g, "")}`} aria-label={`اتصال ${s.phone ?? ""}`} title={s.phone}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#B98A3E]/40 bg-white/5 transition hover:bg-white/10 active:scale-95">
                <Icon name="phone" size={17} />
              </a>
              <a href={waLink(whatsapp, waGeneral("أريد الاستفسار عن منتجاتكم وأسعارها.", { storeName, address: s.address }))} target="_blank" rel="noreferrer" aria-label="واتساب المحل" title={`+${whatsapp.replace(/\D/g, "")}`}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#B98A3E]/45 bg-gradient-to-b from-[#176c46] to-[#0e4d30] text-[#8fe3b0] transition hover:brightness-110 active:scale-95">
                <Icon name="whats" size={18} />
              </a>
              {s.facebook ? (
                <a href={s.facebook} target="_blank" rel="noreferrer" aria-label="فيسبوك — صفحتنا الرسمية" title="صفحتنا الرسمية"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#B98A3E]/40 bg-white/5 transition hover:bg-white/10 active:scale-95">
                  <Icon name="fb" size={17} />
                </a>
              ) : null}
            </div>
          </div>

          {/* العنوان وحالة العمل في سطر مدمج واحد يلتف عند الضيق */}
          {(() => { const st = openNowStatus(); return (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <p className="flex min-w-0 items-center gap-1 text-[13px] leading-snug text-[#F0E2C8]">
                <span className="shrink-0 text-[#D9B36A]"><Icon name="pin" size={13} /></span>
                <span>{s.address}</span>
              </p>
              <button type="button" onClick={() => setFooterHoursOpen((v) => !v)} aria-expanded={footerHoursOpen}
                className="flex min-h-7 items-center gap-1.5 text-[13px] font-bold text-[#F0E2C8] transition hover:text-[#D9B36A] active:scale-[.98]">
                <span className="text-[#D9B36A]"><Icon name="clock" size={14} /></span>
                <span className={`h-1.5 w-1.5 rounded-full ${st.open ? "bg-[#2ea36f]" : "bg-[#e06a5a]"}`} />
                <span className={st.open ? "text-[#7fe0b2]" : "text-[#ffab9e]"}>{st.label}</span>
                <span className="font-semibold text-[#CBB59A]">· ساعات العمل</span>
                <span className={`inline-flex text-[#CBB59A] transition-transform ${footerHoursOpen ? "rotate-180" : ""}`} aria-hidden="true"><Icon name="down" size={14} /></span>
              </button>
              {footerHoursOpen ? (
                <div className="fadein w-full space-y-0.5 pb-0.5 ps-5 text-[13px] text-[#F0E2C8]">
                  {(s.hours ?? "").split("\n").filter(Boolean).map((line) => <p key={line}>{line}</p>)}
                </div>
              ) : null}
            </div>
          ); })()}

          {/* روابط سريعة: سطر نصي واحد يلتف، بلا أزرار كبيرة */}
          <nav className="mt-0.5 flex flex-wrap items-center gap-x-0.5 gap-y-0 text-[13px] font-semibold text-[#CBB59A]" aria-label="روابط سريعة">
            {([
              ["من نحن", () => navigate({ kind: "about" })],
              ["العروض", () => navigate({ kind: "offers" })],
              ["الأسئلة الشائعة", () => navigate({ kind: "faq" })],
              ["تواصل معنا والخريطة", () => navigate({ kind: "contact" })],
              ["حاسبة الستائر", () => navigate({ kind: "curtains" })],
              ["حجز زيارة", () => navigate({ kind: "booking" })],
            ] as [string, () => void][]).map(([label, action], i) => (
              <span key={label} className="flex items-center">
                {i > 0 ? <span className="text-[#B98A3E]/60" aria-hidden="true">·</span> : null}
                <button type="button" onClick={action}
                  className="min-h-7 px-1.5 py-0.5 transition hover:text-[#D9B36A] active:scale-95">
                  {label}
                </button>
              </span>
            ))}
          </nav>

          <div className="mt-1.5 border-t border-[#B98A3E]/20 pt-2 text-center">
            <p className="text-[11px] font-semibold text-[#CBB59A]">© {storeName} — صنعاء · {s.slogan}</p>
          </div>
        </div>
      </footer>

      {/* mobile bottom nav — شريط تطبيق سفلي */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[#B98A3E]/35 bg-[#2A190E]/95 pb-safe shadow-[0_-10px_35px_-15px_rgba(0,0,0,.8)] backdrop-blur-xl md:hidden" aria-label="التنقل">
        <div className="grid grid-cols-5 px-1 pb-0.5 pt-0.5">
          {bottomNav.map((item) => (
            <button key={item.key} type="button" onClick={item.action} onPointerDown={() => prefetchFor(item.key)}
              aria-label={item.key === "home" && item.badge ? `${item.label} — ${item.badge} جديد لم تفتحه بعد` : item.label}
              aria-current={item.active ? "page" : undefined}
              className="relative flex min-h-[46px] flex-col items-center justify-center gap-0.5 py-0.5 transition active:scale-95">
              <span className={`relative flex h-5 w-10 items-center justify-center rounded-full sm:h-6 sm:w-11 transition ${item.active
                ? "bg-gradient-to-b from-[#D9B36A] to-[#B98A3E] text-[#3B2416] shadow-md ring-1 ring-[#F5E7C8]/50"
                : "text-[#CBB59A]"}`}>
                {item.key === "favorites" && (item.active || item.badge) ? (
                  <span className="text-[#e11d48]"><Icon name="heart" size={19} filled /></span>
                ) : (
                  <Icon name={item.icon} size={19} />
                )}
                {item.badge ? <span className="absolute -top-1.5 end-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--danger)] px-0.5 text-[10px] font-bold leading-none text-white ring-2 ring-[#2A190E]">{item.badge}</span> : null}
              </span>
              <span className={`text-[10.5px] font-bold leading-tight ${item.active ? "text-[#D9B36A]" : "text-[#CBB59A]"}`}>{item.label}</span>
            </button>
          ))}
        </div>
      </nav>

      <VideoAdOverlay store={store} />
      {authOpen ? (
        <AuthModal hasAdmin={store.hasAdmin} onClose={closeAuth} onAuthed={onAuthed} notify={notify} />
      ) : null}
      {toast ? (
        /* تنبيه عائم داخل الشاشة دائمًا: ممتد بعرض الشاشة وموسّط بالفليكس
           (التوسيط بـ start-1/2 + translate كان يدفعه خارج الشاشة في RTL)،
           وفوق الشريط السفلي للجوال بمسافة آمنة */
        <div className="pointer-events-none fixed inset-x-0 bottom-28 z-[60] flex justify-center px-4 md:bottom-8">
          <div role="status" aria-live="polite"
            className="fadein pointer-events-auto flex max-h-[40dvh] w-full max-w-md items-center gap-1.5 overflow-y-auto rounded-2xl border border-[#B98A3E]/60 bg-[var(--walnut)] py-2 pe-2 ps-5 shadow-2xl">
            <p className="min-w-0 flex-1 break-words text-center font-semibold leading-relaxed text-[#FAF3E7]">{toast}</p>
            <button type="button" aria-label="إغلاق الرسالة" onClick={dismissToast}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#FAF3E7] transition hover:bg-white/20 active:scale-90">
              <Icon name="x" size={16} />
            </button>
          </div>
        </div>
      ) : null}
      {photo ? (
        <PhotoViewer state={photo} onClose={closeOverlay}
          sheetOpen={photoSheet} onSheetChange={(open, replace) => changeSheet("photo", open, replace)}
          onIndexChange={(i) => noteViewerIndex("photo", i)}
          socialProps={socialProps} favoriteIds={store.favoriteIds} toggleFav={toggleFav}
          storeName={storeName} whatsapp={whatsapp} />
      ) : null}
      {reels ? (
        <ReelsPlayer state={reels} onClose={closeOverlay}
          sheetOpen={reelsSheet} onSheetChange={(open, replace) => changeSheet("reels", open, replace)}
          onIndexChange={(i) => noteViewerIndex("reels", i)}
          socialProps={socialProps} favoriteIds={store.favoriteIds} toggleFav={toggleFav} />
      ) : null}
      {covered && !adminExempt ? (
        <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-3 bg-[#2A190E] text-center" aria-hidden="true">
          <Logo size={92} />
          <p className="font-display text-2xl font-bold text-[#FAF3E7]">{storeName}</p>
          <p className="text-sm font-semibold text-[#CBB59A]">{s.slogan}</p>
        </div>
      ) : null}
    </div>
    </ReelsCtx.Provider>
    </PhotoCtx.Provider>
  );
}

type Shared = {
  store: Store; whatsapp: string;
  catName: (id: number | null) => string | undefined;
  toggleFav: (id: number) => void;
  notify: (msg: string) => void;
  go: (v: View) => void;
  /* رجوع بالسجل: الصفحة السابقة نفسها بموضع تمريرها */
  back: () => void;
};

function HomeView({ store, whatsapp, catName, toggleFav, go, ...socialProps }: Shared & SocialProps) {
  const s = store.settings;
  return (
    <div>
      {/* hero */}
      <section className="relative overflow-hidden">
        <img src={majlis1} alt="مجلس عربي فاخر بإطار ذهبي وستائر أنيقة" className="h-[60dvh] max-h-[540px] min-h-[420px] w-full object-cover object-center sm:h-[78dvh] sm:max-h-[780px] sm:min-h-[560px]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1D1007] via-[#1D1007]/45 to-[#1D1007]/20" />
        <div className="absolute inset-0 flex flex-col items-center justify-end px-3 pb-3.5 pt-4 sm:px-5 sm:pb-10 sm:pt-6 text-center text-[#FAF3E7] sm:px-5 sm:pb-10">
          <div className="rise -my-2.5 mb-0 scale-[.78] sm:my-0 sm:mb-2 sm:scale-100"><Logo size={92} /></div>
          <p className="rise mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-[#B98A3E]/60 bg-black/35 px-3 py-1 text-[12px] sm:mb-2 sm:gap-2 sm:px-4 sm:py-1.5 sm:text-sm font-semibold text-[#D9B36A]">
            <Icon name="pin" size={15} /> صنعاء — شارع 16، القبة الخضراء
          </p>
          <h1 className="rise font-display text-[30px] font-bold leading-[1.2] drop-shadow-lg min-[400px]:text-[33px] sm:text-6xl sm:leading-tight" style={{ animationDelay: ".08s" }}>
            {s.storeName}
          </h1>
          <p className="rise mt-1 font-display text-[17px] leading-snug text-[#D9B36A] sm:mt-1.5 sm:text-[21px] sm:mt-2 sm:text-2xl" style={{ animationDelay: ".16s" }}>{s.slogan}</p>
          <p className="rise mt-1.5 max-w-xl text-[13px] leading-relaxed text-[#F3E7D3] sm:mt-2.5 sm:text-[15px] sm:mt-3" style={{ animationDelay: ".24s" }}>
            مجالس عربية وقطنية ومغربية ومجالس وجهين، كنب وانتريهات وستائر — تفصيل حسب طلبك ومعاينة في المحل.
          </p>
          <div className="rise mt-3 grid w-full max-w-md grid-cols-3 gap-1.5 sm:mt-5 sm:gap-2.5 sm:mt-6 sm:max-w-none sm:flex sm:flex-wrap sm:items-center sm:justify-center sm:gap-3" style={{ animationDelay: ".32s" }}>
            <button type="button" onClick={() => go({ kind: "catalog", categoryId: null })} className={`${goldBtn} whitespace-nowrap px-1 py-2 text-[12px] sm:px-6 sm:py-2.5 sm:text-base`}>
              <Icon name="grid" size={18} /> تصفح المنتجات
            </button>
            <a href={waLink(whatsapp, waGeneral("أريد الاستفسار عن منتجاتكم وأسعارها.", waStoreOpts(store)))} target="_blank" rel="noreferrer"
              className={`${greenBtn} whitespace-nowrap px-1 py-2 text-[12px] sm:px-6 sm:py-2.5 sm:text-base`}>
              <Icon name="whats" size={18} /> اطلب واتساب
            </a>
            {/* صاحب الحساب متابع دائمًا — شارة حالة فقط، بلا إلغاء متابعة */}
            <span role="status" className="inline-flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-[12px] border border-[#B98A3E]/55 bg-black/40 px-1.5 py-2 text-[12.5px] sm:min-h-11 sm:gap-2 sm:rounded-[14px] sm:px-6 sm:py-2.5 sm:text-base font-semibold text-[#FAF3E7] backdrop-blur-sm">
              <span className="text-[#e11d48]"><Icon name="heart" size={18} filled /></span> تتابع المحل ✓
            </span>
          </div>
          <div className="rise mt-2.5 grid w-full max-w-md grid-cols-4 gap-1 whitespace-nowrap text-[9.5px] sm:gap-1.5 sm:mt-4 sm:text-[12.5px] font-bold leading-tight sm:mt-7 sm:flex sm:max-w-none sm:flex-wrap sm:justify-center sm:gap-2 sm:text-sm" style={{ animationDelay: ".4s" }}>
            <span className="flex items-center justify-center rounded-full bg-white/12 px-1 py-1.5 text-center backdrop-blur sm:px-1.5 sm:py-2 sm:rounded-full sm:px-4 sm:py-1.5">{store.categories.length} أقسام</span>
            <span className="flex items-center justify-center rounded-full bg-white/12 px-1 py-1.5 text-center backdrop-blur sm:px-1.5 sm:py-2 sm:rounded-full sm:px-4 sm:py-1.5">{store.products.length} منتج</span>
            <span className="flex items-center justify-center rounded-full bg-white/12 px-1 py-1.5 text-center backdrop-blur sm:px-1.5 sm:py-2 sm:rounded-full sm:px-4 sm:py-1.5">تفصيل حسب الطلب</span>
            <span className="flex items-center justify-center rounded-full bg-white/12 px-1 py-1.5 text-center backdrop-blur sm:px-1.5 sm:py-2 sm:rounded-full sm:px-4 sm:py-1.5">أسعار جملة الجملة</span>
          </div>
        </div>
      </section>

      {/* الجديد وصل */}
      {(() => {
        const posts = socialProps.social?.posts ?? [];
        /* «الجديد وصل» للمنشورات فقط — كل منشورات المحل (صورة وفيديو)،
           لا منتجات الأقسام؛ المنتجات في قسمي الأقسام والمنتجات.
           ما لم يفتحه المستخدم بعد يظهر أولًا بعلامة «جديد»،
           فإذا فتحه اختفت العلامة عنده وحده وبقيت عند غيره */
        const sortedPosts = [...posts]
          .sort((a, b) => Number(b.isNewForMe) - Number(a.isNewForMe)
            || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        const latestPost = sortedPosts[0];
        const latestProduct = [...store.products].sort((a, b) => b.id - a.id)[0];
        const latestOffer = store.offers[0];
        const ticker: { icon: string; label: string; action: () => void }[] = [
          ...(latestPost ? [{ icon: "chat", label: `${latestPost.text.slice(0, 60) || "منشور جديد من المحل"} · ${timeAgo(latestPost.createdAt)}`, action: () => go({ kind: "feed" }) }] : []),
          ...(latestProduct ? [{ icon: "sparkle", label: `أحدث منتج: ${latestProduct.name}`, action: () => go({ kind: "product", id: latestProduct.id }) }] : []),
          ...(latestOffer ? [{ icon: "tag", label: `عرض: ${latestOffer.title}`, action: () => go({ kind: "offers" }) }] : []),
          { icon: "pin", label: `${s.address}`, action: () => go({ kind: "contact" }) },
        ];
        return (
          <section className="mx-auto w-full max-w-6xl px-3 pt-4 sm:px-6 sm:pt-10">
            <div className="no-scrollbar -mx-3 mb-3 flex gap-1.5 overflow-x-auto px-3 sm:-mx-4 sm:mb-5 sm:gap-2 sm:px-4" aria-label="آخر نشاط المحل">
              {ticker.map((t) => (
                <button key={t.label} type="button" onClick={t.action}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--gold)]/60 bg-[var(--walnut)] px-3 py-1.5 text-[12.5px] sm:min-h-11 sm:gap-2 sm:px-4 sm:py-2 sm:text-sm font-bold text-[#FAF3E7] transition active:scale-95">
                  <span className="text-[#D9B36A]"><Icon name={t.icon} size={15} /></span> {t.label}
                </button>
              ))}
            </div>
            <div className="mb-3 flex items-end justify-between gap-2 sm:mb-5 sm:gap-3">
              <div className="min-w-0">
                <h2 className="flex items-center gap-1.5 font-display text-[21px] font-bold leading-tight sm:gap-2 sm:text-4xl">
                  <span className="text-[#c0392b]"><Icon name="sparkle" size={24} /></span> الجديد وصل
                </h2>
                <p className="mt-0.5 text-[12px] text-[var(--dim)] sm:mt-1 sm:text-sm">
                  {store.unseenCount > 0
                    ? `عندك ${store.unseenCount} جديد لم تفتحه بعد — تبقى علامة «جديد» على العنصر حتى تفتحه`
                    : "كل منشورات المحل — تتحدث فور نشرها"}
                </p>
              </div>
              <button type="button" onClick={() => go({ kind: "feed" })} className={`${ghostBtn} shrink-0 px-3 text-sm sm:px-6 sm:text-base`}>
                كل المنشورات <Icon name="back" size={15} />
              </button>
            </div>
            {sortedPosts.length ? (
              <div className="grid grid-cols-3 items-stretch gap-2 sm:gap-4 lg:grid-cols-4">
                {sortedPosts.map((post) => (
                  <PostCard key={post.id} post={post} storeName={s.storeName ?? "العربي للمفروشات"}
                    whatsapp={whatsapp} {...socialProps} />
                ))}
              </div>
            ) : (
              <EmptyState title="لا منشورات بعد" sub="ستظهر هنا كل منشورات المحل فور نشرها" />
            )}
          </section>
        );
      })()}

      {/* categories */}
      <section className="mx-auto w-full max-w-6xl px-3 pt-7 sm:px-6 sm:pt-12">
        <SectionTitle title="أقسام المحل" sub="اختر قسمًا لتصفح منتجاته" />
        {store.categories.length === 0 ? (
          <EmptyState title="لا توجد أقسام بعد" sub="سيضيف المدير الأقسام قريبًا" />
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:gap-4 lg:grid-cols-4">
            {store.categories.map((cat, i) => (
              <button key={cat.id} type="button" onClick={() => go({ kind: "catalog", categoryId: cat.id })}
                className="rise group text-center" style={{ animationDelay: `${i * 0.05}s` }}
                aria-label={`قسم ${cat.name}${cat.newCount > 0 ? ` — فيه ${cat.newCount} جديد لم تفتحه بعد` : ""}`}>
                <span className="arch gold-frame relative block overflow-hidden">
                  {/* الشارة وسط قمة القوس تمامًا حتى لا يقصّها انحناء القوس
                      عند الحافة — النص كاملًا داخل الصورة دائمًا */}
                  {cat.newCount > 0 ? (
                    <span className="pointer-events-none absolute inset-x-0 top-2 z-10 sm:top-4 flex justify-center">
                      <NewBadge count={cat.newCount} />
                    </span>
                  ) : null}
                  {categoryImage(cat) ? (
                    <img src={categoryImage(cat) ?? ""} alt={cat.name}
                      className="aspect-[3/4] w-full object-cover transition duration-500 group-hover:scale-108" loading="lazy" decoding="async" />
                  ) : (
                    <span className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 bg-[var(--surface2)] text-[var(--gold)]">
                      <Icon name="sofa" size={40} />
                      <span className="px-2 text-sm font-bold text-[var(--dim)]">{cat.name}</span>
                    </span>
                  )}
                </span>
                <span className="mt-1.5 block font-display text-[13.5px] font-bold leading-snug sm:mt-2.5 sm:text-xl">{cat.name}</span>
                <span className="block text-[11px] font-semibold text-[var(--dim)] sm:text-[13px]">{cat.productCount} منتج</span>
              </button>
            ))}
          </div>
        )}
        <div className="mt-4 text-center sm:mt-6">
          <button type="button" onClick={() => go({ kind: "catalog", categoryId: null })} className={ghostBtn}>
            عرض كل المنتجات <Icon name="back" size={17} />
          </button>
        </div>
      </section>

      {/* بطاقات دخول: كل قسم في صفحته الخاصة */}
      <section className="mx-auto w-full max-w-6xl px-3 pb-3 pt-7 sm:px-6 sm:pt-12">
        <SectionTitle title="تصفح المحل" sub="كل قسم في صفحته — اختر وجهتك" />
        <div className="grid grid-cols-3 gap-2 sm:gap-4 lg:grid-cols-3">
          {([
            ["grid", "المنتجات", `${store.products.length} منتج في ${store.categories.length} أقسام`, () => go({ kind: "catalog", categoryId: null })],
            ["chat", "المنشورات", "الجديد والعروض أولًا بأول", () => go({ kind: "feed" })],
            ["tag", "العروض", store.offers.length ? `${store.offers.length} عرض جارٍ الآن` : "عروض المحل الخاصة", () => go({ kind: "offers" })],
            ["gallery", "جولة المحل", "صور من داخل المحل وتشكيلاته", () => go({ kind: "gallery" })],
            ["ruler", "حاسبة الستائر", "احسب قماش ستائرك وقضيبها", () => go({ kind: "curtains" })],
            ["calendar", "حجز زيارة", "احجز موعد معاينة في المحل", () => go({ kind: "booking" })],
            ["info", "من نحن", "تعرف على المحل وتشكيلاته", () => go({ kind: "about" })],
            ["help", "الأسئلة الشائعة", "إجابات سريعة عن طلبك", () => go({ kind: "faq" })],
            ["pin", "تواصل معنا والخريطة", "العنوان والاتجاهات وساعات العمل", () => go({ kind: "contact" })],
          ] as [string, string, string, () => void][]).map(([icon, title, sub, action]) => (
            <button key={title} type="button" onClick={action} aria-label={`افتح صفحة ${title}`}
              className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-start shadow-sm transition hover:shadow-lg active:scale-[.98] sm:rounded-3xl sm:p-5">
              <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--walnut)] sm:mb-3 sm:h-12 sm:w-12 text-[#D9B36A]">
                <Icon name={icon} size={23} />
              </span>
              <span className="flex items-center justify-between gap-2">
                <span className="font-display text-[13.5px] font-bold leading-snug sm:text-lg">{title}</span>
                <span className="shrink-0 text-[var(--accent-strong)] transition group-hover:-translate-x-1"><Icon name="back" size={17} /></span>
              </span>
              <span className="mt-0.5 block text-[11px] leading-snug text-[var(--dim)] sm:mt-1 sm:text-[13.5px] sm:leading-relaxed">{sub}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function StoreMap({ store, whatsapp }: { store: Store; whatsapp: string }) {
  const s = store.settings;
  const query = storeDestination(s);
  const pinExact = s.mapPinExact === "1";
  const storeLat = Number(s.mapLat) || 15.347926;
  const storeLng = Number(s.mapLng) || 44.181286;
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<any>(null);
  const userMarkerRef = useRef<any>(null);
  const routeRef = useRef<any>(null);
  const watchRef = useRef<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState("");
  const [trip, setTrip] = useState<{ km: number; mins: number | null } | null>(null);
  const [userPos, setUserPos] = useState<[number, number] | null>(null);
  const status = openNowStatus();

  useEffect(() => {
    if (!mapRef.current || leafletRef.current) return;
    let cancelled = false;
    let map: any = null;
    void loadLeaflet().then(() => {
    if (cancelled || !mapRef.current || leafletRef.current) return;
    map = L.map(mapRef.current, { scrollWheelZoom: true, attributionControl: true });
    map.attributionControl.setPrefix(false);
    map.setView([storeLat, storeLng], pinExact ? 17 : 15);
    leafletRef.current = map;
    addStoreTiles(map);
    const pin = L.divIcon({
      className: "lux-pin",
      html: `<div style="display:flex;flex-direction:column;align-items:center">
        <div style="width:46px;height:46px;border-radius:999px 999px 999px 4px;transform:rotate(-45deg);background:#3B2416;border:2.5px solid #B98A3E;display:flex;align-items:center;justify-content:center;box-shadow:0 10px 24px rgba(0,0,0,.45)">
          <span style="transform:rotate(45deg);font-family:Amiri,serif;font-size:26px;font-weight:bold;color:#D9B36A;line-height:1">ع</span>
        </div></div>`,
      iconSize: [46, 52], iconAnchor: [23, 50], popupAnchor: [0, -48],
    });
    const hoursHtml = (s.hours ?? "").split("\n").map((l) => `<div>${l}</div>`).join("");
    L.marker([storeLat, storeLng], { icon: pin }).addTo(map)
      .bindPopup(`<div dir="rtl" style="font-family:'IBM Plex Sans Arabic',sans-serif;min-width:210px;text-align:right">
        <div style="font-family:Amiri,serif;font-size:20px;font-weight:bold;color:#3B2416">${s.storeName ?? "العربي للمفروشات"}</div>
        <div style="color:#8F6827;font-weight:bold;font-size:12px">${s.slogan ?? ""}</div>
        <div style="margin-top:6px;font-size:13px">${s.address ?? ""}</div>
        <div style="margin-top:4px;font-size:13px">اتصال: <span dir="ltr">${s.phone ?? ""}</span></div>
        <div style="margin-top:6px;font-size:12px;color:#555">${hoursHtml}</div>
        <div style="margin-top:6px;font-weight:bold;color:${status.open ? "#1f7a55" : "#b23a2e"}">${status.open ? "🟢" : "🔴"} ${status.label}</div>
        <a href="${waLink(whatsapp, waGeneral("أريد زيارة المحل والاستفسار عن موقعه وساعات العمل.", { ...waStoreOpts(store), emoji: "📍", title: "زيارة المحل" }))}" target="_blank" rel="noopener"
          style="display:inline-block;margin-top:8px;background:#1f7a55;color:#fff;font-weight:bold;padding:7px 16px;border-radius:999px;text-decoration:none;font-size:13px">راسلنا واتساب</a>
      </div>`)
      .openPopup();
    });
    return () => { cancelled = true; if (map) map.remove(); leafletRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function drawRoute(from: [number, number]) {
    const map = leafletRef.current;
    if (!map) return;
    let coords: [number, number][] = [from, [storeLat, storeLng]];
    let km: number | null = null;
    let mins: number | null = null;
    try {
      const res = await fetch(
        `https://router.project-osrm.org/route/v1/driving/${from[1]},${from[0]};${storeLng},${storeLat}?overview=full&geometries=geojson`);
      const data = await res.json() as { routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
      const route = data.routes?.[0];
      if (route) {
        coords = route.geometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
        km = route.distance / 1000;
        mins = Math.max(1, Math.round(route.duration / 60));
      }
    } catch { /* fallback below */ }
    if (km == null) {
      const R = 6371; const dLat = (storeLat - from[0]) * Math.PI / 180;
      const dLng = (storeLng - from[1]) * Math.PI / 180;
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(from[0] * Math.PI / 180) * Math.cos(storeLat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
      km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
    if (routeRef.current) routeRef.current.remove();
    routeRef.current = L.polyline(coords, { color: "#B98A3E", weight: 5, opacity: 0.95, dashArray: mins == null ? "8 8" : undefined }).addTo(map);
    map.fitBounds(routeRef.current.getBounds(), { padding: [40, 40] });
    setTrip({ km, mins });
  }

  function locate() {
    if (!("geolocation" in navigator)) {
      setNote("متصفحك لا يدعم تحديد الموقع — الخريطة تعرض موقع المحل، واضغط «ابدأ التنقل» للوصول إلينا.");
      return;
    }
    setLocating(true); setNote("");
    if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const here: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserPos(here); setLocating(false);
        const map = leafletRef.current;
        if (map) {
          if (userMarkerRef.current) userMarkerRef.current.setLatLng(here);
          else userMarkerRef.current = L.circleMarker(here, {
            radius: 10, color: "#fff", weight: 3, fillColor: "#1f7a55", fillOpacity: 1,
          }).addTo(map).bindPopup("موقعك الحالي");
        }
        void drawRoute(here);
      },
      () => {
        setLocating(false);
        setNote("لم نتمكن من تحديد موقعك (ربما رفضت الإذن) — لا بأس، الخريطة تعرض موقع المحل، واضغط «ابدأ التنقل» وسيرشدك تطبيق الخرائط من موقعك.");
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  useEffect(() => () => {
    if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
  }, []);

  const navHref = userPos
    ? `https://www.google.com/maps/dir/?api=1&origin=${userPos[0]},${userPos[1]}&destination=${encodeURIComponent(query)}`
    : directionsLink(query);

  return (
    <div className="overflow-hidden rounded-[2rem] border border-[var(--border)] bg-[var(--surface)] shadow-sm">
      <div ref={mapRef} role="application" aria-label={`خريطة حية لموقع ${s.storeName ?? "المحل"} — ${s.address ?? ""}`}
        className="lux-map z-0 h-[320px] w-full sm:h-[440px]" />
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="flex items-start gap-2 font-semibold">
            <span className="mt-0.5 text-[var(--accent-strong)]"><Icon name="pin" size={19} /></span>
            <span>{s.address}
              <span className={`mt-1 flex items-center gap-1.5 text-sm font-bold ${status.open ? "text-[#1F7A55]" : "text-[var(--danger)]"}`}>
                <span className={`h-2.5 w-2.5 rounded-full ${status.open ? "bg-[#1F7A55]" : "bg-[var(--danger)]"}`} />
                {status.label}
              </span>
              {pinExact ? null : (
                <span className="block text-xs font-normal text-[var(--dim)]">العلامة على الخريطة تقريبية لمنطقة المحل — زر التنقل يرشدك للعنوان بالضبط</span>
              )}
            </span>
          </p>
          {trip ? (
            <p className="rounded-2xl bg-[var(--surface2)] px-4 py-2.5 text-center font-bold">
              المسافة إليك: {trip.km < 1 ? `${Math.round(trip.km * 1000)} متر` : `${trip.km.toFixed(1)} كم`}
              {trip.mins != null ? <span className="block text-sm font-semibold text-[var(--dim)]">وقت القيادة التقريبي: {trip.mins} دقيقة</span> : null}
            </p>
          ) : null}
        </div>
        {note ? <p role="status" className="mt-3 rounded-2xl bg-[var(--surface2)] px-4 py-3 text-sm font-semibold">{note}</p> : null}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
          <button type="button" onClick={locate} disabled={locating} className={`${ghostBtn} col-span-2 px-3 sm:col-span-1 sm:px-6`}>
            <Icon name="locate" size={18} /> {locating ? "جارٍ تحديد موقعك…" : userPos ? "تحديث موقعي والمسار" : "حدّد موقعي وارسم المسار"}
          </button>
          <a href={navHref} target="_blank" rel="noopener noreferrer" className={`${goldBtn} px-3 sm:px-6`}>
            <Icon name="directions" size={18} /> ابدأ التنقل
          </a>
          <a href={waLink(whatsapp, waGeneral("أريد زيارة المحل والاستفسار عن موقعه وساعات العمل.", { ...waStoreOpts(store), emoji: "📍", title: "زيارة المحل" }))} target="_blank" rel="noreferrer"
            className={`${greenBtn} px-3 sm:px-6`}>
            <Icon name="whats" size={18} /> واتساب
          </a>
        </div>
      </div>
    </div>
  );
}

function AboutView({ store, whatsapp, go }: Shared) {
  const s = store.settings;
  return (
    <div className={pageMidCls}>
      <SectionTitle title="من نحن" sub="قصتنا وتشكيلاتنا في قلب صنعاء" />
      <div className="text-center">
        <div className="flex justify-center"><Logo size={128} /></div>
        <h1 className="mt-3 font-display text-4xl font-bold">{s.storeName}</h1>
        <p className="mt-1 font-display text-xl text-[var(--accent-strong)]">{s.slogan}</p>
      </div>
      <img src={majlis1} alt="مجلس عربي فاخر من تشكيلات المحل" className="mt-7 aspect-[16/9] w-full rounded-[2rem] object-cover shadow-lg" loading="lazy" decoding="async" />
      <div className="mt-7">
        <IconAccordion items={[
          {
            key: "story", icon: "store", label: "قصتنا", badge: s.slogan,
            content: (
              <div>
                <p className="whitespace-pre-wrap text-lg leading-loose text-[var(--dim)]">{s.about}</p>
                <div className="mt-6 grid grid-cols-2 gap-4 text-center sm:grid-cols-4">
                  {[[String(store.categories.length), "قسم"], [String(store.products.length), "منتج"],
                    ["تفصيل", "حسب الطلب"], ["جملة الجملة", "أسعارنا"]].map(([v, l]) => (
                    <div key={l} className="rounded-2xl bg-[var(--surface2)] p-3 sm:p-4">
                      <p className="font-display text-2xl font-bold text-[var(--accent-strong)]">{v}</p>
                      <p className="text-sm font-semibold text-[var(--dim)]">{l}</p>
                    </div>
                  ))}
                </div>
              </div>
            ),
          },
          {
            key: "cats", icon: "sofa", label: "أقسامنا", badge: `${store.categories.length} أقسام`,
            content: (
              <div className="flex flex-wrap gap-2">
                {store.categories.map((c) => (
                  <button key={c.id} type="button" onClick={() => go({ kind: "catalog", categoryId: c.id })}
                    className="chip">
                    {c.name}
                  </button>
                ))}
              </div>
            ),
          },
        ]} />
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={() => go({ kind: "catalog", categoryId: null })} className={goldBtn}>
            <Icon name="grid" size={18} /> تصفح المنتجات
          </button>
          <a href={waLink(whatsapp, waGeneral("أريد الاستفسار عن منتجاتكم وأسعارها.", waStoreOpts(store)))} target="_blank" rel="noreferrer"
            className={greenBtn}>
            <Icon name="whats" size={18} /> راسلنا واتساب
          </a>
          <button type="button" onClick={() => go({ kind: "contact" })} className={ghostBtn}>
            <Icon name="pin" size={18} /> موقعنا والخريطة
          </button>
        </div>
      </div>
    </div>
  );
}

function ContactView({ store, whatsapp }: Shared) {
  const s = store.settings;
  return (
    <div className={pageCls}>
      <SectionTitle title="تواصل معنا" sub="زرنا في المحل أو راسلنا — نرد عليك في ساعات العمل" />
      <div className="grid gap-4 sm:grid-cols-3">
        <a href={`tel:+967${(s.phone ?? "").replace(/\D/g, "")}`}
          className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 text-center transition hover:shadow-lg">
          <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--accent-strong)]"><Icon name="phone" size={22} /></span>
          <p className="font-bold">اتصال</p><p dir="ltr" className="text-[var(--dim)]">{s.phone}</p>
        </a>
        <a href={waLink(whatsapp, waGeneral("أريد الاستفسار عن منتجاتكم وأسعارها.", waStoreOpts(store)))} target="_blank" rel="noreferrer"
          className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 text-center transition hover:shadow-lg">
          <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[#128C4B]/12 text-[#128C4B]"><Icon name="whats" size={22} /></span>
          <p className="font-bold">واتساب</p><p dir="ltr" className="text-[var(--dim)]">+{whatsapp.replace(/\D/g, "")}</p>
        </a>
        {s.facebook ? (
          <a href={s.facebook} target="_blank" rel="noreferrer"
            className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 text-center transition hover:shadow-lg">
            <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--accent-strong)]"><Icon name="fb" size={22} /></span>
            <p className="font-bold">فيسبوك</p><p className="text-[var(--dim)]">صفحتنا الرسمية</p>
          </a>
        ) : null}
      </div>
      <div className="mt-6">
        <IconAccordion items={[
          {
            key: "map", icon: "pin", label: "الخريطة والموقع", badge: s.address,
            content: <StoreMap store={store} whatsapp={whatsapp} />,
          },
          {
            key: "hours", icon: "clock", label: "ساعات العمل والعنوان", badge: "زرنا في المحل",
            content: (
              <div className="grid gap-6 md:grid-cols-2">
                <div>
                  <h3 className="mb-2 flex items-center gap-2 font-display text-lg font-bold"><Icon name="clock" size={19} /> ساعات العمل</h3>
                  {(s.hours ?? "").split("\n").map((l) => <p key={l} className="py-1 font-semibold text-[var(--dim)]">{l}</p>)}
                </div>
                <div>
                  <h3 className="mb-2 flex items-center gap-2 font-display text-lg font-bold"><Icon name="pin" size={19} /> العنوان</h3>
                  <p className="text-lg font-semibold leading-relaxed">{s.address}</p>
                  <a href={directionsLink(storeDestination(s))} target="_blank" rel="noopener noreferrer" className={`${goldBtn} mt-4`}>
                    <Icon name="directions" size={18} /> افتح الاتجاهات في الخرائط
                  </a>
                </div>
              </div>
            ),
          },
        ]} />
      </div>
    </div>
  );
}

function OffersView({ store, whatsapp, go, ...socialProps }: Shared & SocialProps) {
  return (
    <div className={pageCls}>
      <SectionTitle title="عروض المحل" sub="أحدث العروض والإعلانات — اسأل عنها واتساب" />
      {store.offers.length === 0 ? (
        <EmptyState title="لا عروض معلنة الآن" sub="تابع منشورات المحل أو اسألنا واتساب عن أحدث التشكيلات والأسعار"
          action={<div className="flex flex-wrap justify-center gap-3">
            <button type="button" className={goldBtn} onClick={() => go({ kind: "feed" })}>منشورات المحل</button>
            <a className={ghostBtn} href={waLink(whatsapp, waGeneral("ما أحدث العروض والتشكيلات عندكم؟", { ...waStoreOpts(store), emoji: "🎁", title: "استفسار عن العروض" }))} target="_blank" rel="noreferrer">اسأل واتساب</a>
          </div>} />
      ) : (
        <div className="grid grid-cols-3 items-stretch gap-2 sm:gap-4 lg:grid-cols-4">
          {store.offers.map((offer) => (
            <OfferCard key={offer.id} offer={offer} whatsapp={whatsapp} socialProps={socialProps}
              storeName={store.settings.storeName ?? "العربي للمفروشات"}
              photoItems={store.offers
                .map((o) => offerPhotoItem(o, store.settings.storeName ?? "العربي للمفروشات", whatsapp, ratingOf(socialProps.social?.ratings, "offer", o.id)))
                .filter((x): x is PhotoItem => !!x)}
              reelItems={store.offers.filter((o) => o.videoUrl).map((o) => ({
                key: `offer-${o.id}`, src: o.videoUrl ?? "", title: o.title,
                caption: o.body || undefined, priceText: offerPriceText(o),
                storeName: store.settings.storeName ?? "العربي للمفروشات",
                targetType: "offer" as const, targetId: o.id,
                shareText: waOffer(o, ratingOf(socialProps.social?.ratings, "offer", o.id), { contact: whatsapp }),
                whatsappHref: waLink(whatsapp, waOffer(o, ratingOf(socialProps.social?.ratings, "offer", o.id), { contact: whatsapp })),
              }))} />
          ))}
        </div>
      )}
      <div className="mt-6 text-center">
        <button type="button" className={ghostBtn} onClick={() => go({ kind: "catalog", categoryId: null })}>
          تصفح كل المنتجات <Icon name="back" size={17} />
        </button>
      </div>
    </div>
  );
}

const DEFAULT_FAQ: [string, string][] = [
  ["كيف أطلب منتجًا؟", "اختر المنتج من الموقع ثم اضغط زر واتساب، أو أرسل طلبك من صفحة المنتج باسمك ورقمك وسيتواصل معك فريق المحل. يمكنك أيضًا زيارتنا في المحل بصنعاء — شارع 16، القبة الخضراء."],
  ["هل الأسعار معلنة في الموقع؟", "بعض المنتجات بسعر معلن، وأخرى «السعر عند التواصل» لأن السعر يختلف حسب المقاس والقماش والتفصيل. راسلنا واتساب وسنعطيك السعر الدقيق لطلبك."],
  ["هل تفصّلون حسب المقاس واللون؟", "نعم، المجالس والستائر تُفصَّل حسب مقاس مجلسك أو نافذتك مع اختيار القماش واللون. تواصل معنا واتساب لإرسال المقاسات أو زر المحل للمعاينة."],
  ["هل يوجد توصيل؟", "للتوصيل وترتيبه تواصل معنا عبر واتساب على رقم المحل، وسنوضح لك الإمكانية والتكلفة حسب منطقتك وطلبك."],
  ["ما ساعات العمل؟", "موضحة في صفحة «تواصل معنا» وأسفل الموقع. خارج ساعات العمل اترك رسالة واتساب وسنرد عليك عند الافتتاح."],
  ["كيف أصل إلى المحل؟", "افتح صفحة «تواصل معنا» واضغط زر «الاتجاهات» لفتح موقع المحل في تطبيق الخرائط: صنعاء — شارع 16، القبة الخضراء، الموازي لشارع هايل."],
];

function FaqView({ store, whatsapp, go }: Shared) {
  const custom = (store.settings.faq ?? "").split("\n").map((l) => l.trim()).filter(Boolean)
    .map((l) => { const i = l.indexOf("|"); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] as [string, string] : null; })
    .filter((x): x is [string, string] => !!x);
  const items = custom.length ? custom : DEFAULT_FAQ;
  const [open, setOpen] = useState(0);
  return (
    <div className={pageMidCls}>
      <SectionTitle title="الأسئلة الشائعة" sub="إجابات سريعة، ولأي سؤال آخر راسلنا واتساب" />
      <div className="space-y-3">
        {items.map(([q, a], i) => (
          <div key={q} className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)]">
            <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-start font-display text-lg font-bold">
              {q}
              <span className={`shrink-0 text-[var(--accent-strong)] transition-transform ${open === i ? "rotate-45" : ""}`}><Icon name="plus" size={20} /></span>
            </button>
            {open === i ? <p className="fadein px-5 pb-5 leading-loose text-[var(--dim)]">{a}</p> : null}
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <a href={waLink(whatsapp, waGeneral("عندي سؤال وأريد الاستفسار.", { ...waStoreOpts(store), emoji: "❓", title: "سؤال" }))} target="_blank" rel="noreferrer"
          className={greenBtn}>
          <Icon name="whats" size={18} /> اسألنا واتساب
        </a>
        <button type="button" className={ghostBtn} onClick={() => go({ kind: "contact" })}>
          <Icon name="pin" size={18} /> تواصل معنا والخريطة
        </button>
      </div>
    </div>
  );
}

function VideoAdOverlay({ store }: { store: Store }) {
  const openReels = useReels();
  const freq = store.settings.adsFrequency ?? "rarely";
  const ads = store.videoAds.filter((a) => a.videoUrl);
  const [ad, setAd] = useState<(typeof ads)[number] | null>(null);
  useEffect(() => {
    if (freq === "off" || ads.length === 0) return;
    try {
      if (sessionStorage.getItem("alarabi_ad_shown")) return;
      const today = new Date().toDateString();
      if (localStorage.getItem("alarabi_ad_hidden_day") === today) return;
      if (freq === "rarely" && localStorage.getItem("alarabi_ad_last_day") === today) return;
    } catch { /* ignore */ }
    const delay = freq === "sometimes" ? 20000 : 45000;
    const t = window.setTimeout(() => {
      const pick = ads[Math.floor(Math.random() * ads.length)];
      if (!pick) return;
      try {
        sessionStorage.setItem("alarabi_ad_shown", "1");
        localStorage.setItem("alarabi_ad_last_day", new Date().toDateString());
      } catch { /* ignore */ }
      setAd(pick);
    }, delay);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freq, ads.length]);
  if (!ad || !ad.videoUrl) return null;
  const whatsapp = store.settings.whatsapp ?? "";
  const ctaHref = ad.ctaUrl || waLink(whatsapp, waAd(ad.title, waStoreOpts(store)));
  return (
    <div className="fadein fixed bottom-28 end-3 z-50 w-[min(92vw,360px)] md:bottom-6 md:end-6" role="complementary" aria-label={`إعلان: ${ad.title}`}>
      <div className="rise overflow-hidden rounded-[1.5rem] border-2 border-[var(--gold)] bg-[var(--walnut)] shadow-2xl">
        <div className="flex items-center gap-2.5 px-4 py-2.5 text-[#FAF3E7]">
          <Logo size={38} />
          <p className="min-w-0 flex-1 truncate font-display font-bold">{ad.title}</p>
          <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-bold">إعلان</span>
          <button type="button" aria-label="إغلاق الإعلان" onClick={() => setAd(null)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition active:scale-90">
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="relative">
          <VideoPlayer src={ad.videoUrl} title={ad.title} autoPlayMuted />
          <button type="button" aria-label={`فتح إعلان الفيديو بملء الشاشة: ${ad.title}`}
            className="absolute inset-x-0 top-0 bottom-16"
            onClick={() => {
              const items: ReelItem[] = ads.map((a) => ({
                key: `ad-${a.id}`, src: a.videoUrl ?? "", title: a.title,
                storeName: store.settings.storeName ?? "العربي للمفروشات",
                shareText: waAd(a.title, waStoreOpts(store)),
                whatsappHref: a.ctaUrl || waLink(whatsapp, waAd(a.title, waStoreOpts(store))),
              }));
              const idx = items.findIndex((i) => i.key === `ad-${ad.id}`);
              setAd(null);
              openReels(items, Math.max(0, idx));
            }} />
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <a href={ctaHref} target="_blank" rel="noreferrer"
            className="btn-gold px-5">
            {ad.ctaLabel || "اسأل واتساب"}
          </a>
          <button type="button" className="text-sm font-semibold text-[#CBB59A] underline"
            onClick={() => {
              try { localStorage.setItem("alarabi_ad_hidden_day", new Date().toDateString()); } catch { /* ignore */ }
              setAd(null);
            }}>
            لا تُظهر مرة أخرى اليوم
          </button>
        </div>
      </div>
    </div>
  );
}

function BookingView({ store, whatsapp, go, me, token, notify }: Shared & { me: Store["me"]; token: string | null; openAuth: () => void }) {
  const [name, setName] = useState(me?.name ?? "");
  const [phone, setPhone] = useState(me?.phone ?? "");
  const [region, setRegion] = useState(me?.region ?? "");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [interest, setInterest] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [order, setOrder] = useState<OrderCardData | null>(null);
  const mut = useMutation({
    mutationFn: () => api.createBooking({
      token: token ?? "", customerName: name, customerPhone: phone, region,
      visitDate: date, visitTime: time, interest, note,
    }),
    onSuccess: (res) => { setSent(true); setOrder(res.order); notify(`تم حجز موعد زيارتك — رقم الطلب ${res.order.orderNumber} 📅`); },
    onError: (e) => setError(e instanceof Error ? e.message : "تعذر إرسال الحجز"),
  });
  const status = openNowStatus();
  return (
    <div className={pageNarrowCls}>
      <SectionTitle title="حجز موعد زيارة المحل" sub="احجز موعدك وسنجهّز لك المعاينة والتشكيلات التي تهمك" />
      <div className="mb-5 flex items-center justify-center gap-3 rounded-3xl bg-[var(--walnut)] p-5 text-[#FAF3E7]">
        <Logo size={68} />
        <div>
          <p className="font-display text-xl font-bold text-[#D9B36A]">{store.settings.storeName}</p>
          <p className="text-sm text-[#CBB59A]">{store.settings.address}</p>
          <p className={`text-sm font-bold ${status.open ? "text-emerald-300" : "text-red-300"}`}>{status.label}</p>
        </div>
      </div>
      {sent && order ? (
        <div className="mx-auto max-w-md">
          <h2 className="mb-4 text-center font-display text-2xl font-bold">تم استلام حجزك يا {name} 🎉</h2>
          <OrderCard order={order} store={store} whatsapp={whatsapp} notify={notify} />
          <p className="mt-4 text-center text-sm text-[var(--dim)]">سيتواصل معك فريق المحل على {phone} لتأكيد الموعد. أهلًا وسهلًا بك في أي وقت.</p>
          <div className="mt-3 text-center">
            <button type="button" className={ghostBtn} onClick={() => go({ kind: "contact" })}><Icon name="pin" size={18} /> الخريطة والاتجاهات</button>
          </div>
        </div>
      ) : (
        <form className="space-y-4 rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6"
          onSubmit={(e) => {
            e.preventDefault(); setError("");
            if (name.trim().length < 2) { setError("اكتب اسمك"); return; }
            if (phone.trim().length < 5) { setError("اكتب رقم هاتفك"); return; }
            if (!date) { setError("اختر تاريخ الزيارة"); return; }
            mut.mutate();
          }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="اسمك *">
              <input {...FIELDS.createBooking.customerName} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم الكامل" autoComplete="name" />
            </Field>
            <Field label="رقم هاتفك *">
              <input {...FIELDS.createBooking.customerPhone} className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="77xxxxxxx" type="tel" autoComplete="tel" inputMode="tel" />
            </Field>
            <Field label="المدينة / المنطقة (اختياري)">
              <input {...FIELDS.createBooking.region} className={inputCls} value={region} onChange={(e) => setRegion(e.target.value)} placeholder="مثال: صنعاء — هايل" autoComplete="address-level2" />
            </Field>
            <Field label="تاريخ الزيارة *">
              <input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="تاريخ الزيارة" />
            </Field>
            <Field label="الوقت التقريبي">
              <input className={inputCls} type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="وقت الزيارة" />
            </Field>
          </div>
          <Field label="ما الذي يهمك؟">
            <select className={inputCls} value={interest} onChange={(e) => setInterest(e.target.value)} aria-label="اهتمامك">
              <option value="">اختر قسمًا (اختياري)</option>
              {store.categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              <option value="تفصيل خاص">تفصيل خاص حسب الطلب</option>
            </select>
          </Field>
          <Field label="ملاحظة (اختياري)">
            <textarea {...FIELDS.createBooking.note} className={inputCls} rows={3} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="مثال: أبحث عن مجلس عربي لمقاس ٤×٥ بلون بيج وذهبي" />
          </Field>
          {error ? <p role="alert" className="rounded-xl bg-[var(--danger)]/10 px-4 py-3 text-sm font-semibold text-[var(--danger)]">{error}</p> : null}
          <button type="submit" disabled={mut.isPending} className={`${goldBtn} w-full text-lg`}>
            <Icon name="calendar" size={20} /> {mut.isPending ? "جارٍ الحجز…" : "احجز موعد الزيارة"}
          </button>
          <p className="text-center text-sm text-[var(--dim)]">ساعات العمل: {(store.settings.hours ?? "").split("\n").join(" · ")}</p>
        </form>
      )}
    </div>
  );
}

function GalleryView({ store, whatsapp, go }: Shared & { me: Store["me"]; token: string | null; openAuth: () => void }) {
  const photos = store.gallery.filter((g) => g.imageUrl);
  const openPhoto = usePhotoViewer();
  const storeName = store.settings.storeName ?? "العربي للمفروشات";
  const openGallery = (i: number) => openPhoto(
    photos.map((g) => ({
      key: `gallery-${g.id}`, src: g.imageUrl ?? "",
      alt: g.caption || "صورة من جولة المحل",
      title: g.caption || "من جولة المحل", storeName,
      targetType: "gallery" as const, targetId: g.id,
    })),
    i,
  );
  return (
    <div className={pageCls}>
      <SectionTitle title="جولة المحل" sub="صور من داخل محلنا وتشكيلاتنا — اضغط أي صورة لفتحها بملء الشاشة والتفاعل داخلها" />
      {photos.length === 0 ? (
        <div>
          <div className="grid grid-cols-3 gap-2 sm:gap-4 md:grid-cols-4">
            {Object.entries(ASSETS).map(([key, src], i, arr) => (
              <button key={key} type="button" aria-label={`فتح صورة بملء الشاشة: ${ASSET_LABELS[key] ?? "من تشكيلات المحل"}`}
                onClick={() => openPhoto(arr.map(([k, v]) => ({
                  key: `asset-${k}`, src: v,
                  alt: ASSET_LABELS[k] ?? "من تشكيلات المحل",
                  title: ASSET_LABELS[k] ?? "من تشكيلات المحل", storeName,
                })), i)}
                className="arch relative block overflow-hidden shadow">
                <img src={src} alt={ASSET_LABELS[key] ?? "من تشكيلات المحل"} loading="lazy" decoding="async"
                  className="aspect-[3/4] w-full object-cover" />
              </button>
            ))}
          </div>
          <p className="mt-5 text-center text-sm text-[var(--dim)]">صور توضيحية من تشكيلاتنا — زر المحل لمعاينة القطع على الطبيعة</p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:gap-4 lg:grid-cols-4">
          {photos.map((g, i) => (
            <button key={g.id} type="button" onClick={() => openGallery(i)} aria-label={`فتح صورة بملء الشاشة: ${g.caption || "من المحل"}`}
              className="group relative overflow-hidden rounded-[1.75rem] shadow">
              <img src={g.imageUrl ?? ""} alt={g.caption || "صورة من جولة المحل"} loading="lazy" decoding="async"
                className="aspect-square w-full object-cover transition duration-500 group-hover:scale-105" />
              <span className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/75 to-transparent px-4 pb-3 pt-8 text-start font-bold text-white">
                {g.caption}
                {ratingOf(store.ratings, "gallery", g.id)?.count ? (
                  <span className="mt-0.5 flex items-center gap-1.5 text-sm">
                    <Stars value={ratingOf(store.ratings, "gallery", g.id)?.avg ?? 0} size={14} />
                    {ratingOf(store.ratings, "gallery", g.id)?.avg} ({ratingOf(store.ratings, "gallery", g.id)?.count})
                  </span>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" className={goldBtn} onClick={() => go({ kind: "booking" })}><Icon name="calendar" size={18} /> احجز زيارة للمحل</button>
        <a className={ghostBtn} href={waLink(whatsapp, waGeneral("رأيت جولة المحل في الموقع وأريد الاستفسار عن تشكيلة أعجبتني.", { ...waStoreOpts(store), emoji: "🖼️", title: "استفسار عن تشكيلة" }))} target="_blank" rel="noreferrer">
          <Icon name="whats" size={18} /> اسأل واتساب
        </a>
      </div>
    </div>
  );
}

function CurtainCalcView({ store, whatsapp, notify, me, token }: Shared & { me: Store["me"]; token: string | null; openAuth: () => void }) {
  const [width, setWidth] = useState("300");
  const [height, setHeight] = useState("280");
  const [pleat, setPleat] = useState("2");
  const [panels, setPanels] = useState("2");
  const w = Math.max(0, Number(width) || 0) / 100;
  const h = Math.max(0, Number(height) || 0) / 100;
  const factor = Number(pleat) || 2;
  const panelCount = Math.max(1, Number(panels) || 1);
  const fabricWidth = w * factor;
  const dropLength = h + 0.3;
  const totalMeters = fabricWidth * dropLength / 1.4;
  const rodLength = w + 0.3;
  const [custName, setCustName] = useState(me?.name ?? "");
  const [custPhone, setCustPhone] = useState(me?.phone ?? "");
  const [custRegion, setCustRegion] = useState(me?.region ?? "");
  const [order, setOrder] = useState<OrderCardData | null>(null);
  const [orderError, setOrderError] = useState("");
  const orderMut = useMutation({
    mutationFn: () => api.createCurtainOrder({
      token: token ?? "", customerName: custName, customerPhone: custPhone, region: custRegion,
      width: Number(width) || 0, height: Number(height) || 0, factor,
      panels: panelCount, totalMeters, rodLength,
    }),
    onSuccess: (res) => { setOrder(res.order); notify(`تم إنشاء طلبك — رقم الطلب ${res.order.orderNumber} 🪟`); },
    onError: (e) => setOrderError(e instanceof Error ? e.message : "تعذر إنشاء الطلب"),
  });
  const resultText = waCurtain({ width, height, factor, panels: panelCount, totalMeters, rodLength,
    ...waStoreOpts(store), orderNumber: order?.orderNumber });
  return (
    <div className={pageNarrowCls}>
      <SectionTitle title="حاسبة قياس الستائر" sub="أدخل مقاس نافذتك وسنقترح كمية القماش وطول القضيب" />
      <div className="space-y-4 rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="عرض النافذة (سم)">
            <input {...FIELDS.createCurtainOrder.width} className={inputCls} inputMode="numeric" value={width} onChange={(e) => setWidth(e.target.value)} />
          </Field>
          <Field label="ارتفاع الستارة المطلوب (سم)">
            <input {...FIELDS.createCurtainOrder.height} className={inputCls} inputMode="numeric" value={height} onChange={(e) => setHeight(e.target.value)} />
          </Field>
          <Field label="كثافة الكسرات">
            <select className={inputCls} value={pleat} onChange={(e) => setPleat(e.target.value)} aria-label="كثافة الكسرات">
              <option value="1.5">خفيفة (١.٥× العرض)</option>
              <option value="2">متوسطة فاخرة (٢× العرض)</option>
              <option value="2.5">كثيفة جدًا (٢.٥× العرض)</option>
            </select>
          </Field>
          <Field label="عدد القطع">
            <select className={inputCls} value={panels} onChange={(e) => setPanels(e.target.value)} aria-label="عدد القطع">
              <option value="1">قطعة واحدة</option>
              <option value="2">قطعتان (يمين ويسار)</option>
              <option value="3">ثلاث قطع</option>
              <option value="4">أربع قطع</option>
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center sm:gap-3">
          <div className="rounded-2xl bg-[var(--walnut)] p-3 text-[#FAF3E7] sm:p-4">
            <p className="font-display text-[20px] font-bold text-[#D9B36A] sm:text-2xl">{totalMeters.toFixed(1)} م</p>
            <p className="text-xs font-semibold text-[#CBB59A]">قماش مقترح تقريبًا</p>
          </div>
          <div className="rounded-2xl bg-[var(--surface2)] p-3 sm:p-4">
            <p className="font-display text-[20px] font-bold sm:text-2xl">{fabricWidth.toFixed(2)} م</p>
            <p className="text-xs font-semibold text-[var(--dim)]">عرض القماش مع الكسرات</p>
          </div>
          <div className="rounded-2xl bg-[var(--surface2)] p-3 sm:p-4">
            <p className="font-display text-[20px] font-bold sm:text-2xl">{rodLength.toFixed(2)} م</p>
            <p className="text-xs font-semibold text-[var(--dim)]">طول القضيب المقترح</p>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-[var(--dim)]">
          الحساب تقريبي على أساس قماش بعرض ١٤٠ سم مع ٣٠ سم زيادة للثنيات، ويشمل {panelCount} قطعة.
          القياس النهائي والتفصيل والتركيب نؤكده معك في المحل أو عبر واتساب — {store.settings.storeName} يفصّل ويركّب الستائر حسب طلبك.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="اسمك (اختياري — يظهر في بطاقة الطلب)">
            <input {...FIELDS.createCurtainOrder.customerName} className={inputCls} value={custName}
              onChange={(e) => setCustName(e.target.value)} placeholder="الاسم الكامل" autoComplete="name" />
          </Field>
          <Field label="رقم هاتفك (اختياري)">
            <input {...FIELDS.createCurtainOrder.customerPhone} className={inputCls} value={custPhone}
              onChange={(e) => setCustPhone(e.target.value)} placeholder="77xxxxxxx" type="tel" autoComplete="tel" inputMode="tel" />
          </Field>
          <Field label="المدينة / المنطقة (اختياري)">
            <input {...FIELDS.createCurtainOrder.region} className={inputCls} value={custRegion}
              onChange={(e) => setCustRegion(e.target.value)} placeholder="مثال: صنعاء — هايل" autoComplete="address-level2" />
          </Field>
        </div>
        <div>
          <p className="mb-2 text-sm font-bold text-[var(--dim)]">معاينة نص الطلب — يُرفق مع صورة البطاقة الفاخرة عند الإرسال:</p>
          <div className="rounded-3xl rounded-tr-md bg-[#dcf8c6] p-4 text-[#111b21] shadow-sm dark:bg-[#005c4b] dark:text-[#e7ffdb]">
            <p className="whitespace-pre-wrap break-words leading-relaxed">{resultText}</p>
          </div>
        </div>
        {orderError ? <p role="alert" className="rounded-xl bg-[var(--danger)]/10 px-4 py-3 text-sm font-semibold text-[var(--danger)]">{orderError}</p> : null}
        {order ? (
          <OrderCard order={order} store={store} whatsapp={whatsapp} notify={notify} />
        ) : (
          <>
            <button type="button" disabled={orderMut.isPending || !(Number(width) > 0) || !(Number(height) > 0)}
              onClick={() => { setOrderError(""); orderMut.mutate(); }}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--walnut)] px-6 py-3.5 text-lg font-bold text-[#D9B36A] shadow-lg ring-2 ring-[#B98A3E] transition active:scale-[.98] disabled:opacity-60">
              <Icon name="sparkle" size={20} /> {orderMut.isPending ? "جارٍ إنشاء بطاقة الطلب…" : "إنشاء بطاقة الطلب الفاخرة"}
            </button>
            <a href={waLink(whatsapp, resultText)} target="_blank" rel="noreferrer"
              className={`${ghostBtn} w-full`}>
              <Icon name="whats" size={18} /> إرسال نصي عبر واتساب
            </a>
          </>
        )}
      </div>
    </div>
  );
}

type Offer = Store["offers"][number];
function offerCountdown(endsAt: string): string | null {
  if (!endsAt) return null;
  const end = new Date(`${endsAt}T23:59:59`).getTime();
  const diff = end - Date.now();
  if (diff <= 0) return "انتهى العرض";
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  if (days > 0) return `ينتهي خلال ${days} ${days === 1 ? "يوم" : "أيام"} و${hours} ساعة`;
  if (hours > 0) return `ينتهي خلال ${hours} ساعة و${mins} دقيقة`;
  return `ينتهي خلال ${mins} دقيقة`;
}

function OfferCard({ offer, whatsapp, socialProps, storeName = "العربي للمفروشات", reelItems, photoItems }: {
  offer: Offer; whatsapp: string; socialProps: SocialProps; storeName?: string;
  reelItems?: ReelItem[]; photoItems?: PhotoItem[];
}) {
  const markSeenOnOpen = useMarkSeenOnOpen("offer", offer.id, offer.isNewForMe, socialProps.token);
  const openPhoto = usePhotoViewer();
  const openReels = useReels();
  const hasVideo = !!offer.videoUrl;
  const hasImage = !!offer.imageUrl;
  function openOfferPhoto() {
    const fallback = offerPhotoItem(offer, storeName, whatsapp, ratingOf(socialProps.social?.ratings, "offer", offer.id));
    if (!fallback) return;
    const items = photoItems && photoItems.length ? photoItems : [fallback];
    const idx = items.findIndex((i) => i.key === `offer-${offer.id}`);
    openPhoto(idx >= 0 ? items : [fallback], Math.max(0, idx));
  }
  function openOfferReels() {
    const fallback: ReelItem[] = [{
      key: `offer-${offer.id}`, src: offer.videoUrl ?? "", title: offer.title,
      caption: offer.body || undefined, priceText: offerPriceText(offer), storeName,
      targetType: "offer", targetId: offer.id,
      shareText: waOffer(offer, ratingOf(socialProps.social?.ratings, "offer", offer.id), { contact: whatsapp }),
      whatsappHref: waLink(whatsapp, waOffer(offer, ratingOf(socialProps.social?.ratings, "offer", offer.id), { contact: whatsapp })),
    }];
    const items = reelItems && reelItems.length ? reelItems : fallback;
    const idx = items.findIndex((i) => i.key === `offer-${offer.id}`);
    openReels(idx >= 0 ? items : fallback, Math.max(0, idx));
  }
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!offer.endsAt) return;
    const t = window.setInterval(() => setTick((v) => v + 1), 60000);
    return () => window.clearInterval(t);
  }, [offer.endsAt]);
  const countdown = offerCountdown(offer.endsAt);
  const commentCount = (socialProps.social?.comments ?? [])
    .filter((c) => c.targetType === "offer" && c.targetId === offer.id).length;
  const ratingSummary = ratingOf(socialProps.social?.ratings, "offer", offer.id);
  /* مربّع مدمج مثل المنشورات: وسائط قصيرة، عنوان صغير، أيقونات صغيرة،
     والتفاصيل والتقييم والتعليقات داخل العارض الغامر */
  return (
    <article id={`offer-${offer.id}`} onClickCapture={markSeenOnOpen}
      className={`relative flex h-full flex-col overflow-hidden rounded-[20px] bg-[var(--walnut)] text-[#FAF3E7] shadow-lg ${commentsOpen && !hasVideo && !hasImage ? "col-span-2" : ""}`}>
      {offer.videoUrl ? (
        <div className="relative">
          <VideoThumb compact src={offer.videoUrl} title={`فيديو العرض: ${offer.title}`}
            onOpen={openOfferReels} className="aspect-[4/3] sm:aspect-square" price={offerPriceText(offer)} />
          {offer.isNewForMe ? <span className="absolute start-1.5 top-8 z-10 sm:start-2.5 sm:top-9"><NewBadge /></span> : null}
        </div>
      ) : offer.imageUrl ? (
        <div className="relative">
          <ImageThumb compact src={offer.imageUrl} alt={offer.title} title={`صورة العرض: ${offer.title}`}
            onOpen={openOfferPhoto} className="aspect-[4/3] sm:aspect-square" price={offerPriceText(offer)} />
          {offer.isNewForMe ? <span className="absolute start-1.5 top-8 z-10 sm:start-2.5 sm:top-9"><NewBadge /></span> : null}
        </div>
      ) : (
        <div className="pattern-bg flex items-center gap-2 px-3 pt-3">
          <Logo size={38} />
          {offer.isNewForMe ? <NewBadge /> : null}
        </div>
      )}
      <div className="relative flex flex-1 flex-col px-2.5 pb-1.5 pt-2">
        <div className="pattern-bg pointer-events-none absolute inset-0 opacity-30" />
        <div className="relative flex flex-1 flex-col">
          <p className="flex flex-wrap items-center gap-1 text-[11px] font-bold text-[#D9B36A]">
            <span className="inline-flex items-center gap-1"><Icon name="tag" size={13} /> عرض خاص</span>
            {offer.pinned ? <span className="rounded-full bg-white/15 px-2 py-px text-[10.5px] text-[#FAF3E7]">مميز</span> : null}
            {countdown ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#c0392b] px-2 py-px text-[10.5px] font-bold text-white">
                <Icon name="clock" size={11} /> {countdown}
              </span>
            ) : null}
          </p>
          <h3 className="mt-0.5 line-clamp-2 font-display text-[12.5px] font-bold leading-snug sm:text-[15px]">{offer.title}</h3>
          {!hasVideo && !hasImage && offerPriceText(offer) ? (
            <p className="mt-1 inline-block max-w-full truncate self-start rounded-full bg-[var(--gold)] px-2.5 py-px text-[12.5px] font-bold text-[#3B2416]">
              {offerPriceText(offer)}
              {offer.showPrice && offer.price && offer.priceNote ? <span className="ms-1.5 font-semibold">· {offer.priceNote}</span> : null}
            </p>
          ) : null}
          {offer.body && !hasVideo && !hasImage ? (
            <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[13px] leading-relaxed text-[#F0E2C8]">{offer.body}</p>
          ) : null}
          <p className="mt-0.5 truncate text-[11px] font-semibold text-[#CBB59A]">
            {offer.startsAt || offer.endsAt
              ? `${offer.startsAt ? `من ${offer.startsAt} ` : ""}${offer.endsAt ? `حتى ${offer.endsAt}` : ""}`
              : "عرض من المحل"}
            {ratingSummary && ratingSummary.count > 0 ? ` · ★ ${ratingSummary.avg} (${ratingSummary.count})` : ""}
          </p>
          <div className="mt-auto pt-0.5">
            <TinyCardActions dark socialProps={socialProps} targetType="offer" targetId={offer.id}
              commentCount={commentCount}
              onComments={hasVideo ? openOfferReels : hasImage ? openOfferPhoto : () => setCommentsOpen((v) => !v)}
              shareText={waOffer(offer, ratingSummary, { contact: whatsapp })}
              whatsappHref={waLink(whatsapp, waOffer(offer, ratingSummary, { contact: whatsapp }))} />
          </div>
          {!hasVideo && !hasImage && commentsOpen ? (
            <div className="mt-2 rounded-2xl bg-[var(--surface)] p-3.5 text-[var(--text)]">
              <StarRating targetType="offer" targetId={offer.id}
                summary={ratingSummary}
                me={socialProps.me} token={socialProps.token} notify={socialProps.notify} openAuth={socialProps.openAuth} />
              <div className="mt-1 border-t border-[var(--border)]">
                <CommentsSection {...socialProps} targetType="offer" targetId={offer.id} />
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function CatalogView({ store, whatsapp, catName, toggleFav, go, initialCategory, onCategoryChange, ...socialProps }:
  Shared & SocialProps & { initialCategory: number | null; onCategoryChange?: (id: number | null) => void }) {
  const [query, setQuery] = useState("");
  /* القسم الحالي من سجل الرجوع: تغييره مدخل جديد، والرجوع يعيد السابق بتمريره */
  const categoryId = initialCategory;
  const setCategoryId = (id: number | null) => onCategoryChange?.(id);
  const [sort, setSort] = useState("featured");
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const filtered = useMemo(() => {
    let list = store.products.filter((p) => {
      if (categoryId != null && p.categoryId !== categoryId) return false;
      if (onlyAvailable && !p.available) return false;
      const q = query.trim();
      if (q && !`${p.name} ${p.description} ${catName(p.categoryId) ?? ""}`.includes(q)) return false;
      return true;
    });
    list = [...list];
    if (sort === "newest") list.sort((a, b) => b.id - a.id);
    else if (sort === "priceAsc") list.sort((a, b) => (hasPrice(a) ? a.price ?? Infinity : Infinity) - (hasPrice(b) ? b.price ?? Infinity : Infinity));
    else if (sort === "priceDesc") list.sort((a, b) => (hasPrice(b) ? b.price ?? -1 : -1) - (hasPrice(a) ? a.price ?? -1 : -1));
    else if (sort === "rated") list.sort((a, b) => b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount);
    else list.sort((a, b) => Number(b.featured) - Number(a.featured) || b.id - a.id);
    /* داخل القسم: الجديد الذي لم تفتحه أول ما تلاقيه، ثم بقية الترتيب */
    if (categoryId != null) {
      list.sort((a, b) => Number(b.isNewForMe) - Number(a.isNewForMe));
    }
    return list;
  }, [store.products, categoryId, onlyAvailable, query, sort, catName]);

  /* منشورات هذا القسم: الجديد الذي لم تفتحه أولًا بعلامته */
  const catPosts = categoryId == null ? [] : [...(socialProps.social?.posts ?? [])]
    .filter((po) => po.categoryId === categoryId)
    .sort((a, b) => Number(b.isNewForMe) - Number(a.isNewForMe)
      || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const activeCat = store.categories.find((c) => c.id === categoryId);

  return (
    <div className={pageCls}>
      <SectionTitle title="كل المنتجات" sub="ابحث وصفِّ حسب القسم، ثم اطلب عبر واتساب" />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">ابحث عن منتج</span>
          <span className="absolute start-4 top-1/2 -translate-y-1/2 text-[var(--dim)]"><Icon name="search" size={19} /></span>
          <input className={`${inputCls} ps-11`} value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث: مجلس، كنب، ستائر…" type="search" />
        </label>
        <label className="sm:w-52">
          <span className="sr-only">ترتيب المنتجات</span>
          <select className={inputCls} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="featured">الأبرز أولًا</option>
            <option value="newest">الأحدث أولًا</option>
            <option value="priceAsc">السعر: من الأقل</option>
            <option value="priceDesc">السعر: من الأعلى</option>
            <option value="rated">الأعلى تقييمًا</option>
          </select>
        </label>
      </div>
      <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="group" aria-label="تصفية حسب القسم">
        <button type="button" onClick={() => setCategoryId(null)}
          className={`chip shrink-0 ${categoryId == null ? "is-active" : ""}`}>
          الكل
        </button>
        {store.categories.map((cat) => (
          <button key={cat.id} type="button" onClick={() => setCategoryId(cat.id)}
            aria-label={`قسم ${cat.name}${cat.newCount > 0 ? ` — فيه ${cat.newCount} جديد لم تفتحه بعد` : ""}`}
            className={`chip shrink-0 ${categoryId === cat.id ? "is-active" : ""}`}>
            {cat.name}
            {cat.newCount > 0 ? <NewBadge count={cat.newCount} /> : null}
          </button>
        ))}
      </div>
      <label className="mb-5 flex min-h-11 cursor-pointer items-center gap-2.5 font-semibold">
        <input type="checkbox" checked={onlyAvailable} aria-label="المتوفر فقط" onChange={(e) => setOnlyAvailable(e.target.checked)}
          className="h-6 w-6 shrink-0 accent-[#A87C36]" />
        المتوفر فقط
        <span className="text-sm font-normal text-[var(--dim)]">({filtered.length} منتج)</span>
      </label>

      {catPosts.length ? (
        <section className="mb-8" aria-label={`منشورات قسم ${activeCat?.name ?? ""}`}>
          <h2 className="mb-1 flex items-center gap-2 font-display text-2xl font-bold">
            منشورات {activeCat?.name}
            {activeCat && activeCat.newCount > 0 ? <NewBadge count={activeCat.newCount} /> : null}
          </h2>
          <p className="mb-4 text-sm text-[var(--dim)]">الجديد الذي لم تفتحه يظهر أولًا بعلامة «جديد» حتى تفتحه</p>
          <div className="grid grid-cols-3 items-stretch gap-2 sm:gap-4 lg:grid-cols-4">
            {catPosts.map((post) => (
              <PostCard key={post.id} post={post} storeName={store.settings.storeName ?? "العربي للمفروشات"}
                whatsapp={whatsapp} {...socialProps} />
            ))}
          </div>
          <h2 className="mb-4 mt-8 font-display text-2xl font-bold">منتجات {activeCat?.name}</h2>
        </section>
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState title="لا توجد منتجات مطابقة" sub="جرّب كلمة بحث أخرى أو قسمًا مختلفًا، أو اسألنا واتساب عن طلبك"
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" className={ghostBtn} onClick={() => { setQuery(""); setCategoryId(null); setOnlyAvailable(false); }}>مسح التصفية</button>
              <a className={goldBtn} href={waLink(whatsapp, waGeneral("أبحث عن منتج معين وأريد الاستفسار عن توفره وسعره.", waStoreOpts(store)))} target="_blank" rel="noreferrer">اسأل واتساب</a>
            </div>
          } />
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((p, i) => (
            <ProductCard key={p.id} p={p} categoryName={catName(p.categoryId)} whatsapp={whatsapp} rating={ratingOf(store.ratings, "product", p.id)} storeOpts={waStoreOpts(store)}
              isFav={store.favoriteIds.includes(p.id)}
              photoFeed={filtered.map((x) => productPhotoItem(x, {
                storeName: store.settings.storeName ?? "العربي للمفروشات", whatsapp,
                categoryName: catName(x.categoryId), rating: ratingOf(store.ratings, "product", x.id),
                storeOpts: waStoreOpts(store), onOpenDetail: () => go({ kind: "product", id: x.id }),
              })).filter((x): x is PhotoItem => !!x)}
              photoIndex={i}
              onOpen={() => go({ kind: "product", id: p.id })} onFav={() => toggleFav(p.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

function FavoritesView({ store, whatsapp, catName, toggleFav, go, notify }: Shared) {
  const favs = store.products.filter((p) => store.favoriteIds.includes(p.id));
  const listText = waList(favs.map((p) => ({
    name: p.name, category: catName(p.categoryId),
    price: hasPrice(p) ? priceText(p) : undefined,
  })), waStoreOpts(store));
  return (
    <div className={pageCls}>
      <SectionTitle title="مفضلتي" sub="المنتجات التي حفظتها للرجوع إليها" />
      {favs.length === 0 ? (
        <EmptyState title="مفضلتك فارغة" sub="اضغط قلب أي منتج يعجبك وسيظهر هنا"
          action={<button type="button" className={goldBtn} onClick={() => go({ kind: "catalog", categoryId: null })}>تصفح المنتجات</button>} />
      ) : (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-center gap-3">
            <a href={waLink(whatsapp, listText)} target="_blank" rel="noreferrer"
              className={greenBtn}>
              <Icon name="whats" size={19} /> أرسل قائمة احتياجاتي للمحل واتساب ({favs.length})
            </a>
            <ShareButtons notify={notify} text={waList(favs.map((p) => ({
              name: p.name, category: catName(p.categoryId),
              price: hasPrice(p) ? priceText(p) : undefined,
            })), { ...waStoreOpts(store), contact: whatsapp })} />
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
            {favs.map((p, i) => (
              <ProductCard key={p.id} p={p} categoryName={catName(p.categoryId)} whatsapp={whatsapp} rating={ratingOf(store.ratings, "product", p.id)} storeOpts={waStoreOpts(store)}
                isFav
                photoFeed={favs.map((x) => productPhotoItem(x, {
                  storeName: store.settings.storeName ?? "العربي للمفروشات", whatsapp,
                  categoryName: catName(x.categoryId), rating: ratingOf(store.ratings, "product", x.id),
                  storeOpts: waStoreOpts(store), onOpenDetail: () => go({ kind: "product", id: x.id }),
                })).filter((x): x is PhotoItem => !!x)}
                photoIndex={i}
                onOpen={() => go({ kind: "product", id: p.id })} onFav={() => toggleFav(p.id)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ProductView({ store, whatsapp, catName, toggleFav, go, back, productId, ...socialProps }:
  Shared & SocialProps & { productId: number }) {
  const { me, token, notify, openAuth } = socialProps;
  const p = store.products.find((x) => x.id === productId);
  const [custName, setCustName] = useState(me?.name ?? "");
  const [custPhone, setCustPhone] = useState(me?.phone ?? "");
  const [custRegion, setCustRegion] = useState(me?.region ?? "");
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [sent, setSent] = useState(false);
  const [order, setOrder] = useState<OrderCardData | null>(null);

  const inquiryMut = useMutation({
    mutationFn: () => api.createInquiry({
      token: token ?? "", productId: p?.id ?? null, productName: p?.name ?? "",
      customerName: custName, customerPhone: custPhone, region: custRegion, message,
    }),
    onSuccess: (res) => { setSent(true); setOrder(res.order); notify(`وصل طلبك إلى المحل — رقم الطلب ${res.order.orderNumber}`); },
    onError: (e) => setFormError(e instanceof Error ? e.message : "تعذر إرسال الطلب"),
  });

  /* فتح صفحة المنتج يزيل علامة «جديد» عند هذا المستخدم وحده */
  const qcSeen = useQueryClient();
  const seenProductId = p?.isNewForMe ? p.id : null;
  useEffect(() => {
    if (!seenProductId || !token) return;
    void api.markSeen({ token, itemType: "product", itemId: seenProductId }).then(() => {
      void qcSeen.invalidateQueries({ queryKey: ["storefront"] });
    }).catch(() => { /* تبقى العلامة، ويُعاد المحاولة عند الفتح التالي */ });
  }, [seenProductId, token, qcSeen]);

  if (!p) {
    return (
      <div className={pageMidCls}>
        <EmptyState title="هذا المنتج لم يعد موجودًا" sub="ربما حُذف أو تغيّر، تصفح بقية المنتجات"
          action={<button type="button" className={goldBtn} onClick={() => go({ kind: "catalog", categoryId: null })}>كل المنتجات</button>} />
      </div>
    );
  }
  const img = productImage(p);
  const isFav = store.favoriteIds.includes(p.id);
  const related = store.products.filter((x) => x.id !== p.id && x.categoryId === p.categoryId).slice(0, 4);
  const openPhoto = usePhotoViewer();
  const openReels = useReels();
  /* صورة المنتج تفتح غامرة بكل الأزرار داخلها، والسحب يمر على المشابهة */
  function openProductPhoto() {
    if (!p) return;
    const prod = p;
    const items = [prod, ...related]
      .map((x) => productPhotoItem(x, {
        storeName: store.settings.storeName ?? "العربي للمفروشات", whatsapp,
        categoryName: catName(x.categoryId), rating: ratingOf(store.ratings, "product", x.id),
        storeOpts: waStoreOpts(store),
        onOpenDetail: x.id === prod.id ? undefined : () => go({ kind: "product", id: x.id }),
      }))
      .filter((x): x is PhotoItem => !!x);
    if (items.length) openPhoto(items, 0);
  }

  function submitInquiry(e: FormEvent) {
    e.preventDefault();
    setFormError("");
    if (custName.trim().length < 2) { setFormError("اكتب اسمك"); return; }
    if (custPhone.trim().length < 5) { setFormError("اكتب رقم هاتفك للتواصل"); return; }
    inquiryMut.mutate();
  }

  return (
    <div className={pageCls}>
      <button type="button" onClick={back}
        className="mb-4 inline-flex min-h-11 items-center gap-1.5 font-bold text-[var(--accent-strong)]">
        <Icon name="back" size={18} /> العودة للمنتجات
      </button>
      <div className="grid items-start gap-6 md:grid-cols-2 md:gap-8 lg:gap-12">
        <div className="relative md:sticky md:top-24">
          {img ? (
            <button type="button" onClick={openProductPhoto}
              aria-label={`فتح صورة ${p.name} بملء الشاشة`} className="relative block w-full">
              <img src={img} alt={p.name} className="arch gold-frame aspect-[4/3] w-full object-cover md:aspect-[4/5]" />
            </button>
          ) : (
            <div className="pattern-bg arch flex aspect-[4/5] w-full items-center justify-center text-[var(--gold)]"><Icon name="box" size={64} /></div>
          )}
          {p.videoUrl ? (
            <div className="mt-4 overflow-hidden rounded-[1.75rem] border border-[var(--border)]">
              <VideoThumb src={p.videoUrl} title={`فيديو ${p.name}`}
                className="aspect-[16/9] max-h-[320px]"
                caption={p.description || undefined} price={shownPrice(p.price, p.currency, p.showPrice)}
                onOpen={() => openReels([{
                  key: `product-${p.id}`, src: p.videoUrl ?? "", title: p.name,
                  caption: p.description || undefined,
                  priceText: shownPrice(p.price, p.currency, p.showPrice),
                  storeName: store.settings.storeName ?? "العربي للمفروشات",
                  targetType: "product", targetId: p.id, productId: p.id,
                  shareText: waProduct(p, catName(p.categoryId), ratingOf(store.ratings, "product", p.id), { ...waStoreOpts(store), contact: whatsapp }),
                  whatsappHref: waLink(whatsapp, waProduct(p, catName(p.categoryId), ratingOf(store.ratings, "product", p.id), waStoreOpts(store))),
                }])} />
            </div>
          ) : null}
          {p.featured ? (
            <span className="pointer-events-none absolute inset-x-0 top-2 z-10 sm:top-4 flex justify-center">
              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[var(--walnut)]/85 px-3.5 py-1.5 text-sm font-bold text-[#D9B36A]">
                <Icon name="star" size={14} /> منتج مميز
              </span>
            </span>
          ) : null}
        </div>
        <div className="min-w-0">
          {catName(p.categoryId) ? (
            <button type="button" onClick={() => go({ kind: "catalog", categoryId: p.categoryId })}
              className="inline-flex min-h-11 items-center rounded-full bg-[var(--surface2)] px-4 py-1.5 text-sm font-bold text-[var(--accent-strong)]">
              {catName(p.categoryId)}
            </button>
          ) : null}
          <h1 className="mt-2 font-display text-[30px] font-bold leading-snug sm:text-4xl sm:leading-tight">{p.name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            {p.ratingCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 font-bold">
                <Stars value={p.ratingAvg} size={18} /> {p.ratingAvg}
                <span className="text-sm font-semibold text-[var(--dim)]">({p.ratingCount} تقييم)</span>
              </span>
            ) : (
              <span className="text-sm font-semibold text-[var(--dim)]">كن أول من يقيّم هذا المنتج</span>
            )}
            <ReactionBar {...socialProps} targetType="product" targetId={p.id} compact />
          </div>
          <div className="mt-4 flex items-stretch gap-2.5 sm:mt-5 sm:gap-3">
            <span className={`flex min-h-[56px] flex-1 items-center justify-center rounded-2xl px-3 py-3 text-center font-display text-[21px] font-bold leading-snug sm:px-5 sm:text-2xl ${!hasPrice(p) ? "bg-[var(--surface2)] text-[var(--accent-strong)]" : "bg-[var(--walnut)] text-[#D9B36A]"}`}>
              {priceText(p)}
            </span>
            <span className={`inline-flex min-h-[56px] items-center justify-center gap-1.5 rounded-2xl px-3 py-3 text-center text-sm font-bold leading-snug sm:px-5 ${p.available ? "bg-[var(--cocoa)]/15 text-[var(--cocoa)]" : "bg-[var(--danger)]/12 text-[var(--danger)]"}`}>
              <Icon name={p.available ? "check" : "x"} size={16} />
              {p.available ? "متوفر — اطلب الآن" : "غير متوفر حاليًا"}
            </span>
          </div>

          <div className="mt-6 space-y-2.5">
            <a href={waLink(whatsapp, waProduct(p, catName(p.categoryId), ratingOf(store.ratings, "product", p.id), waStoreOpts(store)))}
              target="_blank" rel="noreferrer" className={`${greenBtn} w-full py-3 text-lg`}>
              <Icon name="whats" size={21} /> اطلب عبر واتساب
            </a>
            <div className="grid grid-cols-3 gap-2.5">
              <ShareButtons row notify={notify} text={waProduct(p, catName(p.categoryId), ratingOf(store.ratings, "product", p.id), { ...waStoreOpts(store), contact: whatsapp })} />
              <button type="button" onClick={() => toggleFav(p.id)} aria-label={isFav ? "إزالة من المفضلة" : "حفظ في المفضلة"}
                className={`${ghostBtn} w-full px-3 ${isFav ? "!border-[#e11d48] !bg-[#e11d48]/10 font-bold !text-[#e11d48]" : ""}`}>
                <Icon name="heart" size={19} filled={isFav} /> {isFav ? "في مفضلتك" : "المفضلة"}
              </button>
            </div>
          </div>

          {/* شريط طلب لاصق للجوال: السعر وواتساب تحت الإبهام أثناء التمرير */}
          <div className="sticky bottom-[5.25rem] z-30 mt-5 flex items-center gap-2.5 rounded-full border border-[#B98A3E]/60 bg-[var(--walnut)]/95 p-2 shadow-2xl backdrop-blur md:hidden">
            <span className="min-w-0 flex-1 truncate px-2 text-center font-display text-lg font-bold text-[#D9B36A]">{priceText(p)}</span>
            <a href={waLink(whatsapp, waProduct(p, catName(p.categoryId), ratingOf(store.ratings, "product", p.id), waStoreOpts(store)))}
              target="_blank" rel="noreferrer" aria-label={`اطلب ${p.name} عبر واتساب`}
              className="btn-wa shrink-0 px-5">
              <Icon name="whats" size={19} /> اطلب واتساب
            </a>
          </div>

        </div>
      </div>

      {/* أزرار ورموز: اضغط أي زر فيظهر قسمه — واحد مفتوح فقط */}
      <div className="mt-7">
        <IconAccordion cols={3} items={[
          {
            key: "order", icon: "bag", label: "أرسل طلبك",
            badge: sent ? "تم إرسال طلبك ✓" : "اترك اسمك ورقمك",
            content: (
              <div>
                <p className="text-sm text-[var(--dim)]">اترك اسمك ورقمك وسيتواصل معك فريق المحل</p>
                {sent && order ? (
                  <div className="mt-4">
                    <p className="mb-3 flex items-center gap-2 font-bold text-[var(--cocoa)]">
                      <Icon name="check" size={20} /> تم استلام طلبك بنجاح، شكرًا لثقتك بنا
                    </p>
                    <OrderCard order={order} store={store} whatsapp={whatsapp} notify={notify} />
                  </div>
                ) : (
                  <form onSubmit={submitInquiry} className="mt-4 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="اسمك">
                        <input {...FIELDS.createInquiry.customerName} className={inputCls} value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="الاسم الكامل" autoComplete="name" />
                      </Field>
                      <Field label="رقم هاتفك">
                        <input {...FIELDS.createInquiry.customerPhone} className={inputCls} value={custPhone} onChange={(e) => setCustPhone(e.target.value)} placeholder="77xxxxxxx" type="tel" autoComplete="tel" inputMode="tel" />
                      </Field>
                    </div>
                    <Field label="المدينة / المنطقة (اختياري)">
                      <input {...FIELDS.createInquiry.region} className={inputCls} value={custRegion} onChange={(e) => setCustRegion(e.target.value)} placeholder="مثال: صنعاء — هايل" autoComplete="address-level2" />
                    </Field>
                    <Field label="رسالتك (اختياري)">
                      <textarea {...FIELDS.createInquiry.message} className={inputCls} rows={3} value={message} onChange={(e) => setMessage(e.target.value)}
                        placeholder="مثال: أريده بمقاس ٣×٤ ولون بيج، كم السعر ومتى يجهز؟" />
                    </Field>
                    {formError ? <p role="alert" className="rounded-xl bg-[var(--danger)]/10 px-4 py-3 text-sm font-semibold text-[var(--danger)]">{formError}</p> : null}
                    <button type="submit" disabled={inquiryMut.isPending} className={`${goldBtn} w-full`}>
                      <Icon name="bag" size={19} /> {inquiryMut.isPending ? "جارٍ الإرسال…" : "إرسال الطلب"}
                    </button>
                  </form>
                )}
              </div>
            ),
          },
          {
            key: "details", icon: "clipboard", label: "التفاصيل والوصف",
            badge: catName(p.categoryId) ?? undefined,
            content: (
              <div>
                <p className="text-[16.5px] leading-loose text-[var(--dim)] sm:text-lg">
                  {p.description || "تواصل معنا لمعرفة كل التفاصيل والمقاسات والألوان المتوفرة."}
                </p>
                <dl className="mt-5 grid grid-cols-2 gap-2.5 text-center sm:grid-cols-4">
                  <div className="rounded-2xl bg-[var(--surface2)] p-3">
                    <dt className="text-xs font-bold text-[var(--dim)]">القسم</dt>
                    <dd className="mt-0.5 font-bold">{catName(p.categoryId) ?? "—"}</dd>
                  </div>
                  <div className="rounded-2xl bg-[var(--surface2)] p-3">
                    <dt className="text-xs font-bold text-[var(--dim)]">السعر</dt>
                    <dd className="mt-0.5 font-bold">{priceText(p)}</dd>
                  </div>
                  <div className="rounded-2xl bg-[var(--surface2)] p-3">
                    <dt className="text-xs font-bold text-[var(--dim)]">الحالة</dt>
                    <dd className="mt-0.5 font-bold">{p.available ? "متوفر" : "غير متوفر حاليًا"}</dd>
                  </div>
                  <div className="rounded-2xl bg-[var(--surface2)] p-3">
                    <dt className="text-xs font-bold text-[var(--dim)]">التقييم</dt>
                    <dd className="mt-0.5 font-bold">{p.ratingCount > 0 ? `${p.ratingAvg} (${p.ratingCount})` : "لا تقييم بعد"}</dd>
                  </div>
                </dl>
              </div>
            ),
          },
          {
            key: "rate", icon: "star", label: "قيّم المنتج",
            badge: p.ratingCount > 0 ? `${p.ratingAvg} من ٥ · ${p.ratingCount} تقييم` : "كن أول من يقيّم",
            content: (
              <StarRating targetType="product" targetId={p.id}
                summary={ratingOf(socialProps.social?.ratings ?? store.ratings, "product", p.id)}
                me={me} token={token} notify={notify} openAuth={openAuth}
                reviews={(socialProps.social?.reviews ?? []).filter((r) => r.targetType === "product" && r.targetId === p.id)} />
            ),
          },
          {
            key: "comments", icon: "chat", label: "التعليقات",
            badge: `${(socialProps.social?.comments ?? []).filter((c) => c.targetType === "product" && c.targetId === p.id && !c.hidden).length} تعليق`,
            content: <CommentsSection {...socialProps} targetType="product" targetId={p.id} />,
          },
          ...(related.length ? [{
            key: "similar", icon: "sofa", label: "منتجات مشابهة",
            badge: `${related.length} منتج من نفس القسم`,
            content: (
              <div className="grid grid-cols-3 gap-2 sm:gap-5 lg:grid-cols-4">
                {related.map((r, i) => (
                  <ProductCard key={r.id} p={r} categoryName={catName(r.categoryId)} whatsapp={whatsapp} rating={ratingOf(store.ratings, "product", r.id)} storeOpts={waStoreOpts(store)}
                    isFav={store.favoriteIds.includes(r.id)}
                    photoFeed={related.map((x) => productPhotoItem(x, {
                      storeName: store.settings.storeName ?? "العربي للمفروشات", whatsapp,
                      categoryName: catName(x.categoryId), rating: ratingOf(store.ratings, "product", x.id),
                      storeOpts: waStoreOpts(store), onOpenDetail: () => go({ kind: "product", id: x.id }),
                    })).filter((x): x is PhotoItem => !!x)}
                    photoIndex={i}
                    onOpen={() => go({ kind: "product", id: r.id })} onFav={() => toggleFav(r.id)} />
                ))}
              </div>
            ),
          }] : []),
        ]} />
      </div>
    </div>
  );
}


function AccountView({ store, token, notify, logout, go, social, whatsapp }: {
  store: Store; token: string; notify: (m: string) => void; logout: () => void; go: (v: View) => void;
  social: Social | undefined; whatsapp: string;
}) {
  const [cardOrder, setCardOrder] = useState<OrderCardData | null>(null);
  const refresh = useSocialRefresh();
  const avatarRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const me = store.me;
  const [name, setName] = useState(me?.name ?? "");
  const [phone, setPhone] = useState(me?.phone ?? "");
  const [region, setRegion] = useState(me?.region ?? "");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  if (!me) return null;

  const profileMut = useMutation({
    mutationFn: () => api.updateProfile({ token, name, phone, region }),
    onSuccess: () => { notify("تم حفظ ملفك الشخصي"); void queryClient.invalidateQueries({ queryKey: ["storefront"] }); },
    onError: (e) => setError(e instanceof Error ? e.message : "تعذر الحفظ"),
  });
  const passMut = useMutation({
    mutationFn: () => api.changePassword({ token, current, next }),
    onSuccess: () => { setCurrent(""); setNext(""); notify("تم تغيير كلمة المرور بنجاح"); },
    onError: (e) => setError(e instanceof Error ? e.message : "تعذر تغيير كلمة المرور"),
  });

  return (
    <div className={pageNarrowCls}>
      <div className="rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface)] p-5 text-center shadow-sm sm:p-6">
        <div className="relative mx-auto w-fit">
          {me.avatarUrl ? (
            <img src={me.avatarUrl} alt={me.name} className="h-20 w-20 rounded-full border-2 border-[var(--gold)] object-cover" />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-[var(--gold)] bg-[var(--walnut)] font-display text-4xl font-bold text-[#D9B36A]">
              {me.name.trim().charAt(0) || "ع"}
            </div>
          )}
          <button type="button" aria-label="تغيير صورتك الشخصية" onClick={() => avatarRef.current?.click()}
            className="absolute -bottom-1 -end-1 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] shadow ring-2 ring-[var(--bg)]">
            <Icon name="camera" size={15} />
          </button>
          <input ref={avatarRef} type="file" accept="image/*" className="hidden" aria-label="رفع صورة شخصية"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                const up = await fileToUpload(file);
                await api.uploadAvatar({ token, dataBase64: up.dataBase64, mimeType: up.mimeType });
                refresh();
                notify("تم تحديث صورتك الشخصية");
              } catch (e2) { notify(e2 instanceof Error ? e2.message : "تعذر رفع الصورة"); }
            }} />
        </div>
        <h1 className="mt-3 font-display text-3xl font-bold">{me.name}</h1>
        <p className="mt-1 text-sm text-[var(--dim)]" dir="ltr">{me.identifier}</p>
        <p className="mt-0.5 text-sm text-[var(--dim)]">
          عضو منذ {new Date(me.createdAt).toLocaleDateString("ar", { year: "numeric", month: "long", day: "numeric" })}
          {me.region ? <> · <span className="inline-flex items-center gap-1 font-semibold"><Icon name="pin" size={13} /> {me.region}</span></> : null}
        </p>
        <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-bold ${me.role === "admin" ? "bg-[var(--walnut)] text-[#D9B36A]" : "bg-[var(--surface2)] text-[var(--accent-strong)]"}`}>
          <Icon name={me.role === "admin" ? "crown" : "user"} size={15} />
          {me.role === "admin" ? "مدير — كل الصلاحيات" : "مستخدم مسجّل — تعليق وتقييم ومفضلة وطلبات"}
        </span>
        {me.role === "admin" ? (
          <button type="button" aria-label="الإدارة — مؤشرات ورسوم المحل وكل الصلاحيات"
            className={`${goldBtn} mt-5 w-full !min-h-[60px] text-lg`}
            onClick={() => go({ kind: "admin" })}>
            <Icon name="shield" size={24} /> الإدارة
            <span className="text-sm font-semibold opacity-80">مؤشرات ورسوم المحل وكل الصلاحيات</span>
          </button>
        ) : null}
        <div className="mt-3 flex flex-wrap justify-center gap-3">
          <button type="button" className={ghostBtn} onClick={() => go({ kind: "favorites" })}>
            <span className={store.favoriteIds.length ? "text-[#e11d48]" : ""}><Icon name="heart" size={18} filled={store.favoriteIds.length > 0} /></span> مفضلتي ({store.favoriteIds.length})
          </button>
          {/* صاحب الحساب متابع دائمًا — شارة حالة فقط، بلا إلغاء متابعة */}
          <span role="status" className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-6 py-3 font-semibold text-[var(--text)]">
            <span className="text-[#e11d48]"><Icon name="heart" size={18} filled /></span> تتابع المحل ✓
          </span>
          <button type="button" className={ghostBtn} onClick={() => go({ kind: "notifications" })}>
            <Icon name="inbox" size={18} /> إشعاراتي{social?.unread ? ` (${social.unread})` : ""}
          </button>
          <button type="button" className={ghostBtn} onClick={logout}>
            <Icon name="logout" size={18} /> تسجيل الخروج
          </button>
        </div>
      </div>

      <div className="mt-6">
        <PushNotifyCard token={token} notify={notify} isAdmin={me.role === "admin"} />
      </div>

      {error ? <p role="alert" className="mt-4 rounded-xl bg-[var(--danger)]/10 px-4 py-3 text-sm font-semibold text-[var(--danger)]">{error}</p> : null}

      {/* أزرار ورموز: اضغط أي زر فيظهر قسمه */}
      <div className="mt-6">
        <IconAccordion cols={3} items={[
          {
            key: "orders", icon: "bag", label: "طلباتي",
            badge: store.myOrders.length ? `${store.myOrders.length} طلب` : "لا طلبات بعد",
            content: store.myOrders.length === 0 ? (
              <p className="leading-relaxed text-[var(--dim)]">
                لا طلبات بعد — اطلب منتجًا أو احجز زيارة أو احسب ستائرك وستظهر بطاقة طلبك الفاخرة هنا برقمها.
              </p>
            ) : (
              <div className="space-y-3">
                {store.myOrders.map((o) => (
                  <button key={o.id} type="button" onClick={() => setCardOrder(o)}
                    aria-label={`عرض بطاقة طلب ${o.orderNumber}`}
                    className="flex w-full items-center gap-3 rounded-3xl bg-[var(--walnut)] p-4 text-start text-[#FAF3E7] ring-1 ring-[#B98A3E] transition active:scale-[.99]">
                    <img src={logoImg} alt="" className="h-14 w-14 shrink-0 rounded-full bg-white object-cover shadow-md ring-2 ring-[#B98A3E]" />
                    <span className="min-w-0 flex-1">
                      <span dir="ltr" className="block font-display text-xl font-bold tracking-widest text-[#D9B36A]">{o.orderNumber}</span>
                      <span className="block truncate font-semibold">{o.title}</span>
                      <span className="block text-sm text-[#CBB59A]">{orderDateLabel(o.createdAt)}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-[#B98A3E]/25 px-3 py-1 text-xs font-bold text-[#D9B36A] ring-1 ring-[#B98A3E]/60">
                      {ORDER_STATUS_LABELS[o.status]}
                    </span>
                  </button>
                ))}
              </div>
            ),
          },
          {
            key: "profile", icon: "user", label: "بياناتي", badge: "الاسم والهاتف والمنطقة",
            content: (
              <form className="space-y-4"
                onSubmit={(e) => { e.preventDefault(); setError(""); if (name.trim().length < 2) { setError("اكتب اسمك"); return; } profileMut.mutate(); }}>
                <Field label="الاسم الكامل">
                  <input {...FIELDS.updateProfile.name} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                </Field>
                <Field label="رقم الهاتف">
                  <input {...FIELDS.updateProfile.phone} className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" autoComplete="tel" inputMode="tel" />
                </Field>
                <Field label="المدينة / المنطقة (اختياري)">
                  <input {...FIELDS.updateProfile.region} className={inputCls} value={region} onChange={(e) => setRegion(e.target.value)} placeholder="مثال: صنعاء — هايل" autoComplete="address-level2" />
                </Field>
                <button type="submit" disabled={profileMut.isPending} className={`${goldBtn} w-full`}>
                  {profileMut.isPending ? "جارٍ الحفظ…" : "حفظ البيانات"}
                </button>
              </form>
            ),
          },
          {
            key: "password", icon: "shield", label: "كلمة المرور", badge: "تغيير كلمة المرور",
            content: (
              <form className="space-y-4"
                onSubmit={(e) => { e.preventDefault(); setError(""); if (next.length < 6) { setError("كلمة المرور الجديدة ٦ أحرف على الأقل"); return; } passMut.mutate(); }}>
                <Field label="كلمة المرور الحالية">
                  <PasswordInput {...FIELDS.changePassword.current} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
                </Field>
                <Field label="كلمة المرور الجديدة">
                  <PasswordInput {...FIELDS.changePassword.next} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" placeholder="٦ أحرف على الأقل" />
                </Field>
                <button type="submit" disabled={passMut.isPending} className={`${ghostBtn} w-full`}>
                  {passMut.isPending ? "جارٍ التغيير…" : "تغيير كلمة المرور"}
                </button>
              </form>
            ),
          },
        ]} />
      </div>
      {cardOrder ? (
        <OrderCardModal order={cardOrder} store={store} whatsapp={whatsapp} notify={notify}
          onClose={() => setCardOrder(null)} />
      ) : null}
    </div>
  );
}


/* ---------- social layer ---------- */

type Social = ApiResponse<typeof api, "getSocial">;
type Post = Social["posts"][number];
type CommentT = Social["comments"][number];
type ReactionKind = "like" | "love" | "wow" | "haha" | "sad";

const REACTIONS: { kind: ReactionKind; glyph: string; label: string; color: string }[] = [
  { kind: "like", glyph: "👍", label: "أعجبني", color: HEART_RED },
  { kind: "love", glyph: "❤️", label: "أحببته", color: HEART_RED },
  { kind: "wow", glyph: "😮", label: "مذهل", color: "#f5a623" },
  { kind: "haha", glyph: "😂", label: "أضحكني", color: "#f7b731" },
  { kind: "sad", glyph: "😢", label: "أحزنني", color: "#7a9cc6" },
];

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "الآن";
  if (mins < 60) return `قبل ${mins} دقيقة`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `قبل ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `قبل ${days} يوم`;
  return new Date(iso).toLocaleDateString("ar", { year: "numeric", month: "long", day: "numeric" });
}

async function fileToUpload(file: File): Promise<{ dataBase64: string; mimeType: string; preview: string }> {
  const preview = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = preview;
  });
  const max = 1400;
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const cx = canvas.getContext("2d");
  if (!cx) throw new Error("تعذر تجهيز الصورة");
  cx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return { dataBase64: dataUrl.split(",")[1] ?? "", mimeType: "image/jpeg", preview };
}

type SocialProps = {
  social: Social | undefined;
  me: Store["me"];
  token: string | null;
  notify: (m: string) => void;
  openAuth: () => void;
  categories?: Store["categories"];
};

function useSocialRefresh() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["social"] });
    void qc.invalidateQueries({ queryKey: ["storefront"] });
    void qc.invalidateQueries({ queryKey: ["admin"] });
  };
}

function Avatar({ name, url, size = 44 }: { name: string; url: string | null; size?: number }) {
  if (url) return <img src={url} alt={name} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full border border-[var(--gold)] bg-[var(--walnut)] font-display font-bold text-[#D9B36A]"
      style={{ width: size, height: size, fontSize: size * 0.45 }}>
      {name.trim().charAt(0) || "ع"}
    </span>
  );
}

function ReactionBar({ social, me, token, notify, openAuth, targetType, targetId, compact = false }:
  SocialProps & { targetType: "post" | "product" | "comment" | "offer"; targetId: number; compact?: boolean }) {
  const qc = useQueryClient();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [popKind, setPopKind] = useState<ReactionKind | null>(null);
  const rows = (social?.reactions ?? []).filter((r) => r.targetType === targetType && r.targetId === targetId);
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  const mine = rows.find((r) => r.mine);
  const mineInfo = REACTIONS.find((r) => r.kind === mine?.kind);

  function pick(kind: ReactionKind) {
    if (!me) { openAuth(); notify("سجّل الدخول للتفاعل مع المنشورات والمنتجات"); return; }
    setPopKind(kind);
    setPickerOpen(false);
    void doReact(qc, token, notify, targetType, targetId, kind);
  }

  return (
    <div className="relative flex items-center gap-2">
      <button type="button" aria-label={mineInfo ? `تفاعلك: ${mineInfo.label} — اضغط للتغيير` : "تفاعل"}
        onClick={() => (me ? setPickerOpen((v) => !v) : pick("like"))}
        className={`inline-flex items-center gap-1 rounded-full font-bold transition active:scale-95 ${compact ? "min-h-11 min-w-11 justify-center px-2.5 py-1.5 text-sm" : "min-h-11 px-4 py-2"} ${mine ? "bg-[var(--surface2)]" : "bg-[var(--surface2)]/60 text-[var(--dim)]"}`}
        style={mineInfo ? { color: mineInfo.color } : undefined}>
        <span className={popKind && mine?.kind === popKind ? "pop inline-block" : "inline-block"} style={{ fontSize: compact ? 17 : 19 }}>
          {mineInfo ? mineInfo.glyph : "👍"}
        </span>
        {compact ? (total > 0 ? <span>{total}</span> : null) : (mineInfo ? mineInfo.label : "أعجبني")}
      </button>
      {total > 0 && !compact ? (
        <span className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--dim)]" aria-label={`${total} تفاعل`}>
          <span className="flex -space-x-1.5" dir="ltr">
            {rows.slice(0, 3).map((r) => (
              <span key={r.kind} className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--surface)] text-[11px] shadow ring-1 ring-[var(--border)]">
                {REACTIONS.find((x) => x.kind === r.kind)?.glyph}
              </span>
            ))}
          </span>
          {total}
        </span>
      ) : null}
      {pickerOpen ? (
        <div className="floatup absolute bottom-full start-0 z-30 mb-2 flex gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-2xl" role="group" aria-label="اختر تفاعلك">
          {REACTIONS.map((r, i) => (
            <button key={r.kind} type="button" onClick={() => pick(r.kind)} aria-label={r.label} title={r.label}
              className="pop flex h-12 w-12 items-center justify-center rounded-full text-2xl transition hover:scale-125 hover:bg-[var(--surface2)]"
              style={{ animationDelay: `${i * 0.05}s` }}>
              {r.glyph}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function CommentItem({ comment, replies, depth, ...props }:
  SocialProps & { comment: CommentT; replies: CommentT[]; depth: number }) {
  const refresh = useSocialRefresh();
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [replyError, setReplyError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isAdmin = props.me?.role === "admin";
  const isMine = props.me?.id === comment.author.id;

  const qc = useQueryClient();
  const [replyBusy, setReplyBusy] = useState(false);
  async function submitReply() {
    if (replyBusy || !props.token || !props.me) return;
    const body = replyText.trim();
    const tempId = -Date.now();
    setReplyBusy(true);
    optimisticComment(qc, {
      id: tempId, targetType: comment.targetType, targetId: comment.targetId,
      parentId: comment.id, body, hidden: false, createdAt: new Date().toISOString(),
      author: { id: props.me.id, name: props.me.name, role: props.me.role, avatarUrl: props.me.avatarUrl },
    });
    setReplyText(""); setReplyOpen(false);
    try {
      const res = await api.addComment({
        token: props.token, targetType: comment.targetType, targetId: comment.targetId,
        parentId: comment.id, body,
      });
      settleComment(qc, tempId, res.comment);
      props.notify("تم نشر ردك");
    } catch (e) {
      settleComment(qc, tempId, null);
      setReplyText(body); setReplyOpen(true);
      props.notify(e instanceof Error ? e.message : "تعذر نشر الرد");
    } finally { setReplyBusy(false); }
  }
  const deleteMut = useMutation({
    mutationFn: () => api.deleteComment({ token: props.token ?? "", id: comment.id }),
    onSuccess: () => { refresh(); props.notify("تم حذف التعليق"); },
    onError: (e) => props.notify(e instanceof Error ? e.message : "تعذر الحذف"),
  });
  const hideMut = useMutation({
    mutationFn: () => api.setCommentHidden({ token: props.token ?? "", id: comment.id, hidden: !comment.hidden }),
    onSuccess: () => { refresh(); props.notify(comment.hidden ? "تم إظهار التعليق" : "تم إخفاء التعليق عن الزوار"); },
    onError: (e) => props.notify(e instanceof Error ? e.message : "تعذر التنفيذ"),
  });

  return (
    <div className={depth > 0 ? "ms-6 mt-3 sm:ms-10" : "mt-4"}>
      <div className="flex gap-2.5">
        <Avatar name={comment.author.name} url={comment.author.avatarUrl} size={depth > 0 ? 34 : 40} />
        <div className="min-w-0 flex-1">
          <div className={`rounded-2xl px-4 py-2.5 ${comment.hidden ? "border border-dashed border-[var(--danger)] bg-[var(--danger)]/5" : "bg-[var(--surface2)]/70"}`}>
            <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
              {comment.author.name}
              {comment.author.role === "admin" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--walnut)] px-2 py-0.5 text-[11px] text-[#D9B36A]">
                  <Icon name="crown" size={11} /> إدارة المحل
                </span>
              ) : null}
              {comment.hidden ? <span className="rounded-full bg-[var(--danger)] px-2 py-0.5 text-[11px] text-white">مخفي</span> : null}
            </p>
            <p className="mt-0.5 whitespace-pre-wrap break-words leading-relaxed">{comment.body}</p>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-semibold text-[var(--dim)]">
            <span>{timeAgo(comment.createdAt)}</span>
            <ReactionBar {...props} targetType="comment" targetId={comment.id} compact />
            {depth === 0 ? (
              <button type="button" className="inline-flex min-h-9 items-center px-1 py-1 hover:text-[var(--accent-strong)]"
                onClick={() => (props.me ? setReplyOpen((v) => !v) : props.openAuth())}>
                رد
              </button>
            ) : null}
            {isAdmin ? (
              <button type="button" className="inline-flex min-h-9 items-center px-1 py-1 hover:text-[var(--accent-strong)]" onClick={() => hideMut.mutate()}>
                {comment.hidden ? "إظهار" : "إخفاء"}
              </button>
            ) : null}
            {isAdmin || isMine ? (
              confirmDelete ? (
                <span className="inline-flex items-center gap-2">
                  <span className="font-bold text-[var(--danger)]">حذف التعليق نهائيًا؟</span>
                  <button type="button" className="inline-flex min-h-9 items-center rounded-full bg-[var(--danger)] px-3 py-1 font-bold text-white"
                    disabled={deleteMut.isPending} onClick={() => deleteMut.mutate()}>نعم، احذف</button>
                  <button type="button" className="inline-flex min-h-9 items-center px-1 py-1" onClick={() => setConfirmDelete(false)}>تراجع</button>
                </span>
              ) : (
                <button type="button" className="inline-flex min-h-9 items-center px-1 py-1 text-[var(--danger)]" onClick={() => setConfirmDelete(true)}>
                  حذف
                </button>
              )
            ) : null}
          </div>
          {replyOpen ? (
            <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => {
              e.preventDefault();
              if (!replyText.trim()) { setReplyError("اكتب ردك أولًا"); return; }
              setReplyError("");
              void submitReply();
            }}>
              <label className="min-w-0 flex-1">
                <span className="sr-only">اكتب ردك على {comment.author.name}</span>
                <CommentTextarea value={replyText} onChange={setReplyText}
                  placeholder={`رد على ${comment.author.name}…`} autoFocus />
              </label>
              <button type="submit" disabled={replyBusy} className="btn-gold px-5">
                نشر
              </button>
              {replyError ? <p role="alert" className="w-full text-sm font-semibold text-[var(--danger)]">{replyError}</p> : null}
            </form>
          ) : null}
        </div>
      </div>
      {replies.map((r) => (
        <CommentItem key={r.id} comment={r} replies={[]} depth={1} {...props} />
      ))}
    </div>
  );
}

/* حقل كتابة التعليق: منطقة نص تنمو مع الأسطر، وزر الإدخال ينزل
   سطرًا جديدًا ولا يرسل أبدًا — الإرسال بزر «نشر» فقط */
function CommentTextarea({ value, onChange, placeholder, autoFocus = false }: {
  value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [value]);
  return (
    <textarea {...FIELDS.addComment.body} ref={ref} rows={1} enterKeyHint="enter"
      className="max-h-[132px] min-h-[48px] w-full resize-none overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-base leading-relaxed text-[var(--text)] placeholder:text-[var(--dim)]"
      value={value} onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder} autoFocus={autoFocus} />
  );
}

/* نموذج كتابة تعليق جديد — يُستخدم مثبّتًا أسفل ورقة التعليقات
   وداخل صفحات المنتج والمنشور */
function CommentComposer({ targetType, targetId, ...props }:
  SocialProps & { targetType: "post" | "product" | "offer"; targetId: number }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [textError, setTextError] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  async function submitComment() {
    if (addBusy || !props.token || !props.me) return;
    const body = text.trim();
    const tempId = -Date.now();
    setAddBusy(true);
    optimisticComment(qc, {
      id: tempId, targetType, targetId, parentId: null, body, hidden: false,
      createdAt: new Date().toISOString(),
      author: { id: props.me.id, name: props.me.name, role: props.me.role, avatarUrl: props.me.avatarUrl },
    });
    setText("");
    try {
      const res = await api.addComment({ token: props.token, targetType, targetId, parentId: null, body });
      settleComment(qc, tempId, res.comment);
      props.notify("تم نشر تعليقك");
    } catch (e) {
      settleComment(qc, tempId, null);
      setText(body);
      props.notify(e instanceof Error ? e.message : "تعذر نشر التعليق");
    } finally { setAddBusy(false); }
  }
  return (
    <form className="flex items-end gap-2" onSubmit={(e) => {
      e.preventDefault();
      if (!text.trim()) { setTextError("اكتب تعليقك أولًا"); return; }
      setTextError("");
      void submitComment();
    }}>
      <Avatar name={props.me?.name ?? ""} url={props.me?.avatarUrl ?? null} size={38} />
      <label className="min-w-0 flex-1">
        <span className="sr-only">اكتب تعليقك</span>
        <CommentTextarea value={text} onChange={setText} placeholder="اكتب تعليقك…" />
        {textError ? <span role="alert" className="mt-1 block text-sm font-semibold text-[var(--danger)]">{textError}</span> : null}
      </label>
      <button type="submit" disabled={addBusy}
        className="btn-gold shrink-0 px-5" aria-label="نشر التعليق">
        نشر
      </button>
    </form>
  );
}

function CommentsList({ targetType, targetId, ...props }:
  SocialProps & { targetType: "post" | "product" | "offer"; targetId: number }) {
  const all = (props.social?.comments ?? []).filter((c) => c.targetType === targetType && c.targetId === targetId);
  const topLevel = all.filter((c) => c.parentId == null);
  const repliesOf = (id: number) => all.filter((c) => c.parentId === id);
  return (
    <div>
      {topLevel.length === 0 ? (
        <p className="py-3 text-center text-sm text-[var(--dim)]">لا تعليقات بعد — كن أول من يعلّق</p>
      ) : (
        topLevel.map((c) => (
          <CommentItem key={c.id} comment={c} replies={repliesOf(c.id)} depth={0} {...props} />
        ))
      )}
    </div>
  );
}

function CommentsSection({ targetType, targetId, ...props }:
  SocialProps & { targetType: "post" | "product" | "offer"; targetId: number }) {
  return (
    <div>
      <CommentsList {...props} targetType={targetType} targetId={targetId} />
      <div className="mt-4">
        <CommentComposer {...props} targetType={targetType} targetId={targetId} />
      </div>
    </div>
  );
}

/* صف أيقونات صغير جدًا أسفل مربّع الخلاصة: قلب أحمر بعدّاده، تعليق
   بعدّاده يفتح العارض الغامر (أو التعليقات للنصي)، مشاركة، وواتساب —
   كلها تعمل، وباقي التفاعل داخل العارض كما طلب صاحب المحل */
function TinyCardActions({ socialProps, targetType, targetId, commentCount, onComments, shareText, whatsappHref, dark = false }: {
  socialProps: SocialProps;
  targetType: "post" | "offer"; targetId: number;
  commentCount: number; onComments: () => void;
  shareText: string; whatsappHref: string; dark?: boolean;
}) {
  const qc = useQueryClient();
  const rows = (socialProps.social?.reactions ?? [])
    .filter((r) => r.targetType === targetType && r.targetId === targetId);
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  const mine = rows.find((r) => r.mine);
  const btn = `inline-flex h-9 min-h-9 min-w-[26px] shrink-0 items-center justify-center gap-0.5 rounded-full px-0.5 text-[11px] sm:h-10 sm:min-h-10 sm:min-w-10 sm:gap-1 sm:px-1.5 sm:text-[12.5px] font-bold transition active:scale-90 ${
    dark ? "text-[#F0E2C8] hover:bg-white/10" : "text-[var(--dim)] hover:bg-[var(--surface2)]"}`;
  async function share() {
    const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
    if (nav.share) { try { await nav.share({ text: shareText }); return; } catch { /* fall through */ } }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener");
  }
  return (
    <div className="flex items-center justify-between">
      <button type="button" aria-label={mine ? "إلغاء الإعجاب" : "أعجبني"}
        aria-pressed={!!mine}
        onClick={() => {
          if (!socialProps.me) { socialProps.openAuth(); socialProps.notify("سجّل الدخول للتفاعل"); return; }
          void doReact(qc, socialProps.token, socialProps.notify, targetType, targetId, mine?.kind ?? "love");
        }}
        className={`${btn} ${mine ? "!text-[#e11d48]" : ""}`}>
        <span className={mine ? "pop inline-flex" : "inline-flex"}>
          <Icon name="heart" size={18} filled={!!mine} />
        </span>
        {total > 0 ? total : null}
      </button>
      <button type="button" onClick={onComments}
        aria-label={`التعليقات (${commentCount})`} className={btn}>
        <Icon name="chat" size={18} />{commentCount > 0 ? commentCount : null}
      </button>
      <button type="button" onClick={() => void share()} aria-label="مشاركة" className={btn}>
        <Icon name="share" size={17} />
      </button>
      <a href={whatsappHref} target="_blank" rel="noreferrer" aria-label="استفسر عبر واتساب"
        className="inline-flex h-7 min-h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#128c4b]/90 sm:h-10 sm:min-h-10 sm:w-10 text-white shadow transition active:scale-90">
        <Icon name="whats" size={17} />
      </a>
    </div>
  );
}

function PostCard({ post, storeName, whatsapp, defaultOpenComments = false, ...props }:
  SocialProps & { post: Post; storeName: string; whatsapp: string; defaultOpenComments?: boolean }) {
  const markSeenOnOpen = useMarkSeenOnOpen("post", post.id, post.isNewForMe, props.token);
  const refresh = useSocialRefresh();
  const [commentsOpen, setCommentsOpen] = useState(defaultOpenComments);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(post.text);
  const [editPrice, setEditPrice] = useState(post.price == null ? "" : String(post.price));
  const [editCurrency, setEditCurrency] = useState(post.currency);
  const [editShowPrice, setEditShowPrice] = useState(post.showPrice);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editUpload, setEditUpload] = useState<{ dataBase64: string; mimeType: string; preview: string } | null>(null);
  const [editVideo, setEditVideo] = useState<{ dataBase64: string; mimeType: string; preview: string; name: string } | null>(null);
  const [editAsset, setEditAsset] = useState<string | null>(post.imageAsset);
  const [editImageKey, setEditImageKey] = useState<string | null>(post.imageBlobKey);
  const [editVideoKey, setEditVideoKey] = useState<string | null>(post.videoBlobKey);
  const [editPinned, setEditPinned] = useState(post.pinned);
  const [editCategoryId, setEditCategoryId] = useState<number | null>(post.categoryId);
  const [editBusy, setEditBusy] = useState(false);
  const isAdmin = props.me?.role === "admin";
  const img = post.imageUrl ?? (post.imageAsset ? ASSETS[post.imageAsset] : null);
  const openPhoto = usePhotoViewer();
  const openReels = useReels();
  const hasVideo = !!post.videoUrl && !editing;
  const hasImage = !!img && !editing;
  function openPostPhoto() {
    const items = (props.social?.posts ?? [])
      .map((x) => postPhotoItem(x, storeName, whatsapp))
      .filter((x): x is PhotoItem => !!x);
    const fallback = postPhotoItem(post, storeName, whatsapp);
    if (!fallback) return;
    const idx = items.findIndex((i) => i.key === `post-${post.id}`);
    openPhoto(idx >= 0 ? items : [fallback], Math.max(0, idx));
  }
  function openPostReels() {
    const toReel = (p: Post): ReelItem => ({
      key: `post-${p.id}`, src: p.videoUrl ?? "",
      title: p.text.slice(0, 80) || "فيديو منشور المحل",
      caption: p.text || undefined,
      priceText: shownPrice(p.price, p.currency, p.showPrice),
      storeName, targetType: "post", targetId: p.id,
      shareText: waPost(p.text, { storeName, postId: p.id, contact: whatsapp, price: shownPrice(p.price, p.currency, p.showPrice) }),
      whatsappHref: waLink(whatsapp, waPost(p.text, { storeName, postId: p.id, price: shownPrice(p.price, p.currency, p.showPrice), contact: whatsapp })),
    });
    const items = (props.social?.posts ?? []).filter((p) => p.videoUrl && !p.hidden).map(toReel);
    const idx = items.findIndex((i) => i.key === `post-${post.id}`);
    openReels(idx >= 0 ? items : [toReel(post)], Math.max(0, idx));
  }
  const commentCount = (props.social?.comments ?? [])
    .filter((c) => c.targetType === "post" && c.targetId === post.id).length;

  const flagsMut = useMutation({
    mutationFn: (args: { pinned?: boolean; hidden?: boolean }) =>
      api.setPostFlags({ token: props.token ?? "", id: post.id, ...args }),
    onSuccess: () => { refresh(); setMenuOpen(false); },
    onError: (e) => props.notify(e instanceof Error ? e.message : "تعذر التنفيذ"),
  });
  const deleteMut = useMutation({
    mutationFn: () => api.deletePost({ token: props.token ?? "", id: post.id }),
    onSuccess: () => { refresh(); props.notify("تم حذف المنشور"); },
    onError: (e) => props.notify(e instanceof Error ? e.message : "تعذر الحذف"),
  });
  async function saveEdit() {
    if (!editText.trim() && !editUpload && !editAsset && !editImageKey && !editVideo && !editVideoKey) {
      props.notify("اكتب نص المنشور أو أبقِ صورة أو فيديو"); return;
    }
    setEditBusy(true);
    try {
      let imageBlobKey = editImageKey;
      if (editUpload) {
        const res = await api.uploadImage({ token: props.token ?? "", dataBase64: editUpload.dataBase64, mimeType: editUpload.mimeType });
        imageBlobKey = res.key;
      }
      let videoBlobKey = editVideoKey;
      if (editVideo) {
        const vres = await api.uploadVideo({ token: props.token ?? "", dataBase64: editVideo.dataBase64, mimeType: editVideo.mimeType });
        videoBlobKey = vres.key;
      }
      await api.savePost({
        token: props.token ?? "", id: post.id, text: editText, categoryId: editCategoryId,
        imageAsset: editUpload || imageBlobKey ? null : editAsset, imageBlobKey, videoBlobKey, pinned: editPinned,
        price: editPrice.trim() === "" || Number(editPrice) <= 0 ? null : Math.round(Number(editPrice)),
        currency: editCurrency, showPrice: editShowPrice,
      });
      refresh(); setEditing(false); props.notify("تم حفظ تعديل المنشور");
    } catch (e) {
      props.notify(e instanceof Error ? e.message : "تعذر الحفظ");
    } finally { setEditBusy(false); }
  }
  function startEdit() {
    setEditText(post.text);
    setEditPrice(post.price == null ? "" : String(post.price));
    setEditCurrency(post.currency); setEditShowPrice(post.showPrice);
    setEditUpload(null); setEditVideo(null);
    setEditAsset(post.imageAsset); setEditImageKey(post.imageBlobKey); setEditVideoKey(post.videoBlobKey);
    setEditPinned(post.pinned); setEditCategoryId(post.categoryId); setEditing(true); setMenuOpen(false);
  }

  const categoryName = post.categoryId != null
    ? props.categories?.find((c) => c.id === post.categoryId)?.name : undefined;
  const priceLabel = shownPrice(post.price, post.currency, post.showPrice);
  const ratingSummary = ratingOf(props.social?.ratings, "post", post.id);
  const adminMenu = isAdmin ? (
    <>
      <button type="button" aria-label="خيارات المنشور" aria-expanded={menuOpen}
        onClick={() => setMenuOpen((v) => !v)}
        className="absolute end-1.5 top-1.5 z-20 flex h-8 min-h-8 w-8 sm:end-2 sm:top-2 sm:h-10 sm:min-h-10 sm:w-10 items-center justify-center rounded-full bg-[var(--walnut)]/85 text-lg font-bold leading-none text-[#D9B36A] ring-1 ring-[#B98A3E]/50 backdrop-blur transition active:scale-90">
        ⋯
      </button>
      {menuOpen ? (
        <div className="floatup absolute end-2 top-[52px] z-30 w-52 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-2xl">
          {[
            [post.pinned ? "إلغاء التثبيت" : "تثبيت في الأعلى", () => flagsMut.mutate({ pinned: !post.pinned })],
            ["تعديل المنشور (النص والوسائط والسعر)", startEdit],
            [post.hidden ? "إظهار للزوار" : "إخفاء عن الزوار", () => flagsMut.mutate({ hidden: !post.hidden })],
            ["حذف المنشور", () => { setConfirmDelete(true); setMenuOpen(false); }],
          ].map(([label, action]) => (
            <button key={label as string} type="button" onClick={action as () => void}
              className={`block min-h-11 w-full px-4 py-2.5 text-start text-[15px] font-semibold hover:bg-[var(--surface2)] ${label === "حذف المنشور" ? "text-[var(--danger)]" : ""}`}>
              {label as string}
            </button>
          ))}
        </div>
      ) : null}
    </>
  ) : null;

  /* مربّع مدمج في شبكة عمودين على الجوال: وسائط قصيرة (4:3 على الجوال
     كالمنتجات، مربّعة من الشاشات الأكبر) واحدة فقط
     — فيديو أو صورة لا الاثنان — ثم سطر وصف وسطر بيانات وأيقونات صغيرة.
     الضغط على الوسائط يفتح العارض الغامر وكل التفاعل داخله. التعديل
     والتعليقات النصية يوسّعان المربّع لعمودين حتى لا يضيقا */
  return (
    <article id={`post-${post.id}`} onClickCapture={markSeenOnOpen}
      className={`relative flex h-full flex-col rounded-2xl border sm:rounded-[20px] bg-[var(--surface)] shadow-sm ${editing || (commentsOpen && !hasVideo && !hasImage) ? "col-span-2" : ""} ${menuOpen ? "z-40 overflow-visible" : "overflow-hidden"} ${post.hidden ? "border-dashed border-[var(--danger)] opacity-90" : "border-[var(--border)]"}`}>
      {editing ? (
        <div className="flex items-center gap-2 px-3.5 pb-2 pt-3">
          <Avatar name={post.author.name} url={post.author.avatarUrl} size={30} />
          <p className="min-w-0 flex-1 truncate text-sm font-bold">
            {storeName} <span className="font-semibold text-[var(--dim)]">· {timeAgo(post.createdAt)}</span>
          </p>
          {post.isNewForMe ? <NewBadge /> : null}
        </div>
      ) : hasVideo && post.videoUrl ? (
        <div className="relative">
          <VideoThumb compact src={post.videoUrl} title={post.text.slice(0, 80) || "فيديو منشور المحل"}
            onOpen={openPostReels} className="aspect-[4/3] sm:aspect-square" price={priceLabel} />
          {post.isNewForMe ? <span className="absolute start-1.5 top-8 z-10 sm:start-2.5 sm:top-9"><NewBadge /></span> : null}
          {adminMenu}
        </div>
      ) : hasImage && img ? (
        <div className="relative">
          <ImageThumb compact src={img} alt={post.text.slice(0, 80) || "صورة منشور المحل"}
            title={post.text.slice(0, 80) || "منشور المحل"}
            onOpen={openPostPhoto} className="aspect-[4/3] sm:aspect-square" price={priceLabel} />
          {post.isNewForMe ? <span className="absolute start-1.5 top-8 z-10 sm:start-2.5 sm:top-9"><NewBadge /></span> : null}
          {adminMenu}
        </div>
      ) : (
        <div className="pattern-bg relative flex-1 bg-[var(--surface2)]/60 px-2 pb-1 pt-2 sm:px-3 sm:pt-3">
          <p className="mb-1.5 flex flex-wrap items-center gap-1.5 pe-11">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--walnut)] px-2 py-0.5 text-[10.5px] font-bold text-[#D9B36A]">
              <Icon name="crown" size={11} /> صفحة المحل
            </span>
            {post.isNewForMe ? <NewBadge /> : null}
          </p>
          <p className="line-clamp-5 whitespace-pre-wrap break-words text-[12px] sm:text-[14px] font-semibold leading-relaxed">{post.text}</p>
          {priceLabel ? (
            <span className="mt-2 inline-block max-w-full truncate rounded-full bg-[var(--walnut)] px-2.5 py-0.5 text-[12.5px] font-bold text-[#D9B36A]">
              {priceLabel}
            </span>
          ) : null}
          {adminMenu}
        </div>
      )}

      {editing ? (
        <div className="px-4 pb-4 sm:px-5">
          <label>
            <span className="sr-only">نص المنشور</span>
            <textarea {...FIELDS.savePost.text} className={inputCls} rows={4} value={editText} onChange={(e) => setEditText(e.target.value)} />
          </label>
          <div className="mt-3 space-y-3">
            <p className="font-bold">صورة المنشور وفيديوه</p>
            {editVideo || editVideoKey ? (
              <div className="relative">
                {editVideo ? <video src={editVideo.preview} controls playsInline className="max-h-56 w-full rounded-2xl bg-black" aria-label="معاينة فيديو المنشور" />
                  : post.videoUrl ? <VideoPlayer src={post.videoUrl} title="فيديو المنشور الحالي" /> : null}
                <button type="button" className="mt-1.5 inline-flex min-h-11 items-center font-bold text-[var(--danger)]"
                  onClick={() => { setEditVideo(null); setEditVideoKey(null); }}>حذف الفيديو من المنشور</button>
              </div>
            ) : null}
            {editUpload || editAsset || editImageKey ? (
              <div className="relative">
                <img src={editUpload?.preview ?? (editAsset ? ASSETS[editAsset] : img ?? "")} alt="صورة المنشور الحالية" className="max-h-56 w-full rounded-2xl object-cover" />
                <button type="button" className="mt-1.5 inline-flex min-h-11 items-center font-bold text-[var(--danger)]"
                  onClick={() => { setEditUpload(null); setEditAsset(null); setEditImageKey(null); }}>حذف الصورة من المنشور</button>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <label className={`${ghostBtn} cursor-pointer px-4`}>
                <Icon name="camera" size={18} /> {editUpload || editAsset || editImageKey ? "استبدال الصورة" : "إضافة صورة"}
                <input type="file" accept="image/*" className="hidden" aria-label="رفع صورة جديدة للمنشور"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]; e.target.value = "";
                    if (!file) return;
                    try { setEditUpload(await fileToUpload(file)); setEditAsset(null); setEditImageKey(null); }
                    catch { props.notify("تعذر قراءة الصورة"); }
                  }} />
              </label>
              <label className={`${ghostBtn} cursor-pointer px-4`}>
                <Icon name="video" size={18} /> {editVideo || editVideoKey ? "استبدال الفيديو" : "إضافة فيديو"}
                <input type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" aria-label="رفع فيديو جديد للمنشور"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]; e.target.value = "";
                    if (!file) return;
                    try { setEditVideo(await fileToVideoUpload(file)); setEditVideoKey(null); }
                    catch (err2) { props.notify(err2 instanceof Error ? err2.message : "تعذر قراءة الفيديو"); }
                  }} />
              </label>
              <label className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[var(--dim)]">أو صورة جاهزة:</span>
                <select className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-semibold"
                  value={editAsset ?? ""} aria-label="صورة جاهزة للمنشور"
                  onChange={(e) => { setEditAsset(e.target.value || null); setEditUpload(null); setEditImageKey(null); }}>
                  <option value="">بدون</option>
                  {Object.entries(ASSET_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
                <input type="checkbox" checked={editPinned} aria-label="تثبيت المنشور بالأعلى" onChange={(e) => setEditPinned(e.target.checked)} className="h-6 w-6 shrink-0 accent-[#A87C36]" />
                تثبيت بالأعلى
              </label>
              <label className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[var(--dim)]">قسم المنشور:</span>
                <select className="min-h-11 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-semibold"
                  value={editCategoryId ?? ""} aria-label="قسم المنشور"
                  onChange={(e) => setEditCategoryId(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">بدون قسم</option>
                  {(props.categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            </div>
          </div>
          <div className="mt-3">
            <PriceFields price={editPrice} currency={editCurrency} showPrice={editShowPrice}
              onChange={(patch) => {
                if (patch.price !== undefined) setEditPrice(patch.price);
                if (patch.currency !== undefined) setEditCurrency(patch.currency);
                if (patch.showPrice !== undefined) setEditShowPrice(patch.showPrice);
              }}
              hint="أضف السعر أو غيّره أو احذفه (اتركه فارغًا) — وزر إظهار السعر يتحكم بظهوره للزوار." />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={`${goldBtn} flex-1 sm:flex-none`} disabled={editBusy} onClick={() => void saveEdit()}>
              {editBusy ? "جارٍ الحفظ…" : "حفظ تعديل المنشور"}
            </button>
            <button type="button" className={ghostBtn} disabled={editBusy} onClick={() => setEditing(false)}>إلغاء</button>
          </div>
        </div>
      ) : null}

      {!editing ? (
        <div className="flex flex-1 flex-col px-2 pb-1 pt-1.5 sm:px-2.5 sm:pb-1.5 sm:pt-2">
          {hasVideo || hasImage ? (
            <p className="line-clamp-2 break-words text-[11.5px] font-semibold leading-snug sm:text-[13px]">
              {post.text || (hasVideo ? "فيديو من المحل" : "صورة من المحل")}
            </p>
          ) : null}
          <p className="mt-0.5 truncate text-[10px] font-semibold text-[var(--dim)] sm:text-[11px]">
            {timeAgo(post.createdAt)}{categoryName ? ` · ${categoryName}` : ""}
            {post.pinned ? " · 📌 مثبت" : ""}
            {ratingSummary && ratingSummary.count > 0 ? ` · ★ ${ratingSummary.avg} (${ratingSummary.count})` : ""}
            {post.hidden ? <span className="text-[var(--danger)]"> · مخفي عن الزوار</span> : null}
          </p>
          <div className="mt-auto pt-0.5">
            <TinyCardActions socialProps={props} targetType="post" targetId={post.id}
              commentCount={commentCount}
              onComments={hasVideo ? openPostReels : hasImage ? openPostPhoto : () => setCommentsOpen((v) => !v)}
              shareText={waPost(post.text, { storeName, postId: post.id, contact: whatsapp, price: priceLabel })}
              whatsappHref={waLink(whatsapp, waPost(post.text, { storeName, postId: post.id, price: priceLabel, contact: whatsapp }))} />
          </div>
        </div>
      ) : null}

      {confirmDelete ? (
        <div className="m-3 rounded-2xl bg-[var(--danger)]/10 p-3 text-center">
          <p className="text-sm font-bold text-[var(--danger)]">حذف هذا المنشور نهائيًا مع تعليقاته؟</p>
          <div className="mt-2.5 flex flex-wrap justify-center gap-2">
            <button type="button" className="min-h-11 rounded-full bg-[var(--danger)] px-5 py-2 font-bold text-white" disabled={deleteMut.isPending}
              onClick={() => deleteMut.mutate()}>نعم، احذف</button>
            <button type="button" className={ghostBtn} onClick={() => setConfirmDelete(false)}>تراجع</button>
          </div>
        </div>
      ) : null}

      {/* تعليقات المنشور النصي وتقييمه داخل المربّع الموسّع؛
          منشور الصورة أو الفيديو تعليقاته داخل العارض الغامر */}
      {!hasVideo && !hasImage && commentsOpen ? (
        <div className="border-t border-[var(--border)] px-3.5 pb-4 pt-3">
          <StarRating targetType="post" targetId={post.id}
            summary={ratingSummary}
            me={props.me} token={props.token} notify={props.notify} openAuth={props.openAuth} />
          <div className="mt-1 border-t border-[var(--border)]">
            <CommentsSection {...props} targetType="post" targetId={post.id} />
          </div>
        </div>
      ) : null}
    </article>
  );
}

function PostComposer({ token, notify, me, categories }:
  { token: string; notify: (m: string) => void; me: Store["me"]; categories?: Store["categories"] }) {
  const refresh = useSocialRefresh();
  const [text, setText] = useState("");
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [asset, setAsset] = useState<string | null>(null);
  const [upload, setUpload] = useState<{ dataBase64: string; mimeType: string; preview: string } | null>(null);
  const [video, setVideo] = useState<{ dataBase64: string; mimeType: string; preview: string; name: string } | null>(null);
  const [pinned, setPinned] = useState(false);
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("ريال يمني");
  const [showPrice, setShowPrice] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function publish() {
    if (!text.trim() && !upload && !asset && !video) { notify("اكتب نص المنشور أو أضف صورة أو فيديو أولًا"); return; }
    setBusy(true);
    try {
      let imageBlobKey: string | null = null;
      if (upload) {
        const res = await api.uploadImage({ token, dataBase64: upload.dataBase64, mimeType: upload.mimeType });
        imageBlobKey = res.key;
      }
      let videoBlobKey: string | null = null;
      if (video) {
        const vres = await api.uploadVideo({ token, dataBase64: video.dataBase64, mimeType: video.mimeType });
        videoBlobKey = vres.key;
      }
      await api.savePost({ token, id: null, text, categoryId, imageAsset: upload ? null : asset, imageBlobKey, videoBlobKey, pinned,
        price: price.trim() === "" || Number(price) <= 0 ? null : Math.round(Number(price)), currency, showPrice });
      setText(""); setCategoryId(null); setAsset(null); setUpload(null); setVideo(null); setPinned(false);
      setPrice(""); setShowPrice(false);
      refresh();
      notify("تم نشر المنشور في صفحة المحل 🎉");
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذر النشر");
    } finally { setBusy(false); }
  }

  return (
    <div className="rounded-[1.75rem] border-2 border-[var(--gold)]/60 bg-[var(--surface)] p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-3">
        <Avatar name={me?.name ?? "ع"} url={me?.avatarUrl ?? null} size={44} />
        <div>
          <p className="font-bold">انشر في صفحة المحل</p>
          <p className="text-sm text-[var(--dim)]">جديد وصل؟ عرض؟ إعلان؟ شاركه مع زبائنك</p>
        </div>
      </div>
      <label className="mt-3 block">
        <span className="sr-only">نص المنشور</span>
        <textarea {...FIELDS.savePost.text} className={inputCls} rows={3} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="مثال: الجديد وصل 🔥 تشكيلة مجالس عربية فاخرة… تفضلوا بزيارتنا" />
      </label>
      <div className="mt-3">
        <PriceFields price={price} currency={currency} showPrice={showPrice}
          onChange={(patch) => {
            if (patch.price !== undefined) setPrice(patch.price);
            if (patch.currency !== undefined) setCurrency(patch.currency);
            if (patch.showPrice !== undefined) setShowPrice(patch.showPrice);
          }}
          hint="السعر اختياري وقت النشر: أضفه إن أردت وفعّل إظهاره، وإن تركته أو أوقفت إظهاره لن يظهر أي سعر في المنشور." />
      </div>
      {video ? (
        <div className="relative mt-3">
          <video src={video.preview} controls playsInline className="max-h-72 w-full rounded-2xl bg-black" aria-label="معاينة فيديو المنشور" />
          <button type="button" aria-label="إزالة الفيديو" onClick={() => setVideo(null)}
            className="absolute top-2 end-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white">
            <Icon name="x" size={16} />
          </button>
          <p className="mt-1 truncate text-sm text-[var(--dim)]">🎬 {video.name}</p>
        </div>
      ) : null}
      {upload || asset ? (
        <div className="relative mt-3">
          <img src={upload?.preview ?? (asset ? ASSETS[asset] : "")} alt="صورة المنشور المختارة" className="max-h-72 w-full rounded-2xl object-cover" />
          <button type="button" aria-label="إزالة الصورة" onClick={() => { setUpload(null); setAsset(null); }}
            className="absolute top-2 end-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white">
            <Icon name="x" size={16} />
          </button>
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="رفع صورة للمنشور"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try { setUpload(await fileToUpload(file)); setAsset(null); }
            catch { notify("تعذر قراءة الصورة"); }
            e.target.value = "";
          }} />
        <button type="button" className={ghostBtn} onClick={() => fileRef.current?.click()}>
          <Icon name="camera" size={19} /> صورة من جهازك
        </button>
        <label className={`${ghostBtn} cursor-pointer`}>
          <Icon name="video" size={19} /> فيديو من جهازك
          <input type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" aria-label="رفع فيديو للمنشور"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try { setVideo(await fileToVideoUpload(file)); }
              catch (err2) { notify(err2 instanceof Error ? err2.message : "تعذر قراءة الفيديو"); }
            }} />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-sm font-semibold text-[var(--dim)]">أو صورة جاهزة:</span>
          <select className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-semibold"
            value={asset ?? ""} onChange={(e) => { setAsset(e.target.value || null); setUpload(null); }} aria-label="صورة جاهزة للمنشور">
            <option value="">بدون</option>
            {Object.entries(ASSET_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="flex cursor-pointer items-center gap-2 font-semibold">
          <input type="checkbox" checked={pinned} aria-label="تثبيت المنشور بالأعلى" onChange={(e) => setPinned(e.target.checked)} className="h-6 w-6 shrink-0 accent-[#A87C36]" />
          تثبيت بالأعلى
        </label>
        <label className="flex items-center gap-2">
          <span className="text-sm font-semibold text-[var(--dim)]">قسم المنشور:</span>
          <select className="min-h-11 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-semibold"
            value={categoryId ?? ""} aria-label="قسم المنشور"
            onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">بدون قسم</option>
            {(categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <button type="button" className={`${goldBtn} ms-auto`} disabled={busy} onClick={() => void publish()}>
          {busy ? "جارٍ النشر…" : "نشر المنشور"}
        </button>
      </div>
    </div>
  );
}

function FeedView({ store, whatsapp, ...props }: Shared & SocialProps) {
  /* الجديد الذي لم تفتحه أولًا بعلامته، ثم المثبت، ثم الأحدث */
  const posts = [...(props.social?.posts ?? [])]
    .sort((a, b) => Number(b.isNewForMe) - Number(a.isNewForMe)
      || Number(b.pinned) - Number(a.pinned)
      || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return (
    <div className={pageCls}>
      <SectionTitle title="منشورات المحل" sub="الجديد والعروض وإعلانات المحل أولًا بأول" />
      <div className="mb-4 flex items-center justify-between gap-3 rounded-[20px] bg-[var(--walnut)] px-3.5 py-2.5 text-[#FAF3E7] sm:mb-5 sm:rounded-3xl sm:p-4">
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-bold leading-snug text-[#D9B36A] sm:text-xl">{store.settings.storeName}</p>
          <p className="text-[13px] text-[#CBB59A]">{posts.length} منشور من المحل</p>
        </div>
        {/* صاحب الحساب متابع دائمًا — شارة حالة فقط، بلا إلغاء متابعة */}
        <span role="status" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[14px] border border-[#B98A3E]/40 bg-white/10 px-3 py-2 text-sm font-bold text-[#FAF3E7] sm:px-4 sm:text-base">
          <span className="text-[#e11d48]"><Icon name="heart" size={17} filled /></span> تتابع المحل ✓
        </span>
      </div>

      {props.me?.role === "admin" && props.token ? (
        <div className="mx-auto mb-5 max-w-2xl"><PostComposer token={props.token} notify={props.notify} me={props.me} categories={store.categories} /></div>
      ) : null}

      {posts.length === 0 ? (
        <EmptyState title="لا منشورات بعد" sub={props.me?.role === "admin"
          ? "انشر أول منشور من الصندوق أعلاه: صورة الجديد مع كلمات ترحيبية"
          : "تابع المحل وسيصلك كل جديد هنا قريبًا"} />
      ) : (
        <div className="grid grid-cols-3 items-stretch gap-2 sm:gap-4 lg:grid-cols-4">
          {posts.map((post) => (
            <PostCard key={post.id} post={post} storeName={store.settings.storeName ?? "العربي للمفروشات"}
              whatsapp={whatsapp} {...props} />
          ))}
        </div>
      )}
    </div>
  );
}

function NotificationsView({ ...props }: SocialProps & { go: (v: View) => void }) {
  const refresh = useSocialRefresh();
  const readMut = useMutation({
    mutationFn: () => api.markNotificationsRead({ token: props.token ?? "" }),
    onSuccess: () => refresh(),
    onError: (e) => props.notify(e instanceof Error ? e.message : "تعذر التنفيذ"),
  });
  const items = props.social?.notifications ?? [];
  const iconFor = (kind: string) =>
    kind === "comment" || kind === "reply" ? "chat" : kind === "inquiry" ? "inbox"
    : kind === "user" || kind === "follow" ? "users" : "sparkle";
  return (
    <div className={pageNarrowCls}>
      <SectionTitle title="الإشعارات" sub="التعليقات والطلبات والمستخدمون الجدد" />
      {items.length ? (
        <div className="mb-4 text-end">
          <button type="button" className={ghostBtn} disabled={readMut.isPending} onClick={() => readMut.mutate()}>
            <Icon name="check" size={17} /> تعليم الكل كمقروء
          </button>
        </div>
      ) : null}
      {items.length === 0 ? (
        <EmptyState title="لا إشعارات بعد" sub="ستظهر هنا التعليقات والطلبات والردود الجديدة" />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div key={n.id} className={`flex gap-3 rounded-3xl border p-4 ${n.isRead ? "border-[var(--border)] bg-[var(--surface)]" : "border-[var(--gold)] bg-[var(--surface2)]"}`}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--walnut)] text-[#D9B36A]">
                <Icon name={iconFor(n.kind)} size={20} />
              </span>
              <div className="min-w-0">
                <p className="leading-relaxed">{n.text}</p>
                <p className="mt-0.5 text-sm text-[var(--dim)]">{timeAgo(n.createdAt)}{n.isRead ? "" : " · جديد"}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- admin panel ---------- */

function ConfirmInline({ label, onConfirm, onCancel, busy }: {
  label: string; onConfirm: () => void; onCancel: () => void; busy?: boolean;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="text-sm font-bold text-[var(--danger)]">{label}</span>
      <button type="button" disabled={busy} onClick={onConfirm}
        className="rounded-full bg-[var(--danger)] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">نعم</button>
      <button type="button" onClick={onCancel} className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-bold">تراجع</button>
    </span>
  );
}

/* ================= داش بورد المدير =================
   كل الأرقام والاقتراحات محسوبة من بيانات المحل الحقيقية القادمة من الخادم،
   وكل بطاقة أو اقتراح يأخذ المدير مباشرة إلى قسمه في اللوحة. */

const fmtNum = (n: number) => n.toLocaleString("en-US");

const ORDER_STATUS_LABEL: Record<string, string> = {
  review: "قيد المراجعة", contacted: "تم التواصل", completed: "مكتمل", cancelled: "ملغي",
};

/* ===== نظام الرسوم البيانية =====
   كل رسم: عنوان عربي واضح + سطر شرح + قيم ونسب ظاهرة على الأعمدة
   والشرائح نفسها + مفتاح ألوان — بلا حاجة للتمرير أو التخمين.
   لوحة ذهبية/داكنة بألوان متميزة متناغمة لكل سلسلة. */
const CH = {
  gold: "#B98A3E", lightGold: "#D9B36A", walnut: "#5C3A21", copper: "#A67C52",
  terracotta: "#B4654A", taupe: "#8A7560", cocoa: "#96785A", rust: "#8C4A32",
  sand: "#D8BE8E", deep: "#3B2416",
};
const CH_CYCLE = [CH.gold, CH.walnut, CH.copper, CH.taupe, CH.terracotta, CH.cocoa, CH.sand, CH.rust];
const pctOf = (value: number, total: number) =>
  total > 0 ? `${Math.round((value / total) * 100)}٪` : "٠٪";

function ChartCard({ icon, title, explain, empty, note, children, wide = false }: {
  icon: string; title: string; explain: string;
  empty?: string | null; note?: string | null; children: ReactNode; wide?: boolean;
}) {
  return (
    <section aria-label={title}
      className={`rounded-3xl border border-[var(--border)] bg-[var(--surface2)]/40 p-4 sm:p-5 ${wide ? "lg:col-span-2" : ""}`}>
      <h3 className="flex items-center gap-2 font-display text-lg font-bold leading-snug">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#B98A3E]/40 bg-[#B98A3E]/12 text-[var(--accent-strong)]">
          <Icon name={icon} size={17} />
        </span>
        {title}
      </h3>
      <p className="mb-4 mt-1.5 text-sm leading-relaxed text-[var(--dim)]">{explain}</p>
      {empty ? (
        <p className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-5 text-center text-sm font-semibold leading-relaxed text-[var(--dim)]">
          {empty}
        </p>
      ) : children}
      {!empty && note ? (
        <p className="mt-3 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm font-semibold leading-relaxed text-[var(--dim)]">
          {note}
        </p>
      ) : null}
    </section>
  );
}

type ChartRow = { label: string; value: number; color: string };

/* أعمدة أفقية: الاسم كاملًا بلا قص، والقيمة والنسبة ظاهرتان دائمًا */
function HBarChart({ rows, total, unit = "" }: { rows: ChartRow[]; total?: number; unit?: string }) {
  const sum = total ?? rows.reduce((s, r) => s + r.value, 0);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="mb-1 flex items-baseline justify-between gap-2">
            <span className="min-w-0 text-[15px] font-bold leading-snug">{r.label}</span>
            <span className="shrink-0 text-sm font-bold">
              <span className="font-display text-base">{fmtNum(r.value)}{unit}</span>
              <span className="ms-1.5 font-semibold text-[var(--dim)]">({pctOf(r.value, sum)})</span>
            </span>
          </div>
          <div className="h-3.5 overflow-hidden rounded-full bg-[var(--surface)]" role="img"
            aria-label={`${r.label}: ${fmtNum(r.value)} (${pctOf(r.value, sum)})`}>
            <div className="h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.max(r.value > 0 ? 4 : 0, (r.value / max) * 100)}%`, background: r.color }} />
          </div>
        </div>
      ))}
      <p className="pt-1 text-sm font-bold text-[var(--dim)]">المجموع: {fmtNum(sum)}{unit}</p>
    </div>
  );
}

/* دونات: شرائح ملونة بنسبها + مفتاح ألوان بعدد ونسبة كل شريحة */
function DonutChart({ rows, centerLabel }: { rows: ChartRow[]; centerLabel: string }) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  const R = 62;
  const CIRC = 2 * Math.PI * R;
  let offset = 0;
  const segments = rows.filter((r) => r.value > 0).map((r) => {
    const frac = total > 0 ? r.value / total : 0;
    const seg = { ...r, dash: frac * CIRC, gap: CIRC - frac * CIRC, rotate: offset * 360 - 90 };
    offset += frac;
    return seg;
  });
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
      <div className="relative shrink-0" role="img"
        aria-label={rows.map((r) => `${r.label}: ${fmtNum(r.value)} (${pctOf(r.value, total)})`).join("، ")}>
        <svg width="168" height="168" viewBox="0 0 168 168">
          <circle cx="84" cy="84" r={R} fill="none" stroke="var(--surface)" strokeWidth="26" />
          {segments.map((seg) => (
            <circle key={seg.label} cx="84" cy="84" r={R} fill="none"
              stroke={seg.color} strokeWidth="26"
              strokeDasharray={`${Math.max(0, seg.dash - 2)} ${seg.gap + 2}`}
              transform={`rotate(${seg.rotate} 84 84)`} />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-3xl font-bold leading-none">{fmtNum(total)}</span>
          <span className="mt-1 text-xs font-bold text-[var(--dim)]">{centerLabel}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-2.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2.5">
            <span className="h-3.5 w-3.5 shrink-0 rounded" style={{ background: r.color }} aria-hidden="true" />
            <span className="min-w-0 flex-1 text-[15px] font-bold leading-snug">{r.label}</span>
            <span className="shrink-0 font-display text-base font-bold">{fmtNum(r.value)}</span>
            <span dir="ltr" className="w-12 shrink-0 text-end text-sm font-semibold text-[var(--dim)]">{pctOf(r.value, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* خطي/مساحي لسلسلتين عبر الأيام: قيم النقاط وأسماء الأيام ظاهرة */
function LineChart({ dates, series, labelMode = "all" }: {
  dates: string[];
  series: { label: string; color: string; values: number[] }[];
  labelMode?: "all" | "ends";
}) {
  const W = 360; const H = 208;
  const padL = 30; const padR = 12; const padT = 20; const padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const x = (i: number) => padL + (dates.length > 1 ? (i / (dates.length - 1)) * plotW : plotW / 2);
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const weekdayShort = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];
  const gridVals = [0, Math.ceil(max / 2), max];
  return (
    <div>
      <p className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold">
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded" style={{ background: s.color }} aria-hidden="true" />
            {s.label}
            <span className="font-semibold text-[var(--dim)]">
              (المجموع {fmtNum(s.values.reduce((a, b) => a + b, 0))})
            </span>
          </span>
        ))}
      </p>
      <div dir="ltr">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={series.map((s) => `${s.label}: ${s.values.map(fmtNum).join("، ")}`).join("؛ ")}>
          {gridVals.map((gv) => (
            <g key={gv}>
              <line x1={padL} x2={W - padR} y1={y(gv)} y2={y(gv)}
                stroke="var(--border)" strokeWidth="1" strokeDasharray="3 4" />
              <text x={padL - 5} y={y(gv) + 3.5} textAnchor="end" fontSize="10"
                fill="var(--dim)" fontWeight="700">{fmtNum(gv)}</text>
            </g>
          ))}
          {series.map((s, si) => {
            const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
            return (
              <g key={s.label}>
                {si === 0 ? (
                  <polygon fill={s.color} opacity="0.14"
                    points={`${padL},${y(0)} ${pts} ${x(s.values.length - 1)},${y(0)}`} />
                ) : null}
                <polyline points={pts} fill="none" stroke={s.color} strokeWidth="2.5"
                  strokeLinejoin="round" strokeLinecap="round" />
                {s.values.map((v, i) => {
                  const showLabel = labelMode === "all"
                    ? v > 0
                    : i === 0 || i === s.values.length - 1 || v === Math.max(...s.values);
                  return (
                    <g key={i}>
                      <circle cx={x(i)} cy={y(v)} r="3.2" fill={s.color} stroke="var(--surface)" strokeWidth="1.2" />
                      {showLabel ? (
                        <text x={x(i)} y={y(v) - 7} textAnchor="middle" fontSize="10.5"
                          fill={s.color} fontWeight="800">{fmtNum(v)}</text>
                      ) : null}
                    </g>
                  );
                })}
              </g>
            );
          })}
          {dates.map((date, i) => {
            const dt = new Date(`${date}T00:00:00Z`);
            const show = i % 2 === 0 || i === dates.length - 1;
            if (!show) return null;
            return (
              <g key={date}>
                <text x={x(i)} y={H - 20} textAnchor="middle" fontSize="10"
                  fill="var(--dim)" fontWeight="700">{weekdayShort[dt.getUTCDay()]}</text>
                <text x={x(i)} y={H - 7} textAnchor="middle" fontSize="10.5"
                  fill="var(--text)" fontWeight="800">{dt.getUTCDate()}</text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function hourLabel(h: number): string {
  if (h === 0) return "١٢ منتصف الليل";
  if (h < 12) return `${h} صباحًا`;
  if (h === 12) return "١٢ ظهرًا";
  if (h < 18) return `${h - 12} عصرًا`;
  return `${h - 12} مساءً`;
}
const hourShort = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? "ص" : "م"}`;

/* أوقات الذروة: عمود لكل ساعة، القيمة فوق العمود، والذروة مميزة */
function PeakHoursChart({ byHour, peakHour }: {
  byHour: { hour: number; count: number }[];
  peakHour: { hour: number; count: number } | null;
}) {
  const max = Math.max(1, ...byHour.map((b) => b.count));
  return (
    <div>
      <div dir="ltr" className="flex items-end gap-[3px]" role="img"
        aria-label={`التفاعلات بالساعة. ${peakHour ? `الذروة عند ${hourLabel(peakHour.hour)} بـ${fmtNum(peakHour.count)} تفاعل` : ""}`}>
        {byHour.map((b) => (
          <div key={b.hour} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className={`text-[10px] font-bold leading-none ${peakHour?.hour === b.hour ? "text-[var(--danger)]" : "text-[var(--dim)]"}`}>
              {b.count > 0 ? fmtNum(b.count) : ""}
            </span>
            <div className="flex h-28 w-full items-end sm:h-32">
              <div className="w-full rounded-t-md transition-all duration-500"
                title={`${hourLabel(b.hour)}: ${fmtNum(b.count)} تفاعل`}
                style={{
                  height: `${Math.max(b.count > 0 ? 7 : 2, (b.count / max) * 100)}%`,
                  background: peakHour?.hour === b.hour
                    ? "linear-gradient(180deg,#D9B36A,#B4654A)"
                    : "linear-gradient(180deg,#D9B36A,#A87C36)",
                }} />
            </div>
            <span className="text-[10px] font-semibold leading-none text-[var(--dim)]">
              {b.hour % 3 === 0 ? hourShort(b.hour) : ""}
            </span>
          </div>
        ))}
      </div>
      {peakHour ? (
        <p className="mt-3 flex items-center gap-2 text-[15px] font-bold">
          <span className="text-[var(--danger)]"><Icon name="flame" size={18} /></span>
          ذروة التفاعل عند {hourLabel(peakHour.hour)} — {fmtNum(peakHour.count)} تفاعل.
          انشر جديدك قبلها بقليل ليصل لأكبر عدد.
        </p>
      ) : null}
    </div>
  );
}

/* المناطق: شريطا المتابعين والمتفاعلين لكل منطقة مع القيم */
function RegionChart({ regions }: {
  regions: { region: string; followers: number; interactors: number; interactions: number }[];
}) {
  const max = Math.max(1, ...regions.flatMap((r) => [r.followers, r.interactors]));
  return (
    <div>
      <p className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded" style={{ background: CH.gold }} aria-hidden="true" /> المتابعون
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded" style={{ background: CH.walnut }} aria-hidden="true" /> المتفاعلون
        </span>
      </p>
      <div className="space-y-4">
        {regions.map((r) => (
          <div key={r.region}>
            <p className="mb-1.5 flex items-center gap-1.5 text-[15px] font-bold">
              <span className="text-[var(--accent-strong)]"><Icon name="pin" size={15} /></span>
              {r.region}
              <span className="text-sm font-semibold text-[var(--dim)]">
                · {fmtNum(r.interactions)} تفاعل
              </span>
            </p>
            {([
              ["متابعون", r.followers, CH.gold],
              ["متفاعلون", r.interactors, CH.walnut],
            ] as const).map(([label, value, color]) => (
              <div key={label} className="mb-1 flex items-center gap-2">
                <span className="w-16 shrink-0 text-[13px] font-semibold text-[var(--dim)]">{label}</span>
                <span className="h-3 flex-1 overflow-hidden rounded-full bg-[var(--surface)]">
                  <span className="block h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(value > 0 ? 4 : 0, (value / max) * 100)}%`, background: color }} />
                </span>
                <span className="w-8 shrink-0 text-end font-display text-base font-bold">{fmtNum(value)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

type DashSuggestion = {
  key: string; type: string; icon: string; title: string; body: string;
  actionLabel: string; tab: string;
};

function AdminDashboard({ admin, store, setTab, go, onOpenUser }:
  {
    admin: AdminData; store: Store; setTab: (t: string) => void; go: (v: View) => void;
    onOpenUser: (userId: number) => void;
  }) {
  const d = admin.dashboard;
  const c = admin.counts;
  const a = admin.analytics;
  const [suggFilter, setSuggFilter] = useState("الكل");
  const [feedFilter, setFeedFilter] = useState("all");
  const [feedLimit, setFeedLimit] = useState(30);
  const [expandedLikes, setExpandedLikes] = useState<string | null>(null);

  /* كل عنصر في التحليلات مرتبط: الضغط على الهدف يفتحه، وعلى الاسم يفتح صاحبه */
  function openTarget(type: string, id: number) {
    if (type === "product") go({ kind: "product", id });
    else if (type === "post") go({ kind: "feed" });
    else if (type === "offer") go({ kind: "offers" });
    else if (type === "gallery") go({ kind: "gallery" });
    else if (type === "comment") setTab("moderation");
    else if (type === "booking") setTab("bookings");
    else if (type === "store") setTab("users");
    else setTab("inquiries");
  }
  const targetTypeLabel: Record<string, string> = {
    product: "منتج", post: "منشور", offer: "عرض", gallery: "صورة من الجولة",
    comment: "تعليق", order: "طلب", booking: "حجز زيارة", store: "المحل",
  };
  const reactionGlyph: Record<string, string> = {
    like: "👍", love: "❤️", wow: "😮", haha: "😂", sad: "😢",
  };
  const reactionName: Record<string, string> = {
    like: "أعجبني", love: "أحببته", wow: "مذهل", haha: "أضحكني", sad: "أحزنني",
  };
  const eventDate = (iso: string) => new Date(iso).toLocaleString("ar", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });

  const attention: { icon: string; label: string; count: number; tab: string }[] = [
    { icon: "bag", label: "طلبات قيد المراجعة تنتظر ردك", count: d.ordersByStatus.review, tab: "inquiries" },
    { icon: "inbox", label: "استفسارات جديدة تنتظر الرد", count: c.newInquiries, tab: "inquiries" },
    { icon: "calendar", label: "حجوزات زيارة جديدة", count: c.newBookings, tab: "bookings" },
    { icon: "chat", label: "تعليقات بلا رد من المحل", count: d.unansweredComments, tab: "moderation" },
  ].filter((a) => a.count > 0);

  const kpis: { icon: string; label: string; value: string; sub: string; tab: string; alert?: string }[] = [
    { icon: "heart", label: "المتابعون", value: fmtNum(c.followers), sub: "كل صاحب حساب متابِع دائم", tab: "users" },
    { icon: "users", label: "المستخدمون", value: fmtNum(c.users), sub: `+${fmtNum(d.newUsers7d)} هذا الأسبوع`, tab: "users" },
    { icon: "box", label: "المنتجات", value: fmtNum(c.products), sub: `${fmtNum(d.productsFeatured)} مميز · ${fmtNum(c.categories)} قسم`, tab: "products" },
    { icon: "newspaper", label: "المنشورات", value: fmtNum(c.posts), sub: d.lastPostAt ? `آخر منشور ${timeAgo(d.lastPostAt)}` : "لا منشورات بعد", tab: "posts" },
    {
      icon: "bag", label: "الطلبات", value: fmtNum(d.ordersTotal),
      sub: `${fmtNum(d.orders7d)} آخر ٧ أيام`, tab: "inquiries",
      alert: d.ordersByStatus.review > 0 ? `${fmtNum(d.ordersByStatus.review)} قيد المراجعة` : undefined,
    },
    { icon: "inbox", label: "الاستفسارات", value: fmtNum(d.inquiriesTotal), sub: c.newInquiries > 0 ? `${fmtNum(c.newInquiries)} جديدة` : "لا جديد الآن", tab: "inquiries" },
    {
      icon: "calendar", label: "حجوزات الزيارة", value: fmtNum(c.bookings),
      sub: c.newBookings > 0 ? `${fmtNum(c.newBookings)} جديدة` : "لا حجوزات جديدة", tab: "bookings",
      alert: c.newBookings > 0 ? `${fmtNum(c.newBookings)} جديدة` : undefined,
    },
    {
      icon: "star", label: "التقييمات", value: fmtNum(d.ratingsVisible),
      sub: d.ratingsVisible > 0 ? `المتوسط ${d.ratingsAvg} من ٥ نجوم` : "لا تقييمات بعد", tab: "ratings",
    },
    { icon: "chat", label: "التعليقات", value: fmtNum(c.comments), sub: d.unansweredComments > 0 ? `${fmtNum(d.unansweredComments)} بلا رد` : "كلها مردود عليها", tab: "moderation" },
    { icon: "heart", label: "المفضلة", value: fmtNum(d.favoritesTotal), sub: "منتجات حفظها العملاء", tab: "products" },
  ];

  /* اقتراحات ذكية حسب النوع — كل اقتراح مشروط برقم حقيقي من بيانات المحل */
  const suggestions: DashSuggestion[] = [];
  if (d.ordersByStatus.review > 0) suggestions.push({
    key: "pending-orders", type: "الطلبات والعملاء", icon: "bag",
    title: "رد على الطلبات المعلقة أولًا",
    body: `عندك ${fmtNum(d.ordersByStatus.review)} طلب قيد المراجعة ينتظر تواصلك — الرد السريع يحوّل الاستفسار إلى بيع.`,
    actionLabel: "فتح الطلبات", tab: "inquiries",
  });
  if (c.newBookings > 0) suggestions.push({
    key: "new-bookings", type: "الطلبات والعملاء", icon: "calendar",
    title: "أكّد حجوزات الزيارة الجديدة",
    body: `وصلتك ${fmtNum(c.newBookings)} حجوزات زيارة جديدة لم تُؤكَّد بعد.`,
    actionLabel: "فتح الحجوزات", tab: "bookings",
  });
  if (d.unansweredComments > 0) suggestions.push({
    key: "unanswered", type: "الطلبات والعملاء", icon: "chat",
    title: "تعليقات تنتظر رد المحل",
    body: `عندك ${fmtNum(d.unansweredComments)} تعليق من العملاء بلا رد — الرد عليها يبني الثقة ويشجع الشراء.`,
    actionLabel: "إشراف التعليقات", tab: "moderation",
  });
  if (d.emptyCategories.length > 0) suggestions.push({
    key: "empty-cats", type: "الأقسام", icon: "grid",
    title: "أقسام بلا منتجات",
    body: `هذه الأقسام فارغة الآن: ${d.emptyCategories.join("، ")}. أضف لها منتجات أو احذفها حتى لا يراها العميل فارغة.`,
    actionLabel: "إدارة الأقسام", tab: "categories",
  });
  if (d.topCategoryByOrders && d.topCategoryByOrders.count >= 2) suggestions.push({
    key: "top-cat", type: "الأقسام", icon: "trend",
    title: `روّج لقسم «${d.topCategoryByOrders.name}»`,
    body: `هو الأكثر طلبًا عندك بـ${fmtNum(d.topCategoryByOrders.count)} طلب — عرض خاص أو منشور عنه يضاعف الإقبال عليه.`,
    actionLabel: "إنشاء عرض له", tab: "offers",
  });
  if (d.productsNoPrice > 0) suggestions.push({
    key: "no-price", type: "المنتجات", icon: "tag",
    title: "منتجات بلا سعر ظاهر",
    body: `عدد المنتجات التي لا يظهر سعرها للعميل: ${fmtNum(d.productsNoPrice)} من ${fmtNum(c.products)}. كتابة السعر وتفعيل «إظهار السعر» يزيد الطلبات الجادة.`,
    actionLabel: "مراجعة المنتجات", tab: "products",
  });
  if (d.productsNoImage > 0) suggestions.push({
    key: "no-image", type: "المنتجات", icon: "camera",
    title: "منتجات بلا صورة",
    body: `عندك ${fmtNum(d.productsNoImage)} منتج بلا صورة — الصورة الحقيقية هي أول ما يبيع في المفروشات.`,
    actionLabel: "إضافة الصور", tab: "products",
  });
  if (d.productsNoDescription > 0) suggestions.push({
    key: "no-desc", type: "المنتجات", icon: "clipboard",
    title: "أكمل وصف المنتجات",
    body: `عدد المنتجات بلا وصف: ${fmtNum(d.productsNoDescription)}. سطر واحد عن الخامة والمقاس يختصر أسئلة العملاء.`,
    actionLabel: "تحرير المنتجات", tab: "products",
  });
  if (d.productsUnavailable > 0) suggestions.push({
    key: "unavailable", type: "المنتجات", icon: "eye",
    title: "منتجات غير متوفرة حاليًا",
    body: `عندك ${fmtNum(d.productsUnavailable)} منتج بحالة «غير متوفر» — حدّث حالتها إذا عادت للمحل أو استبدلها بجديد.`,
    actionLabel: "مراجعة التوفر", tab: "products",
  });
  if (d.topRatedProduct && !d.topRatedProduct.featured) suggestions.push({
    key: "top-rated", type: "المنتجات", icon: "star",
    title: `ثبّت «${d.topRatedProduct.name}» كمميز`,
    body: `هو الأعلى تقييمًا عندك: ${d.topRatedProduct.avg} من ٥ (${fmtNum(d.topRatedProduct.count)} تقييم) لكنه غير مميز بعد — التمييز يبرزه أول الصفحة.`,
    actionLabel: "تمييز المنتج", tab: "products",
  });
  if (d.mostFavoritedProduct && d.mostFavoritedProduct.count >= 2) suggestions.push({
    key: "most-fav", type: "المنتجات", icon: "heart",
    title: `«${d.mostFavoritedProduct.name}» الأكثر حفظًا`,
    body: `حفظه العملاء في المفضلة ${fmtNum(d.mostFavoritedProduct.count)} مرة — منشور أو عرض عنه قد يحوّل الحفظ إلى طلب.`,
    actionLabel: "نشر منشور عنه", tab: "posts",
  });
  if (d.activeOffers === 0) suggestions.push({
    key: "no-offers", type: "العروض والمنشورات", icon: "percent",
    title: "لا عروض نشطة الآن",
    body: "صفحة العروض فارغة على العميل — أنشئ عرضًا واحدًا على الأقل بصورة وسعر واضح.",
    actionLabel: "إنشاء عرض", tab: "offers",
  });
  for (const o of d.expiringOffers) suggestions.push({
    key: `expiring-${o.title}`, type: "العروض والمنشورات", icon: "clock",
    title: `عرض «${o.title}» يقترب من الانتهاء`,
    body: `ينتهي بتاريخ ${o.endsAt} — جدّده أو جهّز عرضًا بديلًا حتى لا تفرغ صفحة العروض.`,
    actionLabel: "إدارة العروض", tab: "offers",
  });
  const daysSincePost = d.lastPostAt
    ? Math.floor((Date.now() - new Date(d.lastPostAt).getTime()) / 86_400_000)
    : null;
  if (daysSincePost === null || daysSincePost >= 7) suggestions.push({
    key: "old-posts", type: "العروض والمنشورات", icon: "newspaper",
    title: daysSincePost === null ? "انشر أول منشور للمحل" : "انشر منشورًا جديدًا",
    body: daysSincePost === null
      ? "لا منشورات بعد — صورة لأجمل مجلس عندك مع سعره بداية ممتازة."
      : `آخر منشور كان قبل ${fmtNum(daysSincePost)} يوم — النشر المنتظم يبقي متابعيك قريبين.`,
    actionLabel: "نشر منشور", tab: "posts",
  });
  if (d.activeVideoAds === 0) suggestions.push({
    key: "no-ads", type: "العروض والمنشورات", icon: "video",
    title: "فعّل إعلان فيديو",
    body: "لا إعلانات فيديو نشطة — فيديو قصير داخل المحل يظهر للزوار بين الحين والآخر دون إزعاج.",
    actionLabel: "إعلانات الفيديو", tab: "ads",
  });
  if (c.gallery === 0) suggestions.push({
    key: "no-gallery", type: "العروض والمنشورات", icon: "gallery",
    title: "أضف صور جولة المحل",
    body: "جولة المحل فارغة — صور حقيقية من داخل المحل تطمئن العميل قبل الزيارة.",
    actionLabel: "صور الجولة", tab: "gallery",
  });
  if (d.ratingsVisible >= 3 && d.ratingsAvg < 3.5) suggestions.push({
    key: "low-rating", type: "الطلبات والعملاء", icon: "star",
    title: "راجع التقييمات المنخفضة",
    body: `متوسط تقييم المحل ${d.ratingsAvg} من ٥ عبر ${fmtNum(d.ratingsVisible)} تقييم — اقرأ ملاحظات العملاء وعالج سببها.`,
    actionLabel: "فتح التقييمات", tab: "ratings",
  });
  if (c.users > 1 && d.newUsers14d === 0) suggestions.push({
    key: "no-new-users", type: "الطلبات والعملاء", icon: "users",
    title: "لا مستخدمين جدد منذ أسبوعين",
    body: "لم يسجّل أحد جديدًا آخر ١٤ يومًا — منشور جديد أو عرض ملفت يعيد الحركة للموقع.",
    actionLabel: "نشر منشور", tab: "posts",
  });

  /* اقتراحات من التحليلات المترابطة نفسها */
  if (a.peakHour && a.interactionsTotal >= 5) suggestions.push({
    key: "peak-hour", type: "العروض والمنشورات", icon: "flame",
    title: `انشر قبل ذروة ${hourLabel(a.peakHour.hour)}`,
    body: `أكثر تفاعل عملائك يكون عند ${hourLabel(a.peakHour.hour)} (${fmtNum(a.peakHour.count)} تفاعل) — انشر جديدك أو عرضك قبلها بقليل ليصل لأكبر عدد.`,
    actionLabel: "نشر منشور", tab: "posts",
  });
  const topRegion = a.regions[0];
  if (topRegion && (topRegion.followers + topRegion.interactors) >= 2) suggestions.push({
    key: "top-region", type: "الطلبات والعملاء", icon: "pin",
    title: `أكثر جمهورك من «${topRegion.region}»`,
    body: `منها ${fmtNum(topRegion.followers)} متابِع و${fmtNum(topRegion.interactors)} متفاعل (${fmtNum(topRegion.interactions)} تفاعل) — ركّز عروضك ورسائلك بما يناسب أهلها.`,
    actionLabel: "إنشاء عرض", tab: "offers",
  });
  const topContentItem = a.topContent[0];
  if (topContentItem && topContentItem.total >= 3) suggestions.push({
    key: "top-content", type: "المنتجات", icon: "trophy",
    title: `«${topContentItem.label}» الأكثر تفاعلًا`,
    body: `جمع ${fmtNum(topContentItem.total)} تفاعل (إعجاب وتعليق وتقييم وحفظ) — ثبّته أو اعرضه في منشور جديد ليراه من فاته.`,
    actionLabel: "نشر منشور عنه", tab: "posts",
  });

  const suggTypes = ["الكل", ...Array.from(new Set(suggestions.map((s) => s.type)))];
  const shownSuggestions = suggFilter === "الكل"
    ? suggestions
    : suggestions.filter((s) => s.type === suggFilter);


  const recent: { key: string; icon: string; text: string; sub: string; at: string; tab: string }[] = [
    ...d.recentOrders.map((o) => ({
      key: `order-${o.id}`, icon: "bag",
      text: `طلب ${o.orderNumber} — ${o.title || o.customerName}`,
      sub: `${o.customerName} · ${ORDER_STATUS_LABEL[o.status] ?? o.status}`,
      at: o.createdAt, tab: "inquiries",
    })),
    ...admin.users.slice(-6).map((u) => ({
      key: `user-${u.id}`, icon: "user",
      text: `مستخدم جديد: ${u.name}`,
      sub: u.role === "admin" ? "حساب مدير" : "أصبح متابِعًا للمحل",
      at: u.createdAt, tab: "users",
    })),
    ...admin.moderation.slice(0, 6).map((cm) => ({
      key: `comment-${cm.id}`, icon: "chat",
      text: `${cm.author.name}: ${cm.body.slice(0, 60)}`,
      sub: cm.targetLabel, at: cm.createdAt, tab: "moderation",
    })),
    ...admin.ratings.slice(0, 6).map((r) => ({
      key: `rating-${r.id}`, icon: "star",
      text: `${r.author.name} قيّم بـ${fmtNum(r.stars)} من ٥`,
      sub: r.targetLabel, at: r.createdAt, tab: "ratings",
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 10);

  /* سجل التفاعلات: فلترة حسب النوع */
  const feedFilters: { key: string; label: string; count: number }[] = [
    { key: "all", label: "الكل", count: a.interactionsTotal },
    { key: "reaction", label: "إعجابات", count: a.feedCounts.reaction },
    { key: "comment", label: "تعليقات", count: a.feedCounts.comment },
    { key: "rating", label: "تقييمات", count: a.feedCounts.rating },
    { key: "favorite", label: "مفضلة", count: a.feedCounts.favorite },
    { key: "follow", label: "متابعون", count: a.feedCounts.follow },
    { key: "order", label: "طلبات", count: a.feedCounts.order },
  ];
  const filteredFeed = a.feed.filter((e) => {
    if (feedFilter === "all") return true;
    if (feedFilter === "comment") return e.type === "comment" || e.type === "reply";
    if (feedFilter === "order") return e.type === "order" || e.type === "inquiry" || e.type === "booking";
    return e.type === feedFilter;
  });
  const shownFeed = filteredFeed.slice(0, feedLimit);
  const feedTypeIcon: Record<string, string> = {
    reaction: "thumbs", comment: "chat", reply: "chat", rating: "star",
    favorite: "heart", follow: "users", order: "bag", inquiry: "inbox", booking: "calendar",
  };

  return (
    <div>
      {/* يحتاج انتباهك */}
      <section aria-label="يحتاج انتباهك"
        className="mb-5 rounded-[1.75rem] border border-[#B98A3E]/60 bg-gradient-to-b from-[#4A2E1B] to-[#3B2416] p-4 text-[#FAF3E7] shadow-lg sm:p-5">
        <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-bold text-[#D9B36A]">
          <Icon name="bell" size={20} /> يحتاج انتباهك
        </h2>
        {attention.length === 0 ? (
          <p className="flex items-center gap-2 font-semibold">
            <span className="text-[#8fe3b0]"><Icon name="check" size={19} /></span>
            كل شيء مرتب — لا طلبات معلقة ولا تعليقات بلا رد الآن.
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {attention.map((a) => (
              <button key={a.label} type="button" onClick={() => setTab(a.tab)}
                className="flex min-h-[58px] items-center gap-3 rounded-2xl border border-[#B98A3E]/40 bg-white/5 px-3.5 py-2.5 text-start transition hover:border-[#B98A3E] active:scale-[.98]">
                <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#B98A3E]/15 text-[#D9B36A]">
                  <Icon name={a.icon} size={19} />
                  <span className="absolute -top-1.5 -end-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#b23a2e] px-1 text-[11px] font-bold text-white">
                    {fmtNum(a.count)}
                  </span>
                </span>
                <span className="text-[15px] font-bold leading-snug">{a.label}</span>
              </button>
            ))}
          </div>
        )}
      </section>


      {/* مؤشرات المحل */}
      <h2 className="mb-3 flex items-center gap-2 font-display text-2xl font-bold">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#B98A3E]/40 bg-[#B98A3E]/12 text-[var(--accent-strong)]">
          <Icon name="activity" size={22} />
        </span>
        مؤشرات المحل
      </h2>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
        {kpis.map((k) => (
          <button key={k.label} type="button" onClick={() => setTab(k.tab)}
            aria-label={`${k.label}: ${k.value}. ${k.sub}`}
            className={`relative rounded-3xl border bg-[var(--surface)] p-4 text-center transition hover:shadow-lg active:scale-[.98] sm:p-5 ${k.alert ? "border-[#B98A3E] shadow-[0_0_0_1px_#B98A3E]" : "border-[var(--border)]"}`}>
            {k.alert ? (
              <span className="absolute top-2.5 start-2.5 rounded-full bg-[#b23a2e] px-2 py-0.5 text-[11px] font-bold text-white">
                {k.alert}
              </span>
            ) : null}
            <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full border border-[#B98A3E]/35 bg-[#B98A3E]/10 text-[var(--accent-strong)]">
              <Icon name={k.icon} size={23} />
            </span>
            <span className="block font-display text-3xl font-bold leading-tight">{k.value}</span>
            <span className="block font-bold">{k.label}</span>
            <span className="mt-0.5 block text-[13px] font-semibold text-[var(--dim)]">{k.sub}</span>
          </button>
        ))}
      </div>

      {/* إجراءات سريعة */}
      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <button type="button" className={goldBtn} onClick={() => setTab("products")}>
          <Icon name="plus" size={18} /> منتج جديد
        </button>
        <button type="button" className={ghostBtn} onClick={() => setTab("posts")}>
          <Icon name="newspaper" size={18} /> منشور جديد
        </button>
        <button type="button" className={ghostBtn} onClick={() => setTab("offers")}>
          <Icon name="percent" size={18} /> عرض جديد
        </button>
        <button type="button" className={ghostBtn} onClick={() => setTab("ads")}>
          <Icon name="video" size={18} /> إعلان فيديو
        </button>
      </div>
      <div className="mt-3 text-center">
        <button type="button" className={`${ghostBtn} !min-h-[44px] text-sm`} onClick={() => go({ kind: "home" })}>
          <Icon name="home" size={16} /> معاينة المتجر كما يراه المستخدم
        </button>
      </div>


      {/* الرسوم البيانية: عشرة رسوم منظمة، كل رسم بعنوان وشرح وقيم ونسب ظاهرة */}
      <section aria-label="الرسوم البيانية"
        className="mb-5 rounded-[1.75rem] border border-[#B98A3E]/50 bg-[var(--surface)] p-4 shadow-sm sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-2xl font-bold">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#B98A3E]/40 bg-[#B98A3E]/12 text-[var(--accent-strong)]">
            <Icon name="chart" size={22} />
          </span>
          الرسوم البيانية
        </h2>
        <p className="mb-5 mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
          صورة المحل كاملة بالأرقام: الطلبات، التفاعلات، المناطق، وأوقات الذروة —
          كل رسم يشرح نفسه، والقيم والنسب ظاهرة عليه مباشرة.
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard icon="bag" title="الطلبات حسب الحالة"
            explain="أين وصلت طلباتك الآن: كم ينتظر ردك، وكم اكتمل."
            note={d.ordersTotal === 0 ? "لا طلبات بعد — أول ما يصلك طلب سيتحرك هذا الرسم فورًا." : null}>
            <DonutChart centerLabel="طلب إجمالًا" rows={[
              { label: "قيد المراجعة", value: d.ordersByStatus.review, color: CH.lightGold },
              { label: "تم التواصل", value: d.ordersByStatus.contacted, color: CH.taupe },
              { label: "مكتمل", value: d.ordersByStatus.completed, color: CH.walnut },
              { label: "ملغي", value: d.ordersByStatus.cancelled, color: CH.rust },
            ]} />
          </ChartCard>

          <ChartCard icon="inbox" title="الطلبات حسب النوع"
            explain="من أين تأتي طلباتك: منتجات، ستائر من الحاسبة، أم حجوزات زيارة."
            note={d.ordersTotal === 0 ? "لا طلبات بعد — ستظهر هنا أنواع الطلبات أول ما تصلك." : null}>
            <HBarChart rows={[
              { label: "طلبات منتجات", value: d.ordersByKind.product, color: CH.gold },
              { label: "طلبات ستائر (الحاسبة)", value: d.ordersByKind.curtain, color: CH.cocoa },
              { label: "حجوزات زيارة", value: d.ordersByKind.booking, color: CH.walnut },
            ]} />
          </ChartCard>

          <ChartCard icon="grid" title="المنتجات حسب القسم"
            explain="كم منتجًا في كل قسم — القسم الفارغ يظهر بلون أحمر لتنتبه له."
            empty={d.productsByCategory.length === 0 ? "لا أقسام بعد — أضف أقسام المحل من تبويب «الأقسام»." : null}>
            <HBarChart rows={d.productsByCategory.map((cat, i) => ({
              label: cat.name, value: cat.count,
              color: cat.count === 0 ? CH.rust : (CH_CYCLE[i % CH_CYCLE.length] ?? CH.gold),
            }))} />
          </ChartCard>

          <ChartCard icon="trophy" title="أكثر الأقسام طلبًا"
            explain="الأقسام التي يطلبها العملاء فعلًا، مرتبة من الأكثر طلبًا."
            empty={d.ordersByCategory.length === 0 ? "لا طلبات على أقسام بعد — أول طلب سيُظهر هنا القسم الأكثر طلبًا." : null}>
            <HBarChart rows={d.ordersByCategory.map((cat, i) => ({
              label: cat.name, value: cat.count,
              color: CH_CYCLE[i % CH_CYCLE.length] ?? CH.gold,
            }))} />
          </ChartCard>

          <ChartCard icon="activity" title="التفاعلات حسب النوع"
            explain="كيف يتفاعل جمهورك مع المحل: إعجاب، تعليق، تقييم، حفظ، متابعة، طلب."
            note={a.interactionsTotal === 0 ? "لا تفاعلات بعد — أول إعجاب أو تعليق أو طلب سيظهر هنا." : null}>
            <HBarChart rows={[
              { label: "إعجابات وتفاعلات ❤️", value: a.feedCounts.reaction, color: CH.terracotta },
              { label: "تعليقات وردود", value: a.feedCounts.comment, color: CH.taupe },
              { label: "تقييمات بالنجوم", value: a.feedCounts.rating, color: CH.gold },
              { label: "حفظ في المفضلة", value: a.feedCounts.favorite, color: CH.rust },
              { label: "متابعون جدد", value: a.feedCounts.follow, color: CH.walnut },
              { label: "طلبات وحجوزات", value: a.feedCounts.order, color: CH.copper },
            ]} />
          </ChartCard>

          <ChartCard icon="star" title="التقييمات حسب النجوم"
            explain="توزيع تقييمات العملاء من ٥ نجوم إلى نجمة واحدة."
            note={d.ratingsVisible === 0 ? "لا تقييمات بعد — أول تقييم من عميل سيظهر هنا توزيعه." : null}>
            <HBarChart rows={d.ratingsByStars.map((r) => ({
              label: `${r.stars} نجوم ${"★".repeat(r.stars)}`,
              value: r.count,
              color: r.stars >= 4 ? CH.gold : r.stars === 3 ? CH.copper : CH.rust,
            }))} />
            {d.ratingsVisible > 0 ? (
              <p className="mt-2 text-sm font-bold text-[var(--dim)]">
                متوسط تقييم المحل: {d.ratingsAvg} من ٥ نجوم
              </p>
            ) : null}
          </ChartCard>

          <ChartCard icon="trend" title="نشاط آخر ١٤ يومًا" wide
            explain="الطلبات الجديدة والمستخدمون الجدد كل يوم — هل الحركة تصعد أم تهدأ؟">
            <LineChart dates={d.activity14.map((x) => x.date)} series={[
              { label: "طلبات جديدة", color: CH.gold, values: d.activity14.map((x) => x.orders) },
              { label: "مستخدمون جدد", color: CH.walnut, values: d.activity14.map((x) => x.users) },
            ]} />
          </ChartCard>

          <ChartCard icon="users" title="نمو المستخدمين والمتابعين" wide
            explain="المجموع التراكمي لحسابات المستخدمين ومتابعي المحل عبر آخر ١٤ يومًا.">
            <LineChart dates={d.growth14.map((x) => x.date)} labelMode="ends" series={[
              { label: "المستخدمون", color: CH.gold, values: d.growth14.map((x) => x.users) },
              { label: "المتابعون", color: CH.walnut, values: d.growth14.map((x) => x.followers) },
            ]} />
          </ChartCard>

          <ChartCard icon="flame" title="أوقات الذروة بالساعة" wide
            explain="متى يتفاعل جمهورك خلال اليوم بتوقيت صنعاء — انشر جديدك قبل الذروة."
            note={a.interactionsTotal === 0 ? "لا تفاعلات بعد — ستظهر هنا ساعات ذروة جمهورك أول ما يبدأ التفاعل." : null}>
            <PeakHoursChart byHour={a.byHour} peakHour={a.peakHour} />
          </ChartCard>

          <ChartCard icon="pin" title="المتابعون والمتفاعلون حسب المنطقة" wide
            explain="من أي مدينة أو منطقة يأتي جمهورك — حسب ما كتبه المستخدمون بأنفسهم عند التسجيل أو الطلب."
            empty={a.regions.length === 0
              ? "لا توجد بيانات منطقة بعد — حقل «المدينة / المنطقة» اختياري عند التسجيل وفي الملف الشخصي والطلبات، وأول ما يكتبه مستخدم ستظهر منطقته هنا."
              : null}>
            <RegionChart regions={a.regions} />
            <p className="mt-3 text-sm font-semibold text-[var(--dim)]">
              حدّد منطقته {fmtNum(a.regionCoverage.usersWithRegion)} من {fmtNum(a.regionCoverage.usersTotal)} مستخدم
              {" "}({fmtNum(a.regionCoverage.followersWithRegion)} من {fmtNum(a.regionCoverage.followersTotal)} متابِع).
            </p>
          </ChartCard>
        </div>
      </section>

      {/* التحليلات المترابطة: كل شيء مرتبط — من تفاعل، ومتى، وبماذا، ومن أي منطقة */}
      <section aria-label="التحليلات المترابطة" className="mb-5">
        <h2 className="mb-1 flex items-center gap-2 font-display text-2xl font-bold">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#B98A3E]/40 bg-[#B98A3E]/12 text-[var(--accent-strong)]">
            <Icon name="activity" size={22} />
          </span>
          التحليلات المترابطة
        </h2>
        <p className="mb-4 text-sm leading-relaxed text-[var(--dim)]">
          كل تفاعل مرتبط بصاحبه ووقته وهدفه ومنطقته — اضغط أي اسم لفتح صاحبه،
          وأي منتج أو منشور لفتحه. مجموع التفاعلات: {fmtNum(a.interactionsTotal)}.
        </p>
        <IconAccordion initial="feed" items={[
          {
            key: "feed", icon: "history", label: "سجل التفاعلات",
            badge: `${fmtNum(a.interactionsTotal)} تفاعل — من ومتى وبماذا`,
            content: a.feed.length === 0 ? (
              <p className="text-sm leading-relaxed text-[var(--dim)]">
                لا تفاعلات بعد — أول إعجاب أو تعليق أو تقييم أو طلب سيظهر هنا فورًا
                باسم صاحبه ووقته والمنتج أو المنشور الذي تفاعل معه.
              </p>
            ) : (
              <div>
                <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="تصفية سجل التفاعلات حسب النوع">
                  {feedFilters.map((f) => (
                    <button key={f.key} type="button"
                      onClick={() => { setFeedFilter(f.key); setFeedLimit(30); }}
                      aria-pressed={feedFilter === f.key}
                      className={`chip !min-h-[44px] !px-3.5 text-sm ${feedFilter === f.key ? "is-active" : ""}`}>
                      {f.label} ({fmtNum(f.count)})
                    </button>
                  ))}
                </div>
                {shownFeed.length === 0 ? (
                  <p className="py-3 text-center text-sm font-semibold text-[var(--dim)]">
                    لا تفاعلات من هذا النوع بعد.
                  </p>
                ) : (
                  <div>
                    {shownFeed.map((e) => (
                      <div key={e.id} className="flex items-start gap-3 border-b border-[var(--border)] py-3 last:border-0">
                        <button type="button" onClick={() => onOpenUser(e.userId)}
                          aria-label={`فتح حساب ${e.userName}`} className="shrink-0 transition active:scale-95">
                          <Avatar name={e.userName} url={e.avatarUrl} size={42} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="leading-relaxed">
                            <button type="button" onClick={() => onOpenUser(e.userId)}
                              className="font-bold text-[var(--accent-strong)] underline-offset-2 hover:underline">
                              {e.userName}
                            </button>
                            {e.userRole === "admin" ? (
                              <span className="mx-1.5 rounded-full bg-[var(--walnut)] px-2 py-0.5 text-[11px] font-bold text-[#D9B36A]">مدير</span>
                            ) : null}
                            <span> {e.action} </span>
                            <button type="button" onClick={() => openTarget(e.targetType, e.targetId)}
                              className="font-bold underline decoration-[#B98A3E]/60 decoration-2 underline-offset-2 hover:text-[var(--accent-strong)]">
                              {e.targetLabel}
                            </button>
                          </p>
                          {e.detail ? (
                            <p className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-[var(--dim)]">{e.detail}</p>
                          ) : null}
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-semibold text-[var(--dim)]">
                            <span className="inline-flex items-center gap-1">
                              <Icon name={feedTypeIcon[e.type] ?? "activity"} size={13} />
                              {targetTypeLabel[e.targetType] ?? ""}
                            </span>
                            {e.region ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[12px] font-bold text-[var(--accent-strong)]">
                                <Icon name="pin" size={11} /> {e.region}
                              </span>
                            ) : null}
                            <span>{timeAgo(e.at)} · {eventDate(e.at)}</span>
                          </p>
                        </div>
                      </div>
                    ))}
                    {filteredFeed.length > feedLimit ? (
                      <div className="pt-3 text-center">
                        <button type="button" className={ghostBtn}
                          onClick={() => setFeedLimit((v) => v + 30)}>
                          عرض المزيد ({fmtNum(filteredFeed.length - feedLimit)} متبقٍ)
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            ),
          },
          {
            key: "topUsers", icon: "trophy", label: "الأكثر تفاعلًا",
            badge: "ترتيب المستخدمين حسب تفاعلهم",
            content: a.topUsers.length === 0 ? (
              <p className="text-sm leading-relaxed text-[var(--dim)]">
                لا متفاعلين بعد — أول من يعجب أو يعلّق أو يطلب سيتصدر هذه القائمة.
              </p>
            ) : (
              <div>
                {a.topUsers.map((u, i) => (
                  <button key={u.userId} type="button" onClick={() => onOpenUser(u.userId)}
                    aria-label={`فتح حساب ${u.name} — ${fmtNum(u.total)} تفاعل`}
                    className="flex w-full items-center gap-3 border-b border-[var(--border)] py-3 text-start transition last:border-0 hover:bg-[var(--surface2)]/50 active:scale-[.99]">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-base font-bold ${i === 0 ? "bg-gradient-to-b from-[#D9B36A] to-[#B98A3E] text-[#3B2416]" : "border border-[#B98A3E]/40 bg-[#B98A3E]/10 text-[var(--accent-strong)]"}`}>
                      {fmtNum(i + 1)}
                    </span>
                    <Avatar name={u.name} url={u.avatarUrl} size={42} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5 font-bold leading-snug">
                        {u.name}
                        {u.role === "admin" ? (
                          <span className="rounded-full bg-[var(--walnut)] px-2 py-0.5 text-[11px] text-[#D9B36A]">مدير</span>
                        ) : null}
                        {u.region ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-strong)]">
                            <Icon name="pin" size={10} /> {u.region}
                          </span>
                        ) : null}
                      </span>
                      <span className="block text-[13px] font-semibold leading-relaxed text-[var(--dim)]">
                        {[
                          u.reactions ? `${fmtNum(u.reactions)} إعجاب` : "",
                          u.comments ? `${fmtNum(u.comments)} تعليق` : "",
                          u.ratings ? `${fmtNum(u.ratings)} تقييم` : "",
                          u.favorites ? `${fmtNum(u.favorites)} مفضلة` : "",
                          u.orders ? `${fmtNum(u.orders)} طلب` : "",
                        ].filter(Boolean).join(" · ")}
                        {" · آخر تفاعل "}{timeAgo(u.lastAt)}
                      </span>
                    </span>
                    <span className="shrink-0 text-center">
                      <span className="block font-display text-2xl font-bold leading-none">{fmtNum(u.total)}</span>
                      <span className="text-[11px] font-bold text-[var(--dim)]">تفاعل</span>
                    </span>
                  </button>
                ))}
              </div>
            ),
          },
          {
            key: "topContent", icon: "flame", label: "الأكثر تفاعلًا معه",
            badge: "منتجات ومنشورات تجذب جمهورك",
            content: a.topContent.length === 0 ? (
              <p className="text-sm leading-relaxed text-[var(--dim)]">
                لا محتوى متفاعلًا معه بعد — أول منتج أو منشور يعجب به العملاء سيظهر هنا.
              </p>
            ) : (
              <div>
                {a.topContent.map((item, i) => (
                  <button key={`${item.targetType}:${item.targetId}`} type="button"
                    onClick={() => openTarget(item.targetType, item.targetId)}
                    aria-label={`فتح ${item.label} — ${fmtNum(item.total)} تفاعل`}
                    className="flex w-full items-center gap-3 border-b border-[var(--border)] py-3 text-start transition last:border-0 hover:bg-[var(--surface2)]/50 active:scale-[.99]">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-base font-bold ${i === 0 ? "bg-gradient-to-b from-[#D9B36A] to-[#B98A3E] text-[#3B2416]" : "border border-[#B98A3E]/40 bg-[#B98A3E]/10 text-[var(--accent-strong)]"}`}>
                      {fmtNum(i + 1)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5 font-bold leading-snug">
                        <span className="line-clamp-2">{item.label}</span>
                        <span className="shrink-0 rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-strong)]">
                          {targetTypeLabel[item.targetType]}
                        </span>
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] font-semibold text-[var(--dim)]">
                        <span className="inline-flex items-center gap-1"><Icon name="thumbs" size={13} /> {fmtNum(item.reactions)}</span>
                        <span className="inline-flex items-center gap-1"><Icon name="chat" size={13} /> {fmtNum(item.comments)}</span>
                        <span className="inline-flex items-center gap-1">
                          <Icon name="star" size={13} /> {fmtNum(item.ratings)}
                          {item.ratingAvg > 0 ? ` (متوسط ${item.ratingAvg})` : ""}
                        </span>
                        <span className="inline-flex items-center gap-1"><Icon name="heart" size={13} /> {fmtNum(item.favorites)}</span>
                      </span>
                    </span>
                    <span className="shrink-0 text-center">
                      <span className="block font-display text-2xl font-bold leading-none">{fmtNum(item.total)}</span>
                      <span className="text-[11px] font-bold text-[var(--dim)]">تفاعل</span>
                    </span>
                  </button>
                ))}
              </div>
            ),
          },
          {
            key: "likes", icon: "thumbs", label: "الإعجابات بالتفصيل",
            badge: "من أعجب، وبماذا، ومتى",
            content: a.likesByTarget.length === 0 ? (
              <p className="text-sm leading-relaxed text-[var(--dim)]">
                لا إعجابات بعد — أول إعجاب سيظهر هنا باسم صاحبه ووقته والعنصر الذي أعجب به.
              </p>
            ) : (
              <div className="space-y-2.5">
                {a.likesByTarget.map((item) => {
                  const key = `${item.targetType}:${item.targetId}`;
                  const open = expandedLikes === key;
                  return (
                    <div key={key} className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface2)]/40">
                      <button type="button" aria-expanded={open}
                        onClick={() => setExpandedLikes(open ? null : key)}
                        aria-label={`${open ? "إخفاء" : "عرض"} من أعجب بـ${item.label}`}
                        className="flex min-h-[56px] w-full items-center gap-2.5 px-3.5 py-2.5 text-start transition active:scale-[.99]">
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 font-bold leading-snug">{item.label}</span>
                          <span className="mt-0.5 block text-[13px] font-semibold text-[var(--dim)]">
                            {targetTypeLabel[item.targetType]} · {item.kinds.map((k) => `${reactionGlyph[k.kind] ?? ""} ${fmtNum(k.count)}`).join("  ")}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-[#B4654A]/15 px-2.5 py-1 text-sm font-bold text-[#B4654A]">
                          {fmtNum(item.total)} إعجاب
                        </span>
                        <span className={`shrink-0 text-[var(--accent-strong)] transition-transform duration-300 ${open ? "rotate-90" : "-rotate-90"}`}>
                          <Icon name="back" size={16} />
                        </span>
                      </button>
                      {open ? (
                        <div className="border-t border-[var(--border)] bg-[var(--surface)] px-3.5 py-2">
                          <button type="button" onClick={() => openTarget(item.targetType, item.targetId)}
                            className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-bold text-[var(--accent-strong)]">
                            <Icon name="eye" size={16} /> فتح العنصر نفسه
                          </button>
                          {item.likers.map((liker, li) => (
                            <div key={`${liker.userId}-${li}`} className="flex items-center gap-2.5 border-b border-[var(--border)] py-2 last:border-0">
                              <button type="button" onClick={() => onOpenUser(liker.userId)}
                                aria-label={`فتح حساب ${liker.name}`} className="shrink-0 transition active:scale-95">
                                <Avatar name={liker.name} url={liker.avatarUrl} size={36} />
                              </button>
                              <div className="min-w-0 flex-1">
                                <button type="button" onClick={() => onOpenUser(liker.userId)}
                                  className="font-bold leading-snug text-[var(--accent-strong)] underline-offset-2 hover:underline">
                                  {liker.name}
                                </button>
                                <p className="text-[13px] font-semibold text-[var(--dim)]">
                                  {reactionGlyph[liker.kind] ?? ""} {reactionName[liker.kind] ?? liker.kind}
                                  {liker.region ? ` · ${liker.region}` : ""}
                                  {" · "}{timeAgo(liker.at)} · {eventDate(liker.at)}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ),
          },
          {
            key: "comments", icon: "chat", label: "التعليقات المرتبطة",
            badge: "من علّق، وعلى ماذا، ومتى",
            content: a.commentsOverview.length === 0 ? (
              <p className="text-sm leading-relaxed text-[var(--dim)]">
                لا تعليقات بعد — أول تعليق سيظهر هنا مرتبطًا بصاحبه والمنتج أو المنشور الذي عليه.
              </p>
            ) : (
              <div>
                {a.commentsOverview.map((cm) => (
                  <div key={cm.id} className="flex items-start gap-3 border-b border-[var(--border)] py-3 last:border-0">
                    <button type="button" onClick={() => onOpenUser(cm.userId)}
                      aria-label={`فتح حساب ${cm.userName}`} className="shrink-0 transition active:scale-95">
                      <Avatar name={cm.userName} url={cm.avatarUrl} size={42} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 leading-relaxed">
                        <button type="button" onClick={() => onOpenUser(cm.userId)}
                          className="font-bold text-[var(--accent-strong)] underline-offset-2 hover:underline">
                          {cm.userName}
                        </button>
                        {cm.isReply ? (
                          <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--dim)]">رد</span>
                        ) : null}
                        {cm.hidden ? (
                          <span className="rounded-full bg-[var(--danger)] px-2 py-0.5 text-[11px] font-bold text-white">مخفي</span>
                        ) : null}
                        <span className="text-[var(--dim)]">على</span>
                        <button type="button" onClick={() => openTarget(cm.targetType, cm.targetId)}
                          className="font-bold underline decoration-[#B98A3E]/60 decoration-2 underline-offset-2 hover:text-[var(--accent-strong)]">
                          {cm.targetLabel}
                        </button>
                      </p>
                      <p className="mt-0.5 line-clamp-3 leading-relaxed">{cm.body}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] font-semibold text-[var(--dim)]">
                        {cm.region ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[12px] font-bold text-[var(--accent-strong)]">
                            <Icon name="pin" size={11} /> {cm.region}
                          </span>
                        ) : null}
                        <span>{timeAgo(cm.at)} · {eventDate(cm.at)}</span>
                      </p>
                    </div>
                  </div>
                ))}
                <div className="pt-3 text-center">
                  <button type="button" className={ghostBtn} onClick={() => setTab("moderation")}>
                    <Icon name="check" size={16} /> إشراف التعليقات (إخفاء وحذف ورد)
                  </button>
                </div>
              </div>
            ),
          },
        ]} />
      </section>

      {/* أقسام الداش بورد: أزرار ورموز، والضغط يُظهر القسم */}
      <div className="mt-6">
        <IconAccordion initial="suggestions" items={[
          {
            key: "suggestions", icon: "bulb", label: "اقتراحات حسب النوع",
            badge: suggestions.length > 0 ? `${fmtNum(suggestions.length)} اقتراح من بيانات محلك` : "محلك مرتب",
            content: suggestions.length === 0 ? (
              <p className="flex items-center gap-2 font-semibold">
                <span className="text-[var(--cocoa)]"><Icon name="check" size={19} /></span>
                لا اقتراحات الآن — منتجاتك مكتملة وعروضك نشطة وطلباتك مردود عليها. أحسنت!
              </p>
            ) : (
              <div>
                <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="تصفية الاقتراحات حسب النوع">
                  {suggTypes.map((t) => (
                    <button key={t} type="button" onClick={() => setSuggFilter(t)}
                      aria-pressed={suggFilter === t}
                      className={`chip !min-h-[44px] !px-4 text-sm ${suggFilter === t ? "is-active" : ""}`}>
                      {t}
                      {t !== "الكل" ? ` (${fmtNum(suggestions.filter((s) => s.type === t).length)})` : ""}
                    </button>
                  ))}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {shownSuggestions.map((s) => (
                    <article key={s.key}
                      className="flex flex-col rounded-3xl border border-[var(--border)] bg-[var(--surface2)]/50 p-4">
                      <div className="mb-2 flex items-center gap-2.5">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#B98A3E]/40 bg-[#B98A3E]/12 text-[var(--accent-strong)]">
                          <Icon name={s.icon} size={19} />
                        </span>
                        <h3 className="flex-1 font-display text-lg font-bold leading-snug">{s.title}</h3>
                        <span className="shrink-0 rounded-full border border-[#B98A3E]/50 px-2.5 py-0.5 text-xs font-bold text-[var(--accent-strong)]">
                          {s.type}
                        </span>
                      </div>
                      <p className="flex-1 text-[15px] leading-relaxed text-[var(--dim)]">{s.body}</p>
                      <button type="button" className={`${goldBtn} mt-3 self-start !px-5 text-sm`}
                        onClick={() => setTab(s.tab)}>
                        {s.actionLabel}
                      </button>
                    </article>
                  ))}
                </div>
              </div>
            ),
          },
          {
            key: "best", icon: "crown", label: "الأفضل أداءً",
            badge: "الأكثر طلبًا وتقييمًا وحفظًا",
            content: (
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  d.topCategoryByOrders ? {
                    icon: "trend", title: "أكثر قسم طلبًا",
                    value: d.topCategoryByOrders.name,
                    sub: `${fmtNum(d.topCategoryByOrders.count)} طلب`, tab: "offers", action: "روّج له بعرض",
                  } : null,
                  d.topRatedProduct ? {
                    icon: "star", title: "الأعلى تقييمًا",
                    value: d.topRatedProduct.name,
                    sub: `${d.topRatedProduct.avg} من ٥ · ${fmtNum(d.topRatedProduct.count)} تقييم`,
                    tab: "products", action: "فتح المنتجات",
                  } : null,
                  d.mostFavoritedProduct ? {
                    icon: "heart", title: "الأكثر حفظًا بالمفضلة",
                    value: d.mostFavoritedProduct.name,
                    sub: `حُفظ ${fmtNum(d.mostFavoritedProduct.count)} مرة`, tab: "posts", action: "انشر عنه",
                  } : null,
                  {
                    icon: "percent", title: "العروض النشطة الآن",
                    value: fmtNum(d.activeOffers),
                    sub: `من أصل ${fmtNum(admin.offers.length)} عرض`, tab: "offers", action: "إدارة العروض",
                  },
                ].filter((x): x is NonNullable<typeof x> => x != null).map((b) => (
                  <div key={b.title} className="rounded-3xl border border-[var(--border)] bg-[var(--surface2)]/50 p-4">
                    <p className="flex items-center gap-2 text-sm font-bold text-[var(--dim)]">
                      <span className="text-[var(--accent-strong)]"><Icon name={b.icon} size={17} /></span> {b.title}
                    </p>
                    <p className="mt-1.5 font-display text-2xl font-bold leading-snug">{b.value}</p>
                    <p className="text-sm font-semibold text-[var(--dim)]">{b.sub}</p>
                    <button type="button" className={`${ghostBtn} mt-3 !px-4 text-sm`} onClick={() => setTab(b.tab)}>
                      {b.action}
                    </button>
                  </div>
                ))}
                {!d.topCategoryByOrders && !d.topRatedProduct && !d.mostFavoritedProduct ? (
                  <p className="text-sm text-[var(--dim)] sm:col-span-2">
                    ستظهر هنا أفضل منتجاتك وأقسامك أول ما تصلك طلبات وتقييمات حقيقية من العملاء.
                  </p>
                ) : null}
              </div>
            ),
          },
          {
            key: "recent", icon: "clock", label: "آخر النشاط",
            badge: "طلبات ومستخدمون وتعليقات وتقييمات",
            content: recent.length === 0 ? (
              <p className="text-sm text-[var(--dim)]">لا نشاط بعد — أول طلب أو تعليق سيظهر هنا فورًا.</p>
            ) : (
              <div>
                {recent.map((r) => (
                  <button key={r.key} type="button" onClick={() => setTab(r.tab)}
                    className="flex w-full items-center gap-3 border-b border-[var(--border)] py-3 text-start transition last:border-0 hover:bg-[var(--surface2)]/50 active:scale-[.99]">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#B98A3E]/35 bg-[#B98A3E]/10 text-[var(--accent-strong)]">
                      <Icon name={r.icon} size={18} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{r.text}</span>
                      <span className="block truncate text-sm font-semibold text-[var(--dim)]">{r.sub}</span>
                    </span>
                    <span className="shrink-0 text-[13px] font-semibold text-[var(--dim)]">{timeAgo(r.at)}</span>
                  </button>
                ))}
              </div>
            ),
          },
        ]} />
      </div>
      <p className="mt-4 text-center text-[13px] font-semibold text-[var(--dim)]">
        {store.settings.storeName ?? "العربي للمفروشات"} · الأرقام محدثة لحظة فتح اللوحة من بيانات المحل نفسها
      </p>
    </div>
  );
}

function AdminView({ store, token, notify, go, social, me, openAuth, tab, onTabChange }:
  { store: Store; token: string; notify: (m: string) => void; go: (v: View) => void;
    tab: string; onTabChange: (tab: string) => void }
  & Omit<SocialProps, "token" | "notify">) {
  const qc = useQueryClient();
  const refreshAll = useSocialRefresh();
  /* قسم الإدارة الحالي من سجل الرجوع: تغييره مدخل جديد والرجوع يعيد السابق */
  const setTab = onTabChange;
  const [focusUserId, setFocusUserId] = useState<number | null>(null);
  const adminQ = useQuery({ queryKey: ["admin", token], queryFn: () => api.adminOverview({ token }) });
  const admin = adminQ.data;

  function done(msg: string) {
    notify(msg);
    refreshAll();
    void qc.invalidateQueries({ queryKey: ["admin"] });
  }
  const err = (e: unknown) => notify(e instanceof Error ? e.message : "حدث خطأ");

  const tabs: [string, string, string][] = [
    ["overview", "داش بورد", "chart"],
    ["products", "المنتجات", "box"],
    ["posts", "المنشورات", "newspaper"],
    ["categories", "الأقسام", "grid"],
    ["offers", "العروض", "percent"],
    ["ads", "إعلانات الفيديو", "video"],
    ["bookings", `حجوزات الزيارة${admin?.counts.newBookings ? ` (${admin.counts.newBookings})` : ""}`, "calendar"],
    ["gallery", "جولة المحل", "gallery"],
    ["inquiries", `الطلبات${admin?.counts.newInquiries ? ` (${admin.counts.newInquiries})` : ""}`, "inbox"],
    ["moderation", "إشراف التعليقات", "check"],
    ["ratings", "التقييمات", "star"],
    ["users", "المستخدمون", "users"],
    ["settings", "بيانات المحل", "settings"],
  ];

  return (
    <div className={pageCls}>
      <div className="mb-2 text-center">
        <div className="mb-2 flex justify-center"><Logo size={92} /></div>
        <span className="inline-flex items-center gap-2 rounded-full bg-[var(--walnut)] px-4 py-1.5 text-sm font-bold text-[#D9B36A]">
          <Icon name="crown" size={15} /> مدير المتجر — كل الصلاحيات
        </span>
        <h1 className="mt-3 font-display text-[32px] font-bold leading-tight sm:text-4xl">داش بورد</h1>
        <p className="mt-1 text-sm text-[var(--dim)]">كل تفاصيل المحل واضحة وسهلة، مع اقتراحات حسب النوع وتحكم كامل بكل شيء</p>
      </div>

      <div className="no-scrollbar -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="tablist" aria-label="أقسام لوحة الإدارة">
        {tabs.map(([key, label, icon]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`chip shrink-0 ${tab === key ? "is-active" : ""}`}>
            <Icon name={icon} size={17} /> {label}
          </button>
        ))}
      </div>

      {adminQ.isPending ? <p className="py-10 text-center text-[var(--dim)]">جارٍ تحميل بيانات الإدارة…</p> : null}
      {adminQ.isError ? (
        <EmptyState title="تعذر تحميل لوحة الإدارة" action={<button type="button" className={goldBtn} onClick={() => void adminQ.refetch()}>إعادة المحاولة</button>} />
      ) : null}

      {tab === "overview" ? (
        <PushNotifyCard token={token} notify={notify} isAdmin />
      ) : null}

      {admin && tab === "overview" ? (
        <AdminDashboard admin={admin} store={store} setTab={setTab} go={go}
          onOpenUser={(userId) => { setFocusUserId(userId); setTab("users"); }} />
      ) : null}

      {admin && tab === "products" ? <AdminProducts store={store} token={token} done={done} err={err} /> : null}
      {admin && tab === "categories" ? <AdminCategories store={store} token={token} done={done} err={err} /> : null}
      {admin && tab === "offers" ? <AdminOffers admin={admin} token={token} done={done} err={err} /> : null}
      {admin && tab === "ads" ? <AdminVideoAds admin={admin} store={store} token={token} done={done} err={err} /> : null}
      {admin && tab === "bookings" ? <AdminBookings admin={admin} token={token} done={done} err={err} whatsapp={store.settings.whatsapp ?? ""} /> : null}
      {admin && tab === "gallery" ? <AdminGallery admin={admin} token={token} done={done} err={err} /> : null}
      {admin && tab === "inquiries" ? <AdminInquiries admin={admin} token={token} done={done} err={err} whatsapp={store.settings.whatsapp ?? ""} /> : null}
      {admin && tab === "users" ? <AdminUsers admin={admin} token={token} done={done} err={err} myId={me?.id ?? 0} focusUserId={focusUserId} /> : null}
      {admin && tab === "moderation" ? <AdminModeration admin={admin} token={token} done={done} err={err} /> : null}
      {admin && tab === "ratings" ? <AdminRatings admin={admin} store={store} token={token} done={done} err={err} /> : null}
      {tab === "settings" ? <AdminSettings store={store} token={token} done={done} err={err} /> : null}
      {tab === "posts" ? (
        <div>
          <div className="mx-auto mb-5 max-w-2xl"><PostComposer token={token} notify={notify} me={me} categories={store.categories} /></div>
          {(social?.posts ?? []).length === 0 ? (
            <EmptyState title="لا منشورات بعد" sub="انشر أول منشور من الصندوق أعلاه" />
          ) : (
            <div className="grid grid-cols-3 items-stretch gap-2 sm:gap-4 lg:grid-cols-4">
              {(social?.posts ?? []).map((post) => (
                <PostCard key={post.id} post={post} storeName={store.settings.storeName ?? "العربي للمفروشات"}
                  whatsapp={store.settings.whatsapp ?? ""} social={social} me={me} token={token} notify={notify} openAuth={openAuth}
                  categories={store.categories} />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

type AdminHelpers = { token: string; done: (m: string) => void; err: (e: unknown) => void };

function AdminProducts({ store, token, done, err }: { store: Store } & AdminHelpers) {
  const empty = {
    id: null as number | null, name: "", categoryId: null as number | null, description: "",
    price: "", currency: "ريال يمني", showPrice: true, imageAsset: null as string | null,
    imageBlobKey: null as string | null, videoBlobKey: null as string | null, featured: false, available: true,
  };
  const [form, setForm] = useState(empty);
  const [upload, setUpload] = useState<{ dataBase64: string; mimeType: string; preview: string } | null>(null);
  const [video, setVideo] = useState<{ dataBase64: string; mimeType: string; preview: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const list = store.products.filter((p) => !search.trim() || p.name.includes(search.trim()));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (form.name.trim().length < 2) { err(new Error("اكتب اسم المنتج")); return; }
    setBusy(true);
    try {
      let imageBlobKey = form.imageBlobKey;
      if (upload) {
        const res = await api.uploadImage({ token, dataBase64: upload.dataBase64, mimeType: upload.mimeType });
        imageBlobKey = res.key;
      }
      let videoBlobKey = form.videoBlobKey;
      if (video) {
        const vres = await api.uploadVideo({ token, dataBase64: video.dataBase64, mimeType: video.mimeType });
        videoBlobKey = vres.key;
      }
      await api.saveProduct({
        token, id: form.id, name: form.name, categoryId: form.categoryId,
        description: form.description,
        price: form.price.trim() === "" || Number(form.price) <= 0 ? null : Math.round(Number(form.price)),
        currency: form.currency, showPrice: form.showPrice, imageAsset: upload ? null : form.imageAsset,
        imageBlobKey, videoBlobKey, featured: form.featured, available: form.available,
      });
      setForm(empty); setUpload(null); setVideo(null);
      done(form.id ? "تم حفظ تعديل المنتج" : "تمت إضافة المنتج إلى المتجر 🎉");
    } catch (e2) { err(e2); } finally { setBusy(false); }
  }

  function edit(p: Product) {
    setForm({
      id: p.id, name: p.name, categoryId: p.categoryId, description: p.description,
      price: p.price == null ? "" : String(p.price), currency: p.currency, showPrice: p.showPrice,
      imageAsset: p.imageAsset, imageBlobKey: p.imageBlobKey, videoBlobKey: p.videoBlobKey,
      featured: p.featured, available: p.available,
    });
    setUpload(null); setVideo(null);
    formRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  const previewImg = upload?.preview ?? (form.imageBlobKey
    ? store.products.find((p) => p.id === form.id)?.imageUrl ?? null
    : form.imageAsset ? ASSETS[form.imageAsset] : null);

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <div ref={formRef} className="h-fit rounded-[1.75rem] border-2 border-[var(--gold)]/60 bg-[var(--surface)] p-5">
        <h2 className="font-display text-2xl font-bold">{form.id ? "تعديل منتج" : "منتج جديد"}</h2>
        <form onSubmit={save} className="mt-4 space-y-4">
          <Field label="اسم المنتج *">
            <input {...FIELDS.saveProduct.name} className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: مجلس عربي فاخر" />
          </Field>
          <Field label="القسم">
            <select className={inputCls} value={form.categoryId ?? ""} aria-label="قسم المنتج"
              onChange={(e) => setForm({ ...form, categoryId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">بدون قسم</option>
              {store.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="الوصف">
            <textarea {...FIELDS.saveProduct.description} className={inputCls} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="المقاسات، الخامات، الألوان المتوفرة…" />
          </Field>
          <PriceFields price={form.price} currency={form.currency} showPrice={form.showPrice}
            onChange={(patch) => setForm({ ...form, ...patch })}
            hint="السعر اختياري تمامًا: إن تركته فارغًا أو أوقفت إظهاره سيظهر للزوار «السعر عند التواصل»، ويمكنك إضافته أو تغييره أو حذفه لاحقًا من التعديل." />
          <div>
            <span className="mb-1.5 block text-sm font-semibold">صورة المنتج</span>
            {previewImg ? <img src={previewImg} alt="معاينة صورة المنتج" className="mb-3 aspect-[4/3] w-full rounded-2xl object-cover" /> : null}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="رفع صورة المنتج"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) { try { setUpload(await fileToUpload(file)); } catch { err(new Error("تعذر قراءة الصورة")); } }
                e.target.value = "";
              }} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className={ghostBtn} onClick={() => fileRef.current?.click()}>
                <Icon name="camera" size={18} /> صورة من جهازك
              </button>
              <select className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-semibold"
                value={form.imageAsset ?? ""} aria-label="صورة جاهزة للمنتج"
                onChange={(e) => { setForm({ ...form, imageAsset: e.target.value || null, imageBlobKey: null }); setUpload(null); }}>
                <option value="">صورة جاهزة…</option>
                {Object.entries(ASSET_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
          </div>
          <Field label="فيديو المنتج (اختياري — يظهر في صفحة المنتج)">
            {video ? (
              <span className="block">
                <video src={video.preview} controls playsInline className="max-h-48 w-full rounded-2xl bg-black" aria-label="معاينة فيديو المنتج" />
                <button type="button" className="mt-1 text-sm font-bold text-[var(--danger)]" onClick={() => setVideo(null)}>إزالة الفيديو المختار</button>
              </span>
            ) : form.videoBlobKey ? (
              <span className="flex items-center gap-3 rounded-2xl bg-[var(--surface2)] px-4 py-3 font-semibold">
                <Icon name="video" size={19} /> يوجد فيديو محفوظ لهذا المنتج
                <button type="button" className="text-sm font-bold text-[var(--danger)]" onClick={() => setForm({ ...form, videoBlobKey: null })}>حذفه</button>
              </span>
            ) : null}
            <label className={`${ghostBtn} mt-2 cursor-pointer`}>
              <Icon name="video" size={18} /> {form.videoBlobKey || video ? "استبدال الفيديو" : "رفع فيديو من جهازك"}
              <input type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" aria-label="رفع فيديو للمنتج"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  try { setVideo(await fileToVideoUpload(file)); }
                  catch (e2) { err(e2); }
                }} />
            </label>
          </Field>
          <div className="flex flex-wrap gap-5">
            <label className="flex cursor-pointer items-center gap-2 font-semibold">
              <input type="checkbox" checked={form.featured} aria-label="منتج مميز" onChange={(e) => setForm({ ...form, featured: e.target.checked })} className="h-6 w-6 shrink-0 accent-[#A87C36]" />
              منتج مميز ⭐
            </label>
            <label className="flex cursor-pointer items-center gap-2 font-semibold">
              <input type="checkbox" checked={form.available} aria-label="المنتج متوفر" onChange={(e) => setForm({ ...form, available: e.target.checked })} className="h-6 w-6 shrink-0 accent-[#A87C36]" />
              متوفر للطلب
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={`${goldBtn} flex-1`}>
              {busy ? "جارٍ الحفظ…" : form.id ? "حفظ التعديل" : "إضافة المنتج"}
            </button>
            {form.id ? (
              <button type="button" className={ghostBtn} onClick={() => { setForm(empty); setUpload(null); }}>إلغاء</button>
            ) : null}
          </div>
        </form>
      </div>

      <div>
        <label className="relative mb-4 block">
          <span className="sr-only">ابحث في المنتجات</span>
          <span className="absolute start-4 top-1/2 -translate-y-1/2 text-[var(--dim)]"><Icon name="search" size={18} /></span>
          <input className={`${inputCls} ps-11`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث في المنتجات…" type="search" />
        </label>
        {list.length === 0 ? <EmptyState title="لا منتجات مطابقة" sub="أضف منتجًا جديدًا من النموذج" /> : (
          <div className="space-y-3">
            {list.map((p) => {
              const img = productImage(p);
              return (
                <div key={p.id} className="flex gap-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-3">
                  {img ? <img src={img} alt={p.name} className="h-20 w-20 shrink-0 rounded-2xl object-cover" loading="lazy" decoding="async" />
                    : <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-[var(--surface2)] text-[var(--gold)]"><Icon name="box" size={28} /></span>}
                  <div className="min-w-0 flex-1">
                    <p className="font-bold leading-snug">{p.name} {p.featured ? "⭐" : ""}</p>
                    <p className="text-sm text-[var(--dim)]">
                      {store.categories.find((c) => c.id === p.categoryId)?.name ?? "بدون قسم"} · {priceText(p)}
                      {p.price && !p.showPrice ? ` (سعر مخفي: ${p.price.toLocaleString("en-US")} ${p.currency})` : ""} · {p.available ? "متوفر" : "غير متوفر"}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold" onClick={() => edit(p)}>
                        <Icon name="edit" size={15} /> تعديل
                      </button>
                      {confirmId === p.id ? (
                        <ConfirmInline label="حذف نهائي؟" onCancel={() => setConfirmId(null)}
                          onConfirm={async () => {
                            try { await api.deleteProduct({ token, id: p.id }); setConfirmId(null); done("تم حذف المنتج"); }
                            catch (e) { err(e); }
                          }} />
                      ) : (
                        <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--danger)]/10 px-4 py-2 text-sm font-bold text-[var(--danger)]"
                          onClick={() => setConfirmId(p.id)}>
                          <Icon name="trash" size={15} /> حذف
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function AdminCategories({ store, token, done, err }: { store: Store } & AdminHelpers) {
  const emptyForm = (sortOrder: number) => ({
    id: null as number | null, name: "", description: "",
    imageAsset: "majlis1" as string | null, imageBlobKey: null as string | null, sortOrder,
  });
  const [form, setForm] = useState(() => emptyForm(store.categories.length));
  const [upload, setUpload] = useState<{ dataBase64: string; mimeType: string; preview: string } | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const existingNames = store.categories.filter((c) => c.id !== form.id).map((c) => c.name);
  const duplicate = existingNames.some((n) => n.trim() === form.name.trim() && form.name.trim() !== "");
  const currentCat = form.id ? store.categories.find((c) => c.id === form.id) : undefined;
  const previewImg = upload?.preview
    ?? (form.imageBlobKey ? currentCat?.imageUrl ?? null : null)
    ?? (form.imageAsset ? ASSETS[form.imageAsset] ?? null : null);

  function reset(sortOrder: number) {
    setForm(emptyForm(sortOrder));
    setUpload(null);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (form.name.trim().length < 2) { err(new Error("اكتب اسم القسم")); return; }
    setBusy(true);
    try {
      let imageBlobKey = form.imageBlobKey;
      if (upload) {
        const res = await api.uploadImage({ token, dataBase64: upload.dataBase64, mimeType: upload.mimeType });
        imageBlobKey = res.key;
      }
      await api.saveCategory({
        token, id: form.id, name: form.name, description: form.description,
        imageAsset: imageBlobKey ? null : form.imageAsset, imageBlobKey, sortOrder: form.sortOrder,
      });
      reset(store.categories.length + 1);
      done(form.id ? "تم حفظ تعديل القسم وصورته" : "تمت إضافة القسم");
    } catch (e2) { err(e2); } finally { setBusy(false); }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <form ref={formRef} onSubmit={save} className="h-fit space-y-4 rounded-[1.75rem] border-2 border-[var(--gold)]/60 bg-[var(--surface)] p-5">
        <h2 className="font-display text-2xl font-bold">{form.id ? "تعديل قسم" : "قسم جديد"}</h2>
        <Field label="اسم القسم *">
          <input {...FIELDS.saveCategory.name} className={inputCls} value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="اكتب اسم القسم أو اختر من الاقتراحات"
            list="category-name-suggestions" autoComplete="off" aria-label="اسم القسم" />
          <datalist id="category-name-suggestions">
            {existingNames.map((n) => <option key={n} value={n} />)}
          </datalist>
          {existingNames.length > 0 ? (
            <span className="mt-2 block">
              <span className="mb-1.5 block text-[13px] font-semibold text-[var(--dim)]">اقتراحات من الأقسام الموجودة:</span>
              <span className="flex flex-wrap gap-1.5">
                {existingNames.map((n) => (
                  <button key={n} type="button" aria-label={`استخدم اسم القسم ${n}`}
                    onClick={() => setForm({ ...form, name: n })}
                    className={`rounded-full border px-3 py-1.5 text-[13px] font-bold transition active:scale-95 ${form.name === n ? "border-[var(--gold)] bg-[var(--gold)]/20 text-[var(--text)]" : "border-[var(--border)] bg-[var(--surface2)] text-[var(--dim)]"}`}>
                    {n}
                  </button>
                ))}
              </span>
            </span>
          ) : null}
          {duplicate ? (
            <span className="mt-2 block text-[13px] font-semibold text-[var(--danger)]">هذا الاسم موجود أصلًا في أقسام المحل — عدّله إن كنت تقصد قسمًا جديدًا.</span>
          ) : null}
        </Field>
        <Field label="وصف قصير">
          <input {...FIELDS.saveCategory.description} className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <div>
          <span className="mb-1.5 block text-sm font-semibold">صورة القسم</span>
          {previewImg ? (
            <img src={previewImg} alt="معاينة صورة القسم" className="arch mb-3 aspect-[3/2] w-full object-cover" />
          ) : (
            <span className="mb-3 flex aspect-[3/2] w-full items-center justify-center rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface2)] font-semibold text-[var(--dim)]">لا صورة مختارة بعد</span>
          )}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="رفع صورة القسم من جهازك"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                setUpload(await fileToUpload(file));
                setForm((f) => ({ ...f, imageAsset: null, imageBlobKey: null }));
              } catch { err(new Error("تعذر قراءة الصورة")); }
            }} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={ghostBtn} onClick={() => fileRef.current?.click()}>
              <Icon name="camera" size={18} /> {previewImg ? "استبدال الصورة من جهازك" : "صورة من جهازك"}
            </button>
            {previewImg ? (
              <button type="button" className="inline-flex min-h-11 items-center px-2 font-bold text-[var(--danger)]"
                onClick={() => { setUpload(null); setForm({ ...form, imageAsset: null, imageBlobKey: null }); }}>
                إزالة الصورة
              </button>
            ) : null}
          </div>
          <label className="mt-3 block">
            <span className="mb-1.5 block text-[13px] font-semibold text-[var(--dim)]">أو اختر صورة جاهزة:</span>
            <select className={inputCls} value={form.imageAsset ?? ""} aria-label="صورة جاهزة للقسم"
              onChange={(e) => { setUpload(null); setForm({ ...form, imageAsset: e.target.value || null, imageBlobKey: null }); }}>
              <option value="">بدون صورة جاهزة</option>
              {Object.entries(ASSET_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </div>
        <Field label="ترتيب الظهور">
          <input {...FIELDS.saveCategory.sortOrder} className={inputCls} type="number" value={form.sortOrder}
            onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) || 0 })} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className={`${goldBtn} flex-1`}>{busy ? "جارٍ الحفظ…" : form.id ? "حفظ التعديل" : "إضافة القسم"}</button>
          {form.id ? <button type="button" className={ghostBtn} onClick={() => reset(store.categories.length)}>إلغاء</button> : null}
        </div>
      </form>
      <div className="space-y-3">
        {store.categories.map((cat) => (
          <div key={cat.id} className="flex items-center gap-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-3">
            {categoryImage(cat) ? (
              <img src={categoryImage(cat) ?? ""} alt={cat.name} className="h-16 w-16 shrink-0 rounded-2xl object-cover" loading="lazy" decoding="async" />
            ) : (
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[var(--surface2)] text-[var(--gold)]" aria-label={`لا صورة لقسم ${cat.name}`}><Icon name="sofa" size={26} /></span>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-bold">{cat.name}</p>
              <p className="text-sm text-[var(--dim)]">{cat.description || "—"} · {cat.productCount} منتج · ترتيب {cat.sortOrder}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold"
                  onClick={() => {
                    setUpload(null);
                    setForm({ id: cat.id, name: cat.name, description: cat.description, imageAsset: cat.imageAsset, imageBlobKey: cat.imageBlobKey, sortOrder: cat.sortOrder });
                    formRef.current?.scrollIntoView({ behavior: "smooth" });
                  }}>
                  <Icon name="edit" size={15} /> تعديل
                </button>
                {confirmId === cat.id ? (
                  <ConfirmInline label="حذف القسم؟ (تبقى منتجاته)" onCancel={() => setConfirmId(null)}
                    onConfirm={async () => {
                      try { await api.deleteCategory({ token, id: cat.id }); setConfirmId(null); done("تم حذف القسم"); }
                      catch (e) { err(e); }
                    }} />
                ) : (
                  <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--danger)]/10 px-4 py-2 text-sm font-bold text-[var(--danger)]"
                    onClick={() => setConfirmId(cat.id)}>
                    <Icon name="trash" size={15} /> حذف
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
        {store.categories.length === 0 ? <EmptyState title="لا أقسام بعد" sub="أضف أول قسم من النموذج" /> : null}
      </div>
    </div>
  );
}

function AdminOffers({ admin, token, done, err }: { admin: AdminData } & AdminHelpers) {
  const empty = { id: null as number | null, title: "", body: "", imageBlobKey: null as string | null,
    videoBlobKey: null as string | null, priceNote: "", price: "", currency: "ريال يمني", showPrice: false,
    startsAt: "", endsAt: "", pinned: false, active: true, sortOrder: 0 };
  const [form, setForm] = useState(empty);
  const [image, setImage] = useState<{ dataBase64: string; mimeType: string; preview: string } | null>(null);
  const [video, setVideo] = useState<{ dataBase64: string; mimeType: string; preview: string; name: string } | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const activeCount = admin.offers.filter((o) => o.active && (!o.endsAt || o.endsAt >= today)).length;
  const expiredCount = admin.offers.filter((o) => o.endsAt && o.endsAt < today).length;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (form.title.trim().length < 2) { err(new Error("اكتب عنوان العرض")); return; }
    if (form.startsAt && form.endsAt && form.endsAt < form.startsAt) { err(new Error("تاريخ الانتهاء قبل تاريخ البداية")); return; }
    setBusy(true);
    try {
      let imageBlobKey = form.imageBlobKey;
      let videoBlobKey = form.videoBlobKey;
      if (image) {
        const res = await api.uploadImage({ token, dataBase64: image.dataBase64, mimeType: image.mimeType });
        imageBlobKey = res.key;
      }
      if (video) {
        const res = await api.uploadVideo({ token, dataBase64: video.dataBase64, mimeType: video.mimeType });
        videoBlobKey = res.key;
      }
      await api.saveOffer({ token, ...form, imageBlobKey, videoBlobKey,
        price: form.price.trim() === "" || Number(form.price) <= 0 ? null : Math.round(Number(form.price)) });
      setForm(empty); setImage(null); setVideo(null);
      done(form.id ? "تم حفظ تعديل العرض" : "تم نشر العرض في الموقع 🏷️");
    } catch (e2) { err(e2); } finally { setBusy(false); }
  }

  function edit(o: AdminData["offers"][number]) {
    setForm({ id: o.id, title: o.title, body: o.body, imageBlobKey: o.imageBlobKey,
      videoBlobKey: o.videoBlobKey, priceNote: o.priceNote,
      price: o.price == null ? "" : String(o.price), currency: o.currency, showPrice: o.showPrice,
      startsAt: o.startsAt, endsAt: o.endsAt, pinned: o.pinned, active: o.active, sortOrder: o.sortOrder });
    setImage(null); setVideo(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div>
      <div className="mb-5 grid grid-cols-3 gap-3 text-center">
        {[[String(admin.offers.length), "كل العروض"], [String(activeCount), "عرض ظاهر الآن"], [String(expiredCount), "عرض منتهٍ"]].map(([v, l]) => (
          <div key={l} className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="font-display text-3xl font-bold">{v}</p>
            <p className="text-sm font-semibold text-[var(--dim)]">{l}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <form onSubmit={save} className="h-fit space-y-4 rounded-[1.75rem] border-2 border-[var(--gold)]/60 bg-[var(--surface)] p-5">
          <h2 className="font-display text-2xl font-bold">{form.id ? "تعديل عرض" : "عرض جديد"}</h2>
          <Field label="عنوان العرض *">
            <input {...FIELDS.saveOffer.title} className={inputCls} value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="مثال: خصم على المجالس العربية" />
          </Field>
          <Field label="تفاصيل العرض">
            <textarea {...FIELDS.saveOffer.body} className={inputCls} rows={3} value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="اشرح العرض وشروطه باختصار" />
          </Field>
          <PriceFields price={form.price} currency={form.currency} showPrice={form.showPrice}
            onChange={(patch) => setForm({ ...form, ...patch })}
            hint="السعر اختياري: إن لم تكتبه أو أوقفت إظهاره لن يظهر أي سعر في العرض، ويمكنك إضافته أو تغييره أو حذفه لاحقًا من التعديل." />
          <Field label="نص الخصم أو ملاحظة السعر (اختياري — يظهر مع السعر عند تفعيل إظهاره)">
            <input {...FIELDS.saveOffer.priceNote} className={inputCls} value={form.priceNote}
              onChange={(e) => setForm({ ...form, priceNote: e.target.value })} placeholder="مثال: خصم 20% لفترة محدودة" />
          </Field>
          <Field label="صورة العرض (اختياري)">
            {image ? <img src={image.preview} alt="معاينة صورة العرض" className="mb-2 max-h-44 w-full rounded-2xl object-cover" />
              : form.imageBlobKey ? <p className="mb-2 flex items-center gap-2 rounded-2xl bg-[var(--surface2)] px-4 py-2.5 font-semibold"><Icon name="gallery" size={17} /> صورة محفوظة
                <button type="button" className="text-sm font-bold text-[var(--danger)]" onClick={() => setForm({ ...form, imageBlobKey: null })}>حذفها</button></p> : null}
            <label className={`${ghostBtn} cursor-pointer`}>
              <Icon name="camera" size={18} /> رفع صورة
              <input type="file" accept="image/*" className="hidden" aria-label="رفع صورة العرض"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  try { setImage(await fileToUpload(file)); } catch (e2) { err(e2); }
                }} />
            </label>
          </Field>
          <Field label="فيديو العرض (اختياري — يشغَّل صامتًا عند ظهوره)">
            {video ? <video src={video.preview} controls playsInline className="mb-2 max-h-44 w-full rounded-2xl bg-black" aria-label="معاينة فيديو العرض" />
              : form.videoBlobKey ? <p className="mb-2 flex items-center gap-2 rounded-2xl bg-[var(--surface2)] px-4 py-2.5 font-semibold"><Icon name="video" size={17} /> فيديو محفوظ
                <button type="button" className="text-sm font-bold text-[var(--danger)]" onClick={() => setForm({ ...form, videoBlobKey: null })}>حذفه</button></p> : null}
            <label className={`${ghostBtn} cursor-pointer`}>
              <Icon name="video" size={18} /> رفع فيديو
              <input type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" aria-label="رفع فيديو العرض"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  try { setVideo(await fileToVideoUpload(file)); } catch (e2) { err(e2); }
                }} />
            </label>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="يبدأ في (اختياري)">
              <input className={inputCls} type="date" value={form.startsAt} aria-label="تاريخ بداية العرض"
                onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
            </Field>
            <Field label="ينتهي في (اختياري — عدّاد للزوار)">
              <input className={inputCls} type="date" value={form.endsAt} aria-label="تاريخ انتهاء العرض"
                onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
            </Field>
          </div>
          <Field label="ترتيب الظهور (الأصغر أولًا)">
            <input {...FIELDS.saveOffer.sortOrder} className={inputCls} type="number" value={form.sortOrder}
              onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) || 0 })} />
          </Field>
          <div className="flex flex-wrap gap-5">
            <label className="flex cursor-pointer items-center gap-2 font-semibold">
              <input type="checkbox" checked={form.active} aria-label="مفعّل ويظهر للزوار" onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-6 w-6 shrink-0 accent-[#A87C36]" />
              العرض مفعّل
            </label>
            <label className="flex cursor-pointer items-center gap-2 font-semibold">
              <input type="checkbox" checked={form.pinned} aria-label="تثبيت العرض" onChange={(e) => setForm({ ...form, pinned: e.target.checked })} className="h-6 w-6 shrink-0 accent-[#A87C36]" />
              تثبيت بالأعلى 📌
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={`${goldBtn} flex-1`}>
              {busy ? "جارٍ الحفظ…" : form.id ? "حفظ التعديل" : "نشر العرض"}
            </button>
            {form.id ? <button type="button" className={ghostBtn} onClick={() => { setForm(empty); setImage(null); setVideo(null); }}>إلغاء</button> : null}
          </div>
        </form>

        <div className="space-y-4">
          {admin.offers.length === 0 ? (
            <EmptyState title="لا عروض بعد" sub="أنشئ أول عرض بصورة أو فيديو من النموذج وسيظهر في الرئيسية وصفحة العروض" />
          ) : admin.offers.map((o) => {
            const expired = !!o.endsAt && o.endsAt < today;
            const upcoming = !!o.startsAt && o.startsAt > today;
            return (
              <div key={o.id} className="overflow-hidden rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface)]">
                {o.videoUrl ? <VideoPlayer src={o.videoUrl} title={o.title} />
                  : o.imageUrl ? <img src={o.imageUrl} alt={o.title} className="max-h-56 w-full object-cover" loading="lazy" decoding="async" /> : null}
                <div className="p-4">
                  <p className="flex flex-wrap items-center gap-2 font-display text-xl font-bold">
                    {o.title}
                    {o.pinned ? <span className="rounded-full bg-[var(--surface2)] px-2.5 py-0.5 text-[11px] font-bold">📌 مثبت</span> : null}
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${expired ? "bg-[var(--danger)]/12 text-[var(--danger)]" : upcoming ? "bg-[var(--gold)]/25 text-[var(--accent-strong)]" : o.active ? "bg-[var(--cocoa)]/15 text-[var(--cocoa)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                      {expired ? "منتهٍ — مخفي عن الزوار" : upcoming ? `يبدأ ${o.startsAt}` : o.active ? "ظاهر للزوار" : "موقوف"}
                    </span>
                  </p>
                  {offerPriceText(o) ? <p className="mt-1 font-bold text-[var(--accent-strong)]">{offerPriceText(o)}{o.showPrice && o.price && o.priceNote ? ` · ${o.priceNote}` : ""}</p>
                    : o.price || o.priceNote ? <p className="mt-1 text-sm font-semibold text-[var(--dim)]">السعر مخفي عن الزوار</p> : null}
                  {o.body ? <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">{o.body}</p> : null}
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    {o.startsAt ? `من ${o.startsAt} ` : ""}{o.endsAt ? `حتى ${o.endsAt} · ${offerCountdown(o.endsAt) ?? ""}` : "بدون تاريخ انتهاء"}
                    {` · ترتيب ${o.sortOrder}`}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold" onClick={() => edit(o)}>
                      <Icon name="edit" size={15} /> تعديل
                    </button>
                    <button type="button" className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold"
                      onClick={async () => {
                        try {
                          await api.saveOffer({ token, id: o.id, title: o.title, body: o.body,
                            imageBlobKey: o.imageBlobKey, videoBlobKey: o.videoBlobKey, priceNote: o.priceNote,
                            price: o.price, currency: o.currency, showPrice: o.showPrice,
                            startsAt: o.startsAt, endsAt: expired ? "" : o.endsAt, pinned: o.pinned,
                            active: expired ? true : !o.active, sortOrder: o.sortOrder });
                          done(expired ? "تمت إعادة تفعيل العرض (أُزيل تاريخ الانتهاء)" : o.active ? "تم إيقاف العرض" : "تم تفعيل العرض");
                        } catch (e) { err(e); }
                      }}>
                      {expired ? "إعادة تفعيل" : o.active ? "إيقاف" : "تفعيل"}
                    </button>
                    {confirmId === o.id ? (
                      <ConfirmInline label="حذف العرض نهائيًا؟" onCancel={() => setConfirmId(null)}
                        onConfirm={async () => {
                          try { await api.deleteOffer({ token, id: o.id }); setConfirmId(null); done("تم حذف العرض"); }
                          catch (e) { err(e); }
                        }} />
                    ) : (
                      <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--danger)]/10 px-4 py-2 text-sm font-bold text-[var(--danger)]"
                        onClick={() => setConfirmId(o.id)}>
                        <Icon name="trash" size={15} /> حذف
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function AdminInquiries({ admin, token, done, err, whatsapp }: { admin: AdminData; whatsapp: string } & AdminHelpers) {
  const [filter, setFilter] = useState<"all" | OrderCardData["status"]>("all");
  const [search, setSearch] = useState("");
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const q = search.trim().toLowerCase();
  const list = admin.inquiries.filter((i) =>
    (filter === "all" || i.status === filter)
    && (!q || (i.orderNumber ?? "").toLowerCase().includes(q)
      || i.customerName.includes(search.trim()) || i.customerPhone.includes(search.trim())
      || i.productName.includes(search.trim())));
  return (
    <div className="mx-auto max-w-3xl">
      <label className="relative mb-4 block">
        <span className="sr-only">ابحث برقم الطلب أو الاسم أو الهاتف</span>
        <span className="absolute start-4 top-1/2 -translate-y-1/2 text-[var(--dim)]"><Icon name="search" size={18} /></span>
        <input className={`${inputCls} ps-11`} value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث برقم الطلب RAF-0001 أو الاسم أو الهاتف…" type="search" />
      </label>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="تصفية الطلبات">
        {([["all", "الكل"], ["review", "قيد المراجعة"], ["contacted", "تم التواصل"], ["completed", "مكتمل"], ["cancelled", "ملغي"]] as const).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setFilter(key)}
            className={`chip ${filter === key ? "is-active" : ""}`}>
            {label}
          </button>
        ))}
      </div>
      {list.length === 0 ? <EmptyState title="لا طلبات هنا" sub="طلبات الزبائن من صفحات المنتجات تظهر هنا" /> : (
        <div className="space-y-3">
          {list.map((i) => (
            <div key={i.id} className={`rounded-3xl border p-4 ${i.status === "review" ? "border-[var(--gold)] bg-[var(--surface2)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
              <p className="flex flex-wrap items-center gap-2 font-bold">
                {i.orderNumber ? (
                  <span dir="ltr" className="rounded-xl bg-[var(--walnut)] px-3 py-1 font-display text-lg font-bold tracking-widest text-[#D9B36A] ring-1 ring-[#B98A3E]">
                    🧾 {i.orderNumber}
                  </span>
                ) : null}
                {i.customerName}
                <span className={`rounded-full px-2.5 py-0.5 text-xs ${i.status === "review" ? "bg-[var(--gold)] text-[#3B2416]" : i.status === "cancelled" ? "bg-[var(--danger)]/15 text-[var(--danger)]" : "bg-[var(--cocoa)]/15 text-[var(--cocoa)]"}`}>
                  {ORDER_STATUS_LABELS[i.status]}
                </span>
                <span className="text-sm font-normal text-[var(--dim)]">{timeAgo(i.createdAt)}</span>
              </p>
              {i.productName ? <p className="mt-1 font-semibold text-[var(--accent-strong)]">عن: {i.productName}</p> : null}
              {i.message ? <p className="mt-1 leading-relaxed">{i.message}</p> : null}
              <p className="mt-1 text-sm text-[var(--dim)]">
                الهاتف: <span dir="ltr">{i.customerPhone}</span>
                {i.region ? <> · <span className="inline-flex items-center gap-1 font-bold text-[var(--accent-strong)]"><Icon name="pin" size={12} /> {i.region}</span></> : null}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <a href={`https://wa.me/${i.customerPhone.replace(/\D/g, "").replace(/^0/, "967")}?text=${encodeURIComponent(waCustomerReply({ customerName: i.customerName, productName: i.productName, message: i.message, orderNumber: i.orderNumber }))}`}
                  target="_blank" rel="noreferrer"
                  className="btn-wa px-4 text-sm">
                  <Icon name="whats" size={15} /> رد واتساب
                </a>
                <a href={`tel:${i.customerPhone}`} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-bold ring-1 ring-[var(--border)]">
                  <Icon name="phone" size={15} /> اتصال
                </a>
                <label className="flex items-center gap-2 text-sm font-bold">
                  الحالة:
                  <select className="rounded-full bg-[var(--surface)] px-3 py-2 font-bold ring-1 ring-[var(--border)]"
                    value={i.status} aria-label={`حالة الطلب ${i.orderNumber ?? i.id}`}
                    onChange={async (e) => {
                      const status = e.target.value as OrderCardData["status"];
                      try {
                        await api.setInquiryStatus({ token, id: i.id, status });
                        done(`تم تحديث حالة الطلب ${i.orderNumber ?? ""} إلى «${ORDER_STATUS_LABELS[status]}»`);
                      } catch (e2) { err(e2); }
                    }}>
                    {(Object.keys(ORDER_STATUS_LABELS) as OrderCardData["status"][]).map((st) => (
                      <option key={st} value={st}>{ORDER_STATUS_LABELS[st]}</option>
                    ))}
                  </select>
                </label>
                {confirmId === i.id ? (
                  <ConfirmInline label="حذف الطلب؟" onCancel={() => setConfirmId(null)}
                    onConfirm={async () => {
                      try { await api.deleteInquiry({ token, id: i.id }); setConfirmId(null); done("تم حذف الطلب"); }
                      catch (e) { err(e); }
                    }} />
                ) : (
                  <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--danger)]/10 px-4 py-2 text-sm font-bold text-[var(--danger)]"
                    onClick={() => setConfirmId(i.id)}>
                    <Icon name="trash" size={15} /> حذف
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="mt-4 text-center text-sm text-[var(--dim)]">واتساب المحل: <span dir="ltr">+{whatsapp.replace(/\D/g, "")}</span></p>
    </div>
  );
}

function AdminUsers({ admin, token, done, err, myId, focusUserId }:
  { admin: AdminData; myId: number; focusUserId: number | null } & AdminHelpers) {
  const [search, setSearch] = useState("");
  /* القادم من التحليلات المترابطة: نمرّر لبطاقة المستخدم ونبرزها */
  useEffect(() => {
    if (!focusUserId) return;
    setSearch("");
    const t = window.setTimeout(() => {
      document.getElementById(`admin-user-${focusUserId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => window.clearTimeout(t);
  }, [focusUserId]);
  const [confirm, setConfirm] = useState<{ id: number; action: string } | null>(null);
  const [newAdmin, setNewAdmin] = useState({ name: "", identifier: "", password: "" });
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [showNewAdmin, setShowNewAdmin] = useState(false);

  async function createAdmin(e: FormEvent) {
    e.preventDefault();
    if (newAdmin.name.trim().length < 2) { err(new Error("اكتب اسم المدير الجديد")); return; }
    if (newAdmin.identifier.trim().length < 3) { err(new Error("اكتب رقم هاتف المدير الجديد أو بريده")); return; }
    if (newAdmin.password.length < 6) { err(new Error("كلمة المرور المؤقتة ٦ أحرف على الأقل")); return; }
    setCreatingAdmin(true);
    try {
      const res = await api.createAdminAccount({ token, ...newAdmin });
      setNewAdmin({ name: "", identifier: "", password: "" });
      setShowNewAdmin(false);
      done(`تم إنشاء حساب المدير ${res.user.name} 👑 — أعطه كلمة المرور المؤقتة ليغيّرها بعد أول دخول`);
    } catch (e2) { err(e2); } finally { setCreatingAdmin(false); }
  }
  const list = admin.users.filter((u) =>
    !search.trim() || u.name.includes(search.trim()) || u.identifier.includes(search.trim())
    || u.region.includes(search.trim()));
  const followerIds = new Set(admin.followers.map((f) => f.id));
  const followerList = admin.followers.filter((f) =>
    !search.trim() || f.name.includes(search.trim()) || f.region.includes(search.trim()));

  async function run(action: string, userId: number, fn: () => Promise<unknown>, msg: string) {
    try { await fn(); setConfirm(null); done(msg); } catch (e) { err(e); }
    void action; void userId;
  }

  return (
    <div className="mx-auto max-w-3xl">
      <section className="mb-6 rounded-3xl border-2 border-[var(--gold)]/60 bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-2xl font-bold">
              <span className="text-[var(--accent-strong)]"><Icon name="crown" size={22} /></span> مديرو المحل
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
              أنشئ حساب مدير جديدًا مباشرة، أو رقِّ أي زبون من القائمة بالأسفل — المدير له كل الصلاحيات.
            </p>
          </div>
          <button type="button" className={showNewAdmin ? ghostBtn : goldBtn} aria-expanded={showNewAdmin}
            onClick={() => setShowNewAdmin((v) => !v)}>
            <Icon name="plus" size={18} /> {showNewAdmin ? "إغلاق النموذج" : "إضافة مدير جديد"}
          </button>
        </div>
        {showNewAdmin ? (
          <form onSubmit={createAdmin} className="mt-4 space-y-3">
            <Field label="اسم المدير الجديد *">
              <input {...FIELDS.createAdminAccount.name} className={inputCls} value={newAdmin.name} autoComplete="name"
                onChange={(e) => setNewAdmin({ ...newAdmin, name: e.target.value })} placeholder="مثال: محمد أحمد" />
            </Field>
            <Field label="رقم هاتفه أو بريده الإلكتروني * (هذا هو اسم دخوله)">
              <input {...FIELDS.createAdminAccount.identifier} className={inputCls} value={newAdmin.identifier}
                autoComplete="username" dir="ltr" style={{ textAlign: "right" }}
                onChange={(e) => setNewAdmin({ ...newAdmin, identifier: e.target.value })} placeholder="77xxxxxxx أو name@mail.com" />
            </Field>
            <Field label="كلمة مرور مؤقتة تضعها أنت *">
              <PasswordInput {...FIELDS.createAdminAccount.password} value={newAdmin.password}
                autoComplete="new-password"
                onChange={(e) => setNewAdmin({ ...newAdmin, password: e.target.value })} placeholder="٦ أحرف على الأقل" />
            </Field>
            <p className="text-sm leading-relaxed text-[var(--dim)]">
              أعطِ المدير الجديد رقم الدخول وكلمة المرور المؤقتة، وبعد أول دخول يغيّرها من «حسابي».
            </p>
            <button type="submit" disabled={creatingAdmin} className={`${goldBtn} w-full text-lg`}>
              <Icon name="crown" size={19} /> {creatingAdmin ? "جارٍ إنشاء حساب المدير…" : "إنشاء حساب المدير"}
            </button>
          </form>
        ) : null}
      </section>
      <label className="relative mb-4 block">
        <span className="sr-only">ابحث عن مستخدم</span>
        <span className="absolute start-4 top-1/2 -translate-y-1/2 text-[var(--dim)]"><Icon name="search" size={18} /></span>
        <input className={`${inputCls} ps-11`} value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث بالاسم أو رقم الهاتف أو البريد…" type="search" />
      </label>
      <section className="mb-6 rounded-3xl border border-[var(--gold)]/60 bg-[var(--surface)] p-4">
        <h2 className="flex items-center gap-2 font-display text-2xl font-bold">
          <span className="text-[var(--accent-strong)]"><Icon name="users" size={22} /></span>
          متابعو المحل ({admin.followers.length})
        </h2>
        <p className="mt-1 text-sm text-[var(--dim)]">صاحب الحساب متابع دائمًا للمحل — لا يوجد إلغاء متابعة.</p>
        {followerList.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--dim)]">لا متابعين مطابقين بعد.</p>
        ) : (
          <div className="mt-3 divide-y divide-[var(--border)]">
            {followerList.map((f) => (
              <div key={f.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={f.name} url={f.avatarUrl} size={42} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{f.name}{f.id === myId ? <span className="text-sm font-normal text-[var(--dim)]"> (أنت)</span> : null}</p>
                  <p className="text-sm text-[var(--dim)]">
                    انضم {new Date(f.joinedAt).toLocaleDateString("ar", { year: "numeric", month: "long", day: "numeric" })}
                    {" · "}يتابع منذ {new Date(f.followedAt).toLocaleDateString("ar", { year: "numeric", month: "long", day: "numeric" })}
                    {f.region ? <> · <span className="inline-flex items-center gap-1 font-bold text-[var(--accent-strong)]"><Icon name="pin" size={12} /> {f.region}</span></> : null}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-[var(--surface2)] px-3 py-1 text-xs font-bold text-[var(--accent-strong)]">متابع ✓</span>
              </div>
            ))}
          </div>
        )}
      </section>
      {list.length === 0 ? <EmptyState title="لا مستخدمين مطابقين" /> : (
        <div className="space-y-3">
          {list.map((u) => (
            <div key={u.id} id={`admin-user-${u.id}`}
              className={`scroll-mt-28 rounded-3xl border p-4 ${u.banned ? "border-[var(--danger)] bg-[var(--danger)]/5" : "border-[var(--border)] bg-[var(--surface)]"} ${focusUserId === u.id ? "shadow-[0_0_0_2px_#B98A3E]" : ""}`}>
              <div className="flex items-center gap-3">
                <Avatar name={u.name} url={u.avatarUrl} size={50} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    {u.name} {u.id === myId ? <span className="text-sm text-[var(--dim)]">(أنت)</span> : null}
                    {u.role === "admin" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--walnut)] px-2.5 py-0.5 text-xs text-[#D9B36A]">
                        <Icon name="crown" size={12} /> مدير
                      </span>
                    ) : <span className="rounded-full bg-[var(--surface2)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-strong)]">زبون</span>}
                    {followerIds.has(u.id) ? <span className="rounded-full bg-[var(--surface2)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-strong)]">متابع ✓</span> : null}
                    {u.banned ? <span className="rounded-full bg-[var(--danger)] px-2.5 py-0.5 text-xs font-bold text-white">محظور 🚫</span> : null}
                  </p>
                  <p className="text-sm text-[var(--dim)]">
                    <span dir="ltr">{u.identifier}</span> · انضم {new Date(u.createdAt).toLocaleDateString("ar", { year: "numeric", month: "long", day: "numeric" })}
                    {u.region ? <> · <span className="inline-flex items-center gap-1 font-bold text-[var(--accent-strong)]"><Icon name="pin" size={12} /> {u.region}</span></> : null}
                  </p>
                </div>
              </div>
              {u.id !== myId ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {u.role === "user" ? (
                    confirm?.id === u.id && confirm.action === "promote" ? (
                      <ConfirmInline label={`ترقية ${u.name} لمدير بكل الصلاحيات؟`} onCancel={() => setConfirm(null)}
                        onConfirm={() => void run("promote", u.id, () => api.setUserRole({ token, userId: u.id, role: "admin" }), `أصبح ${u.name} مديرًا بكل الصلاحيات 👑`)} />
                    ) : (
                      <button type="button" className="rounded-full bg-[var(--walnut)] px-4 py-2 text-sm font-bold text-[#D9B36A]"
                        onClick={() => setConfirm({ id: u.id, action: "promote" })}>
                        👑 ترقية لمدير
                      </button>
                    )
                  ) : confirm?.id === u.id && confirm.action === "demote" ? (
                    <ConfirmInline label={`تنزيل ${u.name} من مدير لزبون؟ سيفقد كل صلاحيات الإدارة`} onCancel={() => setConfirm(null)}
                      onConfirm={() => void run("demote", u.id, () => api.setUserRole({ token, userId: u.id, role: "user" }), `أصبح ${u.name} زبونًا عاديًا`)} />
                  ) : (
                    <button type="button" className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold"
                      onClick={() => setConfirm({ id: u.id, action: "demote" })}>
                      تنزيل لزبون
                    </button>
                  )}
                  {u.banned ? (
                    <button type="button" className="btn-wa px-4 text-sm"
                      onClick={() => void run("unban", u.id, () => api.banUser({ token, userId: u.id, banned: false }), `تم رفع الحظر عن ${u.name}`)}>
                      رفع الحظر
                    </button>
                  ) : confirm?.id === u.id && confirm.action === "ban" ? (
                    <ConfirmInline label={`حظر ${u.name}؟ لن يستطيع الدخول أو التفاعل`} onCancel={() => setConfirm(null)}
                      onConfirm={() => void run("ban", u.id, () => api.banUser({ token, userId: u.id, banned: true }), `تم حظر ${u.name} 🚫`)} />
                  ) : (
                    <button type="button" className="rounded-full bg-[var(--danger)]/12 px-4 py-2 text-sm font-bold text-[var(--danger)]"
                      onClick={() => setConfirm({ id: u.id, action: "ban" })}>
                      🚫 حظر
                    </button>
                  )}
                  {confirm?.id === u.id && confirm.action === "delete" ? (
                    <ConfirmInline label={`حذف حساب ${u.name} نهائيًا؟`} onCancel={() => setConfirm(null)}
                      onConfirm={() => void run("delete", u.id, () => api.deleteUser({ token, userId: u.id }), `تم حذف حساب ${u.name} نهائيًا`)} />
                  ) : (
                    <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--danger)]/12 px-4 py-2 text-sm font-bold text-[var(--danger)]"
                      onClick={() => setConfirm({ id: u.id, action: "delete" })}>
                      <Icon name="trash" size={15} /> حذف الحساب
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AdminModeration({ admin, token, done, err }: { admin: AdminData } & AdminHelpers) {
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [editBody, setEditBody] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState("");
  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-4 text-center text-sm text-[var(--dim)]">أحدث التعليقات في المتجر كله — راجعها واحذف أو أخفِ ما لا يناسب</p>
      {admin.moderation.length === 0 ? <EmptyState title="لا تعليقات بعد" sub="تعليقات الزبائن على المنشورات والمنتجات تظهر هنا" /> : (
        <div className="space-y-3">
          {admin.moderation.map((c) => (
            <div key={c.id} className={`rounded-3xl border p-4 ${c.hidden ? "border-dashed border-[var(--danger)] bg-[var(--danger)]/5" : "border-[var(--border)] bg-[var(--surface)]"}`}>
              <div className="flex items-start gap-3">
                <Avatar name={c.author.name} url={c.author.avatarUrl} size={42} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    {c.author.name}
                    {c.hidden ? <span className="rounded-full bg-[var(--danger)] px-2 py-0.5 text-[11px] text-white">مخفي</span> : null}
                    <span className="text-sm font-normal text-[var(--dim)]">{timeAgo(c.createdAt)}</span>
                  </p>
                  {editId === c.id ? (
                    <div className="mt-1.5">
                      <label>
                        <span className="sr-only">نص التعليق المعدّل</span>
                        <textarea {...FIELDS.adminEditComment.body} className={inputCls} rows={3} value={editBody}
                          onChange={(e) => { setEditBody(e.target.value); setEditError(""); }} />
                      </label>
                      {editError ? <p role="alert" className="mt-1.5 text-sm font-bold text-[var(--danger)]">{editError}</p> : null}
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" className={goldBtn} disabled={editBusy}
                          onClick={async () => {
                            if (!editBody.trim()) { setEditError("اكتب نص التعليق — لا يمكن حفظ تعليق فارغ"); return; }
                            setEditBusy(true);
                            try { await api.adminEditComment({ token, id: c.id, body: editBody }); setEditId(null); done("تم حفظ تعديل التعليق"); }
                            catch (e) { err(e); } finally { setEditBusy(false); }
                          }}>
                          {editBusy ? "جارٍ الحفظ…" : "حفظ التعديل"}
                        </button>
                        <button type="button" className={ghostBtn} disabled={editBusy} onClick={() => setEditId(null)}>إلغاء</button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-0.5 whitespace-pre-wrap break-words leading-relaxed">{c.body}</p>
                  )}
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    {c.targetType === "product" ? "على منتج" : "على منشور"}: {c.targetLabel}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold"
                      onClick={() => { setEditId(c.id); setEditBody(c.body); }}>
                      <Icon name="edit" size={15} /> تعديل
                    </button>
                    <button type="button" className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold"
                      onClick={async () => {
                        try {
                          await api.setCommentHidden({ token, id: c.id, hidden: !c.hidden });
                          done(c.hidden ? "تم إظهار التعليق" : "تم إخفاء التعليق عن الزوار");
                        } catch (e) { err(e); }
                      }}>
                      {c.hidden ? "إظهار" : "إخفاء"}
                    </button>
                    {confirmId === c.id ? (
                      <ConfirmInline label="حذف نهائي؟" onCancel={() => setConfirmId(null)}
                        onConfirm={async () => {
                          try { await api.deleteComment({ token, id: c.id }); setConfirmId(null); done("تم حذف التعليق"); }
                          catch (e) { err(e); }
                        }} />
                    ) : (
                      <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--danger)]/10 px-4 py-2 text-sm font-bold text-[var(--danger)]"
                        onClick={() => setConfirmId(c.id)}>
                        <Icon name="trash" size={15} /> حذف
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Admin pin picker: tap/click the map or drag the marker to the exact store
// spot, use the device GPS while standing at the store, or paste a Google
// Maps link / coordinates.
function PinPicker({ lat, lng, exact, onPick }: {
  lat: number; lng: number; exact: boolean;
  onPick: (lat: number, lng: number) => void;
}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const [paste, setPaste] = useState("");
  const [msg, setMsg] = useState("");
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!mapRef.current || leafletRef.current) return;
    let cancelled = false;
    let map: any = null;
    void loadLeaflet().then(() => {
    if (cancelled || !mapRef.current || leafletRef.current) return;
    map = L.map(mapRef.current, { scrollWheelZoom: true, attributionControl: true });
    map.attributionControl.setPrefix(false);
    map.setView([lat, lng], exact ? 17 : 15);
    leafletRef.current = map;
    addStoreTiles(map);
    const pin = L.divIcon({
      className: "lux-pin",
      html: `<div style="display:flex;flex-direction:column;align-items:center">
        <div style="width:46px;height:46px;border-radius:999px 999px 999px 4px;transform:rotate(-45deg);background:#3B2416;border:2.5px solid #B98A3E;display:flex;align-items:center;justify-content:center;box-shadow:0 10px 24px rgba(0,0,0,.45)">
          <span style="transform:rotate(45deg);font-family:Amiri,serif;font-size:26px;font-weight:bold;color:#D9B36A;line-height:1">ع</span>
        </div></div>`,
      iconSize: [46, 52], iconAnchor: [23, 50],
    });
    const marker = L.marker([lat, lng], { icon: pin, draggable: true }).addTo(map);
    markerRef.current = marker;
    marker.on("dragend", () => {
      const p = marker.getLatLng();
      onPickRef.current(p.lat, p.lng);
      setMsg("تم تحريك العلامة — اضغط «حفظ بيانات المحل» لتثبيتها للزوار");
    });
    map.on("click", (e: any) => {
      marker.setLatLng(e.latlng);
      onPickRef.current(e.latlng.lat, e.latlng.lng);
      setMsg("تم وضع العلامة هنا — اضغط «حفظ بيانات المحل» لتثبيتها للزوار");
    });
    });
    return () => { cancelled = true; if (map) map.remove(); leafletRef.current = null; markerRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the marker in sync when GPS / paste / manual fields move the pin.
  useEffect(() => {
    const marker = markerRef.current; const map = leafletRef.current;
    if (!marker || !map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const cur = marker.getLatLng();
    if (Math.abs(cur.lat - lat) > 1e-9 || Math.abs(cur.lng - lng) > 1e-9) {
      marker.setLatLng([lat, lng]);
      map.panTo([lat, lng]);
    }
  }, [lat, lng]);

  function useMyLocation() {
    if (!("geolocation" in navigator)) {
      setMsg("جهازك لا يدعم تحديد الموقع — حرّك العلامة يدويًا على الخريطة");
      return;
    }
    setLocating(true); setMsg("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onPick(pos.coords.latitude, pos.coords.longitude);
        leafletRef.current?.setView([pos.coords.latitude, pos.coords.longitude], 18);
        setMsg(`تم التقاط موقعك الحالي (الدقة ±${Math.round(pos.coords.accuracy)} متر) — اضغط «حفظ بيانات المحل» لتثبيته`);
      },
      () => {
        setLocating(false);
        setMsg("لم نتمكن من تحديد موقعك (ربما رفضت الإذن) — فعّل الموقع GPS واسمح للمتصفح، أو حرّك العلامة يدويًا");
      },
      { enableHighAccuracy: true, timeout: 20000 },
    );
  }

  function applyPaste() {
    const parsed = parseMapInput(paste);
    if (!parsed) {
      setMsg("لم أتعرف على الرابط — الصق رابط خرائط جوجل كاملًا أو اكتب الإحداثيات مثل: 15.347926, 44.181286");
      return;
    }
    onPick(parsed.lat, parsed.lng);
    leafletRef.current?.setView([parsed.lat, parsed.lng], 18);
    setPaste("");
    setMsg("تم وضع العلامة من الرابط — اضغط «حفظ بيانات المحل» لتثبيتها للزوار");
  }

  return (
    <div className="space-y-3">
      <div ref={mapRef} role="application"
        aria-label="خريطة تحديد موقع المحل الدقيق — اضغط على مكان المحل أو اسحب العلامة"
        className="lux-map z-0 h-[320px] w-full overflow-hidden rounded-2xl border border-[var(--border)]" />
      <p className="text-sm font-semibold leading-relaxed text-[var(--dim)]">
        {exact
          ? "✅ موقع المحل الدقيق مثبّت — الزوار يرون العلامة هنا بالضبط، وزر التنقل يرشدهم لهذه النقطة."
          : "العلامة الحالية تقريبية لمنطقة شارع ١٦ والقبة الخضراء. لتثبيت المكان الصحيح: اضغط على مكان المحل في الخريطة أو اسحب العلامة إليه، ثم احفظ."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={useMyLocation} disabled={locating} className={ghostBtn}>
          <Icon name="locate" size={18} /> {locating ? "جارٍ تحديد موقعك…" : "استخدم موقعي الحالي"}
        </button>
        <span className="self-center text-xs font-semibold text-[var(--dim)]">استخدمه وأنت واقف داخل المحل لأدق نتيجة</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <input className={`${inputCls} min-w-0 flex-1`} value={paste} dir="ltr" style={{ textAlign: "right" }}
          onChange={(e) => setPaste(e.target.value)}
          placeholder="الصق رابط خرائط جوجل أو الإحداثيات هنا"
          aria-label="رابط خرائط جوجل أو إحداثيات موقع المحل" />
        <button type="button" onClick={applyPaste} className={goldBtn}>
          <Icon name="pin" size={18} /> تثبيت من الرابط
        </button>
      </div>
      {msg ? <p role="status" className="rounded-2xl bg-[var(--surface2)] px-4 py-3 text-sm font-semibold">{msg}</p> : null}
    </div>
  );
}

function AdminSettings({ store, token, done, err }: { store: Store } & AdminHelpers) {
  const s = store.settings;
  const [form, setForm] = useState({
    storeName: s.storeName ?? "", slogan: s.slogan ?? "", address: s.address ?? "",
    phone: s.phone ?? "", whatsapp: s.whatsapp ?? "", hours: s.hours ?? "",
    facebook: s.facebook ?? "", about: s.about ?? "",
    mapQuery: s.mapQuery ?? "", mapLat: s.mapLat ?? "", mapLng: s.mapLng ?? "",
    mapPinExact: s.mapPinExact ?? "0", faq: s.faq ?? "",
  });
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value });

  const [siteOrigin] = useState(() => {
    try { return window.location.origin; } catch { return ""; }
  });

  return (
    <div className="mx-auto max-w-2xl space-y-4">
    <section className="space-y-3 rounded-[1.75rem] border border-[var(--gold)]/60 bg-[var(--surface)] p-6" aria-label="تسجيل الدخول عبر جوجل">
      <h2 className="flex items-center gap-2.5 font-display text-2xl font-bold"><GoogleG size={24} /> تسجيل الدخول عبر جوجل</h2>
      <p className="text-sm leading-relaxed text-[var(--dim)]">
        زر جوجل مركّب في نافذة الدخول. ليعمل فعليًا، أضف نطاق هذا الموقع كما هو في
        Google Cloud ضمن <span dir="ltr" className="font-semibold">Authorized JavaScript origins</span> لعميل
        OAuth الخاص بالمحل، ثم احفظ وانتظر دقائق.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code dir="ltr" className="min-w-0 flex-1 break-all rounded-xl bg-[var(--surface2)] px-4 py-3 text-left text-sm font-bold">
          {siteOrigin || "غير متاح من هذا المتصفح"}
        </code>
        <button type="button" className={ghostBtn} disabled={!siteOrigin}
          onClick={async () => {
            try { await navigator.clipboard.writeText(siteOrigin); done("تم نسخ نطاق الموقع — الصقه في Google Cloud"); }
            catch { err(new Error("تعذر النسخ التلقائي — انسخ النطاق يدويًا")); }
          }}>
          <Icon name="copy" size={17} /> نسخ النطاق
        </button>
      </div>
      <p className="text-[13px] leading-relaxed text-[var(--dim)]">
        معرّف العميل (Client ID): <span dir="ltr" className="break-all font-semibold">{GOOGLE_CLIENT_ID}</span>
      </p>
      <p className="text-[13px] leading-relaxed text-[var(--dim)]">
        ما دامت شاشة الموافقة في وضع الاختبار (Testing)، يدخل بجوجل حسابات الاختبار فقط؛
        بعد نشرها يدخل الجميع. الدخول بالهاتف/البريد يبقى متاحًا دائمًا.
      </p>
    </section>
    <form className="space-y-4 rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface)] p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try { await api.updateSettings({ token, settings: form }); done("تم حفظ بيانات المحل، ظهرت الآن في الموقع"); }
        catch (e2) { err(e2); } finally { setBusy(false); }
      }}>
      <h2 className="font-display text-2xl font-bold">بيانات المحل</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="اسم المحل"><input className={inputCls} value={form.storeName} onChange={set("storeName")} /></Field>
        <Field label="الشعار"><input className={inputCls} value={form.slogan} onChange={set("slogan")} /></Field>
      </div>
      <Field label="العنوان"><input className={inputCls} value={form.address} onChange={set("address")} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="رقم الاتصال"><input className={inputCls} value={form.phone} onChange={set("phone")} inputMode="tel" /></Field>
        <Field label="رقم واتساب (مع رمز الدولة)">
          <input className={inputCls} value={form.whatsapp} onChange={set("whatsapp")} inputMode="tel" placeholder="9677xxxxxxxx" />
        </Field>
      </div>
      <Field label="ساعات العمل (سطر لكل فترة)">
        <textarea className={inputCls} rows={3} value={form.hours} onChange={set("hours")} />
      </Field>
      <Field label="رابط صفحة فيسبوك">
        <input className={inputCls} value={form.facebook} onChange={set("facebook")} dir="ltr" style={{ textAlign: "right" }} />
      </Field>
      <Field label="نبذة عن المحل">
        <textarea className={inputCls} rows={4} value={form.about} onChange={set("about")} />
      </Field>
      <Field label="عنوان الخريطة والاتجاهات (يُبحث به في خرائط جوجل)">
        <input className={inputCls} value={form.mapQuery} onChange={set("mapQuery")} placeholder="العربي للمفروشات، شارع 16، القبة الخضراء، صنعاء" />
      </Field>
      <div>
        <span className="mb-1.5 block text-sm font-semibold">موقع المحل الدقيق على الخريطة</span>
        <PinPicker
          lat={Number(form.mapLat) || 15.347926}
          lng={Number(form.mapLng) || 44.181286}
          exact={form.mapPinExact === "1"}
          onPick={(lat, lng) => setForm((f) => ({
            ...f, mapLat: lat.toFixed(6), mapLng: lng.toFixed(6), mapPinExact: "1",
          }))}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="خط عرض علامة الخريطة">
          <input className={inputCls} value={form.mapLat} inputMode="decimal" dir="ltr" style={{ textAlign: "right" }}
            onChange={(e) => setForm((f) => ({ ...f, mapLat: e.target.value, mapPinExact: "1" }))} />
        </Field>
        <Field label="خط طول علامة الخريطة">
          <input className={inputCls} value={form.mapLng} inputMode="decimal" dir="ltr" style={{ textAlign: "right" }}
            onChange={(e) => setForm((f) => ({ ...f, mapLng: e.target.value, mapPinExact: "1" }))} />
        </Field>
      </div>
      <Field label="الأسئلة الشائعة (اختياري — كل سطر: السؤال | الإجابة، واتركه فارغًا للافتراضي)">
        <textarea className={inputCls} rows={4} value={form.faq} onChange={set("faq")}
          placeholder="كيف أطلب؟ | راسلنا واتساب وسنخدمك فورًا" />
      </Field>
      <button type="submit" disabled={busy} className={`${goldBtn} w-full`}>
        {busy ? "جارٍ الحفظ…" : "حفظ بيانات المحل"}
      </button>
    </form>
    </div>
  );
}


function AdminVideoAds({ admin, store, token, done, err }: { admin: AdminData; store: Store } & AdminHelpers) {
  const empty = { id: null as number | null, title: "", videoBlobKey: null as string | null,
    videoUrl: "", ctaLabel: "", ctaUrl: "", active: true, sortOrder: 0 };
  const [form, setForm] = useState(empty);
  const [video, setVideo] = useState<{ dataBase64: string; mimeType: string; preview: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const freq = store.settings.adsFrequency ?? "rarely";

  async function save(e: FormEvent) {
    e.preventDefault();
    if (form.title.trim().length < 2) { err(new Error("اكتب عنوان الإعلان")); return; }
    if (!video && !form.videoBlobKey && !form.videoUrl.trim()) { err(new Error("ارفع فيديو الإعلان أو ضع رابط فيديو مباشر")); return; }
    setBusy(true);
    try {
      let videoBlobKey = form.videoBlobKey;
      if (video) {
        const res = await api.uploadVideo({ token, dataBase64: video.dataBase64, mimeType: video.mimeType });
        videoBlobKey = res.key;
      }
      await api.saveVideoAd({ token, ...form, videoBlobKey });
      setForm(empty); setVideo(null);
      done(form.id ? "تم حفظ تعديل إعلان الفيديو" : "تمت إضافة إعلان الفيديو 🎬");
    } catch (e2) { err(e2); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="font-display text-2xl font-bold">متى تظهر إعلانات الفيديو للزوار؟</h2>
        <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
          الإعلان يظهر كبطاقة صغيرة أسفل الشاشة بصوت مكتوم مع زر إغلاق واضح، ولا يمنع التصفح أبدًا.
          المستخدم يستطيع إغلاقه أو اختيار «لا تُظهر مرة أخرى اليوم».
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="تكرار ظهور الإعلانات">
          {([["off", "إيقاف الإعلانات نهائيًا"], ["rarely", "نادرًا (مرة باليوم كحد أقصى)"], ["sometimes", "أحيانًا (مرة كل زيارة)"]] as const).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={freq === key}
              onClick={async () => {
                try { await api.updateSettings({ token, settings: { adsFrequency: key } }); done("تم حفظ إعداد ظهور الإعلانات"); }
                catch (e2) { err(e2); }
              }}
              className={`chip ${freq === key ? "is-active" : ""}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <form onSubmit={save} className="h-fit space-y-4 rounded-[1.75rem] border-2 border-[var(--gold)]/60 bg-[var(--surface)] p-5">
          <h2 className="font-display text-2xl font-bold">{form.id ? "تعديل إعلان فيديو" : "إعلان فيديو جديد"}</h2>
          <Field label="عنوان الإعلان *">
            <input {...FIELDS.saveVideoAd.title} className={inputCls} value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="مثال: تشكيلة المجالس الجديدة وصلت" />
          </Field>
          <Field label="فيديو الإعلان (رفع من جهازك)">
            {video ? (
              <span className="block">
                <video src={video.preview} controls playsInline className="max-h-48 w-full rounded-2xl bg-black" aria-label="معاينة فيديو الإعلان" />
                <button type="button" className="mt-1 text-sm font-bold text-[var(--danger)]" onClick={() => setVideo(null)}>إزالة الفيديو المختار</button>
              </span>
            ) : form.videoBlobKey ? (
              <span className="flex items-center gap-3 rounded-2xl bg-[var(--surface2)] px-4 py-3 font-semibold">
                <Icon name="video" size={19} /> فيديو محفوظ
                <button type="button" className="text-sm font-bold text-[var(--danger)]" onClick={() => setForm({ ...form, videoBlobKey: null })}>حذفه</button>
              </span>
            ) : null}
            <label className={`${ghostBtn} mt-2 cursor-pointer`}>
              <Icon name="video" size={18} /> رفع فيديو (MP4)
              <input type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" aria-label="رفع فيديو الإعلان"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  try { setVideo(await fileToVideoUpload(file)); } catch (e2) { err(e2); }
                }} />
            </label>
          </Field>
          <Field label="أو رابط فيديو مباشر (MP4)">
            <input {...FIELDS.saveVideoAd.videoUrl} className={inputCls} value={form.videoUrl} dir="ltr" style={{ textAlign: "right" }}
              onChange={(e) => setForm({ ...form, videoUrl: e.target.value })} placeholder="https://…/ad.mp4" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="نص الزر (اختياري)">
              <input {...FIELDS.saveVideoAd.ctaLabel} className={inputCls} value={form.ctaLabel}
                onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })} placeholder="اسأل واتساب" />
            </Field>
            <Field label="رابط الزر (اختياري)">
              <input {...FIELDS.saveVideoAd.ctaUrl} className={inputCls} value={form.ctaUrl} dir="ltr" style={{ textAlign: "right" }}
                onChange={(e) => setForm({ ...form, ctaUrl: e.target.value })} placeholder="https://wa.me/…" />
            </Field>
          </div>
          <label className="flex cursor-pointer items-center gap-2 font-semibold">
            <input type="checkbox" checked={form.active} aria-label="مفعّل ويظهر للزوار" onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-6 w-6 shrink-0 accent-[#A87C36]" />
            الإعلان مفعّل ويظهر للزوار
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={`${goldBtn} flex-1`}>
              {busy ? "جارٍ الحفظ…" : form.id ? "حفظ التعديل" : "إضافة الإعلان"}
            </button>
            {form.id ? <button type="button" className={ghostBtn} onClick={() => { setForm(empty); setVideo(null); }}>إلغاء</button> : null}
          </div>
        </form>

        <div className="space-y-4">
          {admin.videoAds.length === 0 ? (
            <EmptyState title="لا إعلانات فيديو بعد" sub="ارفع أول إعلان فيديو من النموذج وسيظهر للزوار أحيانًا دون إزعاج" />
          ) : admin.videoAds.map((ad) => (
            <div key={ad.id} className="overflow-hidden rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface)]">
              {ad.videoUrl ? <VideoPlayer src={ad.videoUrl} title={ad.title} /> : null}
              <div className="flex flex-wrap items-center gap-2 p-4">
                <p className="min-w-0 flex-1 font-bold">{ad.title}
                  <span className={`ms-2 rounded-full px-2.5 py-0.5 text-xs font-bold ${ad.active ? "bg-[var(--cocoa)]/15 text-[var(--cocoa)]" : "bg-[var(--danger)]/12 text-[var(--danger)]"}`}>
                    {ad.active ? "مفعّل" : "موقوف"}
                  </span>
                </p>
                <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold"
                  onClick={async () => {
                    try {
                      await api.saveVideoAd({ token, id: ad.id, title: ad.title, videoBlobKey: ad.videoBlobKey,
                        videoUrl: ad.externalUrl, ctaLabel: ad.ctaLabel, ctaUrl: ad.ctaUrl,
                        active: !ad.active, sortOrder: ad.sortOrder });
                      done(ad.active ? "تم إيقاف الإعلان" : "تم تفعيل الإعلان");
                    } catch (e2) { err(e2); }
                  }}>
                  {ad.active ? "إيقاف" : "تفعيل"}
                </button>
                <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold"
                  onClick={() => { setForm({ id: ad.id, title: ad.title, videoBlobKey: ad.videoBlobKey, videoUrl: ad.externalUrl, ctaLabel: ad.ctaLabel, ctaUrl: ad.ctaUrl, active: ad.active, sortOrder: ad.sortOrder }); setVideo(null); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                  <Icon name="edit" size={15} /> تعديل
                </button>
                {confirmId === ad.id ? (
                  <ConfirmInline label="حذف الإعلان نهائيًا؟" onCancel={() => setConfirmId(null)}
                    onConfirm={async () => {
                      try { await api.deleteVideoAd({ token, id: ad.id }); setConfirmId(null); done("تم حذف إعلان الفيديو"); }
                      catch (e2) { err(e2); }
                    }} />
                ) : (
                  <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--danger)]/10 px-4 py-2 text-sm font-bold text-[var(--danger)]"
                    onClick={() => setConfirmId(ad.id)}>
                    <Icon name="trash" size={15} /> حذف
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function AdminBookings({ admin, token, done, err, whatsapp }: { admin: AdminData; whatsapp: string } & AdminHelpers) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const labels: Record<string, string> = { new: "قيد المراجعة", confirmed: "تم التواصل / مؤكد", cancelled: "ملغي", done: "مكتمل — تمت الزيارة" };
  const q = search.trim().toLowerCase();
  const list = admin.bookings.filter((b) =>
    (filter === "all" || b.status === filter)
    && (!q || (b.orderNumber ?? "").toLowerCase().includes(q)
      || b.customerName.includes(search.trim()) || b.customerPhone.includes(search.trim())));
  async function setStatus(id: number, status: "new" | "confirmed" | "cancelled" | "done") {
    try { await api.setBookingStatus({ token, id, status }); done(`تم تحديث الحجز: ${labels[status]}`); }
    catch (e) { err(e); }
  }
  return (
    <div>
      <label className="relative mb-4 block">
        <span className="sr-only">ابحث برقم الطلب أو الاسم أو الهاتف</span>
        <span className="absolute start-4 top-1/2 -translate-y-1/2 text-[var(--dim)]"><Icon name="search" size={18} /></span>
        <input className={`${inputCls} ps-11`} value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث برقم الطلب RAF-0001 أو الاسم أو الهاتف…" type="search" />
      </label>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="تصفية الحجوزات">
        {[["all", "الكل"], ["new", "قيد المراجعة"], ["confirmed", "تم التواصل"], ["done", "مكتمل"], ["cancelled", "ملغي"]].map(([key, label]) => (
          <button key={key} type="button" onClick={() => setFilter(key ?? "all")}
            className={`chip ${filter === key ? "is-active" : ""}`}>
            {label}
          </button>
        ))}
      </div>
      {list.length === 0 ? <EmptyState title="لا حجوزات هنا" sub="حجوزات زيارة المحل من الزوار ستظهر هنا" /> : (
        <div className="space-y-3">
          {list.map((b) => (
            <div key={b.id} className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex flex-wrap items-center gap-2">
                {b.orderNumber ? (
                  <span dir="ltr" className="rounded-xl bg-[var(--walnut)] px-3 py-1 font-display text-lg font-bold tracking-widest text-[#D9B36A] ring-1 ring-[#B98A3E]">
                    🧾 {b.orderNumber}
                  </span>
                ) : null}
                <p className="font-display text-lg font-bold">{b.customerName}</p>
                <span className={`rounded-full px-3 py-0.5 text-xs font-bold ${b.status === "new" ? "bg-[var(--gold)]/25 text-[var(--accent-strong)]" : b.status === "confirmed" ? "bg-[var(--cocoa)]/15 text-[var(--cocoa)]" : b.status === "cancelled" ? "bg-[var(--danger)]/12 text-[var(--danger)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                  {labels[b.status]}
                </span>
                <span className="text-sm text-[var(--dim)]">{timeAgo(b.createdAt)}</span>
              </div>
              <p className="mt-1 font-semibold">
                📅 {b.visitDate}{b.visitTime ? ` — ${b.visitTime}` : ""}{b.interest ? ` · يهمه: ${b.interest}` : ""}
              </p>
              <p className="text-sm text-[var(--dim)]">
                الهاتف: <span dir="ltr">{b.customerPhone}</span>
                {b.region ? <> · <span className="inline-flex items-center gap-1 font-bold text-[var(--accent-strong)]"><Icon name="pin" size={12} /> {b.region}</span></> : null}
                {b.note ? ` · ${b.note}` : ""}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={waLink(b.customerPhone.startsWith("967") ? b.customerPhone : `967${b.customerPhone.replace(/^0/, "")}`,
                  waBookingReply({ customerName: b.customerName, date: b.visitDate, time: b.visitTime, interest: b.interest, orderNumber: b.orderNumber }))}
                  target="_blank" rel="noreferrer"
                  className="btn-wa px-4 text-sm">
                  <Icon name="whats" size={15} /> واتساب الزبون
                </a>
                {b.status !== "confirmed" ? (
                  <button type="button" className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold" onClick={() => void setStatus(b.id, "confirmed")}>تأكيد الحجز</button>
                ) : null}
                {b.status !== "done" ? (
                  <button type="button" className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold" onClick={() => void setStatus(b.id, "done")}>تمت الزيارة</button>
                ) : null}
                {b.status !== "cancelled" ? (
                  <button type="button" className="rounded-full bg-[var(--danger)]/10 px-4 py-2 text-sm font-bold text-[var(--danger)]" onClick={() => void setStatus(b.id, "cancelled")}>إلغاء</button>
                ) : null}
                {confirmId === b.id ? (
                  <ConfirmInline label="حذف الحجز نهائيًا؟" onCancel={() => setConfirmId(null)}
                    onConfirm={async () => {
                      try { await api.deleteBooking({ token, id: b.id }); setConfirmId(null); done("تم حذف الحجز"); } catch (e) { err(e); }
                    }} />
                ) : (
                  <button type="button" aria-label="حذف الحجز" className="inline-flex items-center gap-1 rounded-full bg-[var(--danger)]/10 px-4 py-2 text-sm font-bold text-[var(--danger)]"
                    onClick={() => setConfirmId(b.id)}>
                    <Icon name="trash" size={15} /> حذف
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="mt-4 text-center text-sm text-[var(--dim)]">رقم واتساب المحل: <span dir="ltr">+{whatsapp.replace(/\D/g, "")}</span></p>
    </div>
  );
}

function AdminGallery({ admin, token, done, err }: { admin: AdminData } & AdminHelpers) {
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  return (
    <div>
      <div className="mb-6 rounded-[1.75rem] border-2 border-[var(--gold)]/60 bg-[var(--surface)] p-5">
        <h2 className="font-display text-2xl font-bold">إضافة صور لجولة المحل</h2>
        <p className="mt-1 text-sm text-[var(--dim)]">ارفع صورًا من داخل المحل وتشكيلاتك، وستظهر للزوار في صفحة «جولة المحل» بشكل أنيق.</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <Field label="وصف الصورة (اختياري — يطبق على الصور المرفوعة الآن)">
              <input {...FIELDS.saveGalleryPhoto.caption} className={inputCls} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="مثال: ركن المجالس العربية" />
            </Field>
          </div>
          <label className={`${goldBtn} cursor-pointer`}>
            <Icon name="camera" size={18} /> {busy ? "جارٍ الرفع…" : "رفع صور من جهازك"}
            <input type="file" accept="image/*" multiple className="hidden" aria-label="رفع صور جولة المحل" disabled={busy}
              onChange={async (e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (!files.length) return;
                setBusy(true);
                try {
                  for (const file of files) {
                    const up = await fileToUpload(file);
                    const res = await api.uploadImage({ token, dataBase64: up.dataBase64, mimeType: up.mimeType });
                    await api.saveGalleryPhoto({ token, id: null, imageBlobKey: res.key, caption, sortOrder: admin.gallery.length });
                  }
                  setCaption("");
                  done(`تمت إضافة ${files.length} صورة إلى جولة المحل 🖼️`);
                } catch (e2) { err(e2); } finally { setBusy(false); }
              }} />
          </label>
        </div>
      </div>
      {admin.gallery.length === 0 ? (
        <EmptyState title="لا صور في الجولة بعد" sub="ارفع أول صور من محلك وستظهر للزوار فورًا" />
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:gap-4 md:grid-cols-4">
          {admin.gallery.map((g) => (
            <div key={g.id} className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)]">
              {g.imageUrl ? <img src={g.imageUrl} alt={g.caption || "صورة من جولة المحل"} className="aspect-[4/3] w-full object-cover" loading="lazy" decoding="async" /> : null}
              <div className="p-3">
                <p className="truncate text-sm font-semibold">{g.caption || "بدون وصف"}</p>
                {confirmId === g.id ? (
                  <div className="mt-2"><ConfirmInline label="حذف الصورة؟" onCancel={() => setConfirmId(null)}
                    onConfirm={async () => {
                      try { await api.deleteGalleryPhoto({ token, id: g.id }); setConfirmId(null); done("تم حذف الصورة من الجولة"); }
                      catch (e) { err(e); }
                    }} /></div>
                ) : (
                  <button type="button" className="mt-2 inline-flex items-center gap-1 rounded-full bg-[var(--danger)]/10 px-4 py-2 text-sm font-bold text-[var(--danger)]"
                    onClick={() => setConfirmId(g.id)}>
                    <Icon name="trash" size={15} /> حذف
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


function AdminRatings({ admin, store, token, done, err }: { admin: AdminData; store: Store } & AdminHelpers) {
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [editStars, setEditStars] = useState(5);
  const [editReview, setEditReview] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const rated = [...store.products].filter((prod) => prod.ratingCount > 0)
    .sort((a, b) => b.ratingAvg - a.ratingAvg);
  return (
    <div className="space-y-6">
      <div className="rounded-[1.75rem] border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="mb-3 font-display text-2xl font-bold">متوسط تقييم المنتجات ⭐</h2>
        {rated.length === 0 ? <p className="text-sm text-[var(--dim)]">لا تقييمات على المنتجات بعد — ستظهر هنا فور تقييم الزبائن</p> : (
          <div className="space-y-2">
            {rated.map((prod) => (
              <div key={prod.id} className="flex flex-wrap items-center gap-3 border-b border-[var(--border)] py-2.5 last:border-0">
                <p className="min-w-0 flex-1 font-bold">{prod.name}</p>
                <Stars value={prod.ratingAvg} size={16} />
                <span className="font-bold">{prod.ratingAvg}</span>
                <span className="text-sm text-[var(--dim)]">({prod.ratingCount} تقييم)</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div>
        <h2 className="mb-3 font-display text-2xl font-bold">كل التقييمات والآراء</h2>
        {admin.ratings.length === 0 ? (
          <EmptyState title="لا تقييمات بعد" sub="تقييمات الزبائن بالنجوم وآراؤهم ستظهر هنا للإشراف" />
        ) : (
          <div className="space-y-3">
            {admin.ratings.map((r) => (
              <div key={r.id} className={`flex gap-3 rounded-3xl border p-4 ${r.hidden ? "border-dashed border-[var(--danger)] bg-[var(--surface)] opacity-80" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                <Avatar name={r.author.name} url={r.author.avatarUrl} size={42} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    {r.author.name} <Stars value={r.stars} size={15} />
                    {r.hidden ? <span className="rounded-full bg-[var(--danger)] px-2 py-0.5 text-[11px] font-bold text-white">مخفي</span> : null}
                  </p>
                  <p className="text-sm text-[var(--dim)]">
                    {r.targetType === "product" ? "منتج" : r.targetType === "post" ? "منشور" : "صورة"}: {r.targetLabel} · {timeAgo(r.createdAt)}
                  </p>
                  {editId === r.id ? (
                    <div className="mt-2">
                      <div className="flex items-center gap-1" role="radiogroup" aria-label="عدد النجوم المعدّل">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button key={n} type="button" role="radio" aria-checked={editStars === n}
                            aria-label={`${n} ${n === 1 ? "نجمة" : "نجوم"}`} onClick={() => setEditStars(n)}
                            className={`flex h-11 w-10 items-center justify-center transition active:scale-90 ${editStars >= n ? "text-[#C08A2D]" : "text-[var(--border)]"}`}>
                            <Icon name="star" size={26} />
                          </button>
                        ))}
                        <span className="ms-1 font-bold">{editStars} من ٥</span>
                      </div>
                      <label className="mt-1 block">
                        <span className="sr-only">نص الرأي المعدّل</span>
                        <textarea {...FIELDS.adminEditRating.review} className={inputCls} rows={2} value={editReview}
                          onChange={(e) => setEditReview(e.target.value)} placeholder="نص الرأي المكتوب (يمكن تركه فارغًا)" />
                      </label>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" className={goldBtn} disabled={editBusy}
                          onClick={async () => {
                            setEditBusy(true);
                            try { await api.adminEditRating({ token, id: r.id, stars: editStars, review: editReview }); setEditId(null); done("تم حفظ تعديل التقييم"); }
                            catch (e) { err(e); } finally { setEditBusy(false); }
                          }}>
                          {editBusy ? "جارٍ الحفظ…" : "حفظ التعديل"}
                        </button>
                        <button type="button" className={ghostBtn} disabled={editBusy} onClick={() => setEditId(null)}>إلغاء</button>
                      </div>
                    </div>
                  ) : r.review ? <p className="mt-1 leading-relaxed">{r.review}</p> : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold"
                      onClick={() => { setEditId(r.id); setEditStars(r.stars); setEditReview(r.review); }}>
                      <Icon name="edit" size={15} /> تعديل
                    </button>
                    <button type="button" className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-bold"
                      onClick={async () => {
                        try { await api.setRatingHidden({ token, id: r.id, hidden: !r.hidden }); done(r.hidden ? "تم إظهار التقييم" : "تم إخفاء التقييم"); }
                        catch (e) { err(e); }
                      }}>
                      {r.hidden ? "إظهار" : "إخفاء"}
                    </button>
                    {confirmId === r.id ? (
                      <ConfirmInline label="حذف التقييم نهائيًا؟" onCancel={() => setConfirmId(null)}
                        onConfirm={async () => {
                          try { await api.deleteRating({ token, id: r.id }); setConfirmId(null); done("تم حذف التقييم"); }
                          catch (e) { err(e); }
                        }} />
                    ) : (
                      <button type="button" className="inline-flex items-center gap-1 rounded-full bg-[var(--danger)]/10 px-4 py-2 text-sm font-bold text-[var(--danger)]"
                        onClick={() => setConfirmId(r.id)}>
                        <Icon name="trash" size={15} /> حذف التقييم
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
