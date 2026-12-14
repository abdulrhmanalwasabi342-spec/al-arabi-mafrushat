// Postgres equivalent of the artifact's SQLite schema (same tables,
// columns and defaults), in its own `mafrushat` schema so it never
// collides with or wipes the previous live site's public tables.
import {
  customType, integer, pgSchema, serial, text, timestamp, uniqueIndex,
} from "drizzle-orm/pg-core";

const shop = pgSchema("mafrushat");
const ts = (name: string) =>
  timestamp(name, { withTimezone: true }).notNull().defaultNow();

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

export const users = shop.table("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  identifier: text("identifier").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  salt: text("salt").notNull(),
  role: text("role", { enum: ["admin", "user"] }).notNull().default("user"),
  phone: text("phone").notNull().default(""),
  region: text("region").notNull().default(""),
  banned: integer("banned").notNull().default(0),
  avatarBlobKey: text("avatar_blob_key"),
  googleSub: text("google_sub").unique(),
  createdAt: ts("created_at"),
});

export const sessions = shop.table("sessions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: ts("created_at"),
});

export const categories = shop.table("categories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  imageAsset: text("image_asset"),
  imageBlobKey: text("image_blob_key"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: ts("created_at"),
});

export const products = shop.table("products", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  categoryId: integer("category_id"),
  description: text("description").notNull().default(""),
  price: integer("price"),
  currency: text("currency").notNull().default("ريال يمني"),
  showPrice: integer("show_price").notNull().default(1),
  imageAsset: text("image_asset"),
  imageBlobKey: text("image_blob_key"),
  videoBlobKey: text("video_blob_key"),
  featured: integer("featured").notNull().default(0),
  available: integer("available").notNull().default(1),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
});

export const offers = shop.table("offers", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  imageBlobKey: text("image_blob_key"),
  videoBlobKey: text("video_blob_key"),
  priceNote: text("price_note").notNull().default(""),
  price: integer("price"),
  currency: text("currency").notNull().default("ريال يمني"),
  showPrice: integer("show_price").notNull().default(0),
  startsAt: text("starts_at").notNull().default(""),
  endsAt: text("ends_at").notNull().default(""),
  pinned: integer("pinned").notNull().default(0),
  active: integer("active").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: ts("created_at"),
});

export const settings = shop.table("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const favorites = shop.table("favorites", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  productId: integer("product_id").notNull(),
  createdAt: ts("created_at"),
});

export const inquiries = shop.table("inquiries", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  productId: integer("product_id"),
  productName: text("product_name").notNull().default(""),
  customerName: text("customer_name").notNull().default(""),
  customerPhone: text("customer_phone").notNull().default(""),
  region: text("region").notNull().default(""),
  message: text("message").notNull().default(""),
  status: text("status", { enum: ["review", "contacted", "completed", "cancelled"] }).notNull().default("review"),
  createdAt: ts("created_at"),
});

export const posts = shop.table("posts", {
  id: serial("id").primaryKey(),
  authorId: integer("author_id").notNull(),
  categoryId: integer("category_id"),
  text: text("text").notNull().default(""),
  imageAsset: text("image_asset"),
  imageBlobKey: text("image_blob_key"),
  videoBlobKey: text("video_blob_key"),
  price: integer("price"),
  currency: text("currency").notNull().default("ريال يمني"),
  showPrice: integer("show_price").notNull().default(0),
  pinned: integer("pinned").notNull().default(0),
  hidden: integer("hidden").notNull().default(0),
  createdAt: ts("created_at"),
});

export const reactions = shop.table("reactions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  targetType: text("target_type", { enum: ["post", "product", "comment", "offer"] }).notNull(),
  targetId: integer("target_id").notNull(),
  kind: text("kind", { enum: ["like", "love", "wow", "haha", "sad"] }).notNull(),
  createdAt: ts("created_at"),
});

export const comments = shop.table("comments", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  targetType: text("target_type", { enum: ["post", "product", "offer"] }).notNull(),
  targetId: integer("target_id").notNull(),
  parentId: integer("parent_id"),
  body: text("body").notNull(),
  hidden: integer("hidden").notNull().default(0),
  createdAt: ts("created_at"),
});

export const notifications = shop.table("notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  kind: text("kind").notNull(),
  text: text("text").notNull(),
  isRead: integer("is_read").notNull().default(0),
  createdAt: ts("created_at"),
});

export const videoAds = shop.table("video_ads", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  videoBlobKey: text("video_blob_key"),
  videoUrl: text("video_url").notNull().default(""),
  ctaLabel: text("cta_label").notNull().default(""),
  ctaUrl: text("cta_url").notNull().default(""),
  active: integer("active").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: ts("created_at"),
});

export const follows = shop.table("follows", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().unique(),
  createdAt: ts("created_at"),
});

export const bookings = shop.table("bookings", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone").notNull(),
  region: text("region").notNull().default(""),
  visitDate: text("visit_date").notNull(),
  visitTime: text("visit_time").notNull().default(""),
  interest: text("interest").notNull().default(""),
  note: text("note").notNull().default(""),
  status: text("status", { enum: ["new", "confirmed", "cancelled", "done"] }).notNull().default("new"),
  createdAt: ts("created_at"),
});

export const galleryPhotos = shop.table("gallery_photos", {
  id: serial("id").primaryKey(),
  imageBlobKey: text("image_blob_key").notNull(),
  caption: text("caption").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: ts("created_at"),
});

export const ratings = shop.table("ratings", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  targetType: text("target_type", { enum: ["product", "post", "gallery", "offer"] }).notNull(),
  targetId: integer("target_id").notNull(),
  stars: integer("stars").notNull(),
  review: text("review").notNull().default(""),
  hidden: integer("hidden").notNull().default(0),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
});

export const orders = shop.table("orders", {
  id: serial("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  kind: text("kind", { enum: ["product", "curtain", "booking"] }).notNull().default("product"),
  refKind: text("ref_kind", { enum: ["inquiry", "booking"] }).notNull().default("inquiry"),
  refId: integer("ref_id"),
  userId: integer("user_id"),
  customerName: text("customer_name").notNull().default(""),
  customerPhone: text("customer_phone").notNull().default(""),
  title: text("title").notNull().default(""),
  details: text("details").notNull().default(""),
  priceText: text("price_text").notNull().default(""),
  status: text("status", { enum: ["review", "contacted", "completed", "cancelled"] }).notNull().default("review"),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
});

export const seenItems = shop.table("seen_items", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  itemType: text("item_type", { enum: ["product", "post", "offer"] }).notNull(),
  itemId: integer("item_id").notNull(),
  createdAt: ts("created_at"),
}, (t) => [uniqueIndex("seen_items_user_item").on(t.userId, t.itemType, t.itemId)]);

// Web Push subscriptions (phone notifications for admins on new
// orders/inquiries/bookings/comments/registrations). Additive.
export const pushSubscriptions = shop.table("push_subscriptions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  endpoint: text("endpoint").notNull().unique(),
  keys: text("keys").notNull().default("{}"),
  createdAt: ts("created_at"),
});

// Uploaded media (the artifact's ctx.blobs), stored in Postgres.
export const mediaBlobs = shop.table("media_blobs", {
  key: text("key").primaryKey(),
  contentType: text("content_type").notNull(),
  data: bytea("data").notNull(),
  createdAt: ts("created_at"),
});
