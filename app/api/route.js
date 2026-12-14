import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { q, ensureDb } from '@/lib/db';
import { createSession, currentUser, logActivity } from '@/lib/auth';

export const dynamic = 'force-dynamic';
const json = (data, status = 200) => NextResponse.json(data, { status });
const err = (msg, status = 400) => json({ error: msg }, status);
const TT = ['product', 'post', 'offer'];

async function settingsMap() {
  const { rows } = await q('SELECT key,value FROM settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

async function bootstrap(user) {
  const cats = await q('SELECT * FROM categories ORDER BY sort,id');
  const prods = await q(`SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id
       WHERE p.hidden=false ORDER BY p.featured DESC, p.id DESC`);
  const posts = await q(`SELECT p.*, c.name AS category_name FROM posts p LEFT JOIN categories c ON c.id=p.category_id
       WHERE p.hidden=false ORDER BY p.pinned DESC, p.id DESC`);
  const offers = await q('SELECT * FROM offers WHERE hidden=false ORDER BY id DESC');
  const comments = await q(`SELECT cm.*, u.name AS user_name FROM comments cm JOIN users u ON u.id=cm.user_id
       WHERE cm.hidden=false ORDER BY cm.id ASC`);
  const settings = await settingsMap();
  const counts = {};
  for (const table of ['reactions', 'favorites']) {
    const { rows } = await q(`SELECT target_type,target_id,count(*)::int c FROM ${table} GROUP BY 1,2`);
    for (const r of rows) counts[`${table}:${r.target_type}:${r.target_id}`] = r.c;
  }
  const { rows: ratingRows } = await q(
    'SELECT target_type,target_id,round(avg(stars),1)::float avg,count(*)::int c FROM ratings GROUP BY 1,2');
  for (const r of ratingRows) counts[`rating:${r.target_type}:${r.target_id}`] = { avg: r.avg, c: r.c };

  const vads = await q('SELECT * FROM video_ads WHERE active=true ORDER BY id DESC LIMIT 5').catch(() => ({ rows: [] }));
  const gal = await q('SELECT * FROM gallery_photos ORDER BY sort,id').catch(() => ({ rows: [] }));
  let notifications = [], unread = 0;
  if (user) {
    const nr = await q('SELECT * FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 40', [user.id]).catch(() => ({ rows: [] }));
    notifications = nr.rows; unread = notifications.filter((n) => !n.is_read).length;
  }
  let mine = { reactions: [], favorites: [], ratings: {}, seen: [] };
  if (user) {
    const re = await q('SELECT target_type,target_id FROM reactions WHERE user_id=$1', [user.id]);
    const fa = await q('SELECT target_type,target_id FROM favorites WHERE user_id=$1', [user.id]);
    const ra = await q('SELECT target_type,target_id,stars FROM ratings WHERE user_id=$1', [user.id]);
    const se = await q('SELECT target_type,target_id FROM seen_items WHERE user_id=$1', [user.id]);
    mine = {
      reactions: re.rows.map((r) => `${r.target_type}:${r.target_id}`),
      favorites: fa.rows.map((r) => `${r.target_type}:${r.target_id}`),
      ratings: Object.fromEntries(ra.rows.map((r) => [`${r.target_type}:${r.target_id}`, r.stars])),
      seen: se.rows.map((r) => `${r.target_type}:${r.target_id}`),
    };
  }
  return {
    user, settings, counts, mine,
    categories: cats.rows, products: prods.rows, posts: posts.rows,
    offers: offers.rows, comments: comments.rows,
    videoAds: vads.rows, gallery: gal.rows, notifications, unread,
    googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  };
}

async function notifyAll(title, body, tt, tid, exceptId) {
  await q(`INSERT INTO notifications(user_id,title,body,target_type,target_id)
           SELECT id,$1,$2,$3,$4 FROM users WHERE banned=false AND id<>$5`,
    [title, body || '', tt || '', tid || null, exceptId || 0]).catch(() => {});
}
async function adminOverview() {
  const one = async (sql) => (await q(sql)).rows;
  const [kpis] = await one(`SELECT
    (SELECT count(*)::int FROM users) users,
    (SELECT count(*)::int FROM follows) followers,
    (SELECT count(*)::int FROM products WHERE hidden=false) products,
    (SELECT count(*)::int FROM posts WHERE hidden=false) posts,
    (SELECT count(*)::int FROM orders) orders,
    (SELECT count(*)::int FROM orders WHERE status='جديد') new_orders,
    (SELECT count(*)::int FROM comments WHERE hidden=false) comments,
    (SELECT count(*)::int FROM reactions) reactions,
    (SELECT count(*)::int FROM favorites) favorites,
    (SELECT coalesce(round(avg(stars),1),0)::float FROM ratings) avg_rating`);
  const feed = await one(`
    SELECT * FROM (
      SELECT r.created_at, u.name, u.region, 'إعجاب' AS action, r.target_type, r.target_id FROM reactions r JOIN users u ON u.id=r.user_id
      UNION ALL SELECT cm.created_at, u.name, u.region, 'تعليق', cm.target_type, cm.target_id FROM comments cm JOIN users u ON u.id=cm.user_id
      UNION ALL SELECT ra.created_at, u.name, u.region, 'تقييم '||ra.stars||'★', ra.target_type, ra.target_id FROM ratings ra JOIN users u ON u.id=ra.user_id
      UNION ALL SELECT f.created_at, u.name, u.region, 'مفضلة', f.target_type, f.target_id FROM favorites f JOIN users u ON u.id=f.user_id
      UNION ALL SELECT a.created_at, u.name, u.region, a.action, a.target_type, a.target_id FROM activity a LEFT JOIN users u ON u.id=a.user_id
      UNION ALL SELECT o.created_at, coalesce(u.name,o.name), coalesce(u.region,''), 'طلب/استفسار: '||o.kind, o.target_type, o.target_id FROM orders o LEFT JOIN users u ON u.id=o.user_id
      UNION ALL SELECT u.created_at, u.name, u.region, 'تسجيل ومتابعة المحل', '', NULL FROM users u
    ) t ORDER BY created_at DESC LIMIT 60`);
  const topUsers = await one(`
    SELECT u.name, u.region, count(*)::int c FROM (
      SELECT user_id FROM reactions UNION ALL SELECT user_id FROM comments
      UNION ALL SELECT user_id FROM ratings UNION ALL SELECT user_id FROM favorites
      UNION ALL SELECT user_id FROM activity WHERE user_id IS NOT NULL) x
    JOIN users u ON u.id=x.user_id GROUP BY u.name,u.region ORDER BY c DESC LIMIT 8`);
  const topContent = await one(`
    SELECT target_type, target_id, count(*)::int c FROM (
      SELECT target_type,target_id FROM reactions UNION ALL SELECT target_type,target_id FROM comments
      UNION ALL SELECT target_type,target_id FROM ratings UNION ALL SELECT target_type,target_id FROM favorites) x
    GROUP BY 1,2 ORDER BY c DESC LIMIT 8`);
  const regions = await one(
    `SELECT coalesce(nullif(region,''),'غير محددة') region, count(*)::int c FROM users GROUP BY 1 ORDER BY c DESC`);
  const peakHours = await one(`
    SELECT extract(hour FROM created_at AT TIME ZONE 'Asia/Aden')::int h, count(*)::int c FROM (
      SELECT created_at FROM reactions UNION ALL SELECT created_at FROM comments
      UNION ALL SELECT created_at FROM activity UNION ALL SELECT created_at FROM orders) x
    GROUP BY 1 ORDER BY 1`);
  const growth = await one(`
    SELECT to_char(d,'YYYY-MM-DD') AS lbl,
      (SELECT count(*)::int FROM users WHERE created_at::date=d) users,
      (SELECT count(*)::int FROM orders WHERE created_at::date=d) orders
    FROM generate_series(current_date-13, current_date, '1 day') d ORDER BY d`);
  const byCategory = await one(`
    SELECT c.name, count(p.id)::int c FROM categories c LEFT JOIN products p ON p.category_id=c.id AND p.hidden=false
    GROUP BY c.name ORDER BY c DESC`);
  const ratingsByStars = await one('SELECT stars, count(*)::int c FROM ratings GROUP BY stars ORDER BY stars');
  const ordersByKind = await one('SELECT kind, count(*)::int c FROM orders GROUP BY kind ORDER BY c DESC');
  const likesDetail = await one(`
    SELECT u.name, u.region, r.target_type, r.target_id, r.created_at
    FROM reactions r JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC LIMIT 30`);
  const commentsLinked = await one(`
    SELECT cm.id, cm.body, cm.hidden, cm.target_type, cm.target_id, cm.created_at, u.name, u.region
    FROM comments cm JOIN users u ON u.id=cm.user_id ORDER BY cm.id DESC LIMIT 30`);
  const attention = await one(`SELECT
    (SELECT count(*)::int FROM orders WHERE status='جديد') new_orders,
    (SELECT count(*)::int FROM comments WHERE hidden=false AND parent_id IS NULL
       AND id NOT IN (SELECT parent_id FROM comments WHERE parent_id IS NOT NULL)) unanswered_comments,
    (SELECT count(*)::int FROM products WHERE image_url='') products_no_image,
    (SELECT count(*)::int FROM categories WHERE image_url='') categories_no_image,
    (SELECT count(*)::int FROM users WHERE coalesce(region,'')='') users_no_region`);
  const byType = await one(`
    SELECT 'منتجات' lbl, count(*)::int c FROM products WHERE hidden=false
    UNION ALL SELECT 'منشورات', count(*)::int FROM posts WHERE hidden=false
    UNION ALL SELECT 'عروض', count(*)::int FROM offers WHERE hidden=false`);
  const interactionsByKind = await one(`
    SELECT 'إعجاب' lbl, count(*)::int c FROM reactions
    UNION ALL SELECT 'تعليق', count(*)::int FROM comments
    UNION ALL SELECT 'تقييم', count(*)::int FROM ratings
    UNION ALL SELECT 'مفضلة', count(*)::int FROM favorites
    UNION ALL SELECT 'طلب/استفسار', count(*)::int FROM orders`);
  return { kpis, feed, topUsers, topContent, regions, peakHours, growth, byCategory, ratingsByStars, ordersByKind, likesDetail, commentsLinked, attention: attention[0], byType, interactionsByKind };
}

export async function POST(req) {
  try {
    await ensureDb();
    const body = await req.json().catch(() => ({}));
    const { action } = body;
    const user = await currentUser(req);
    const needAuth = () => { if (!user) throw Object.assign(new Error('سجّل الدخول أولًا'), { status: 401 }); };
    const needAdmin = () => { needAuth(); if (user.role !== 'admin') throw Object.assign(new Error('للمدير فقط'), { status: 403 }); };

    switch (action) {
      case 'bootstrap': return json(await bootstrap(user));

      case 'register': {
        const name = String(body.name || '').trim();
        const ident = String(body.email || '').trim().toLowerCase();
        const digits = ident.replace(/[^0-9]/g, '');
        const email = ident.includes('@') ? ident : (digits.length >= 7 ? `${digits}@phone.local` : '');
        const password = String(body.password || '');
        if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 6)
          return err('أدخل الاسم ورقم هاتف أو بريدًا صحيحًا وكلمة مرور 6 أحرف على الأقل');
        const hash = await bcrypt.hash(password, 10);
        const { rows: cnt } = await q('SELECT count(*)::int c FROM users');
        const role = cnt[0].c === 0 ? 'admin' : 'user';
        try {
          const { rows } = await q(
            'INSERT INTO users(name,email,password_hash,phone,region,role) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
            [name, email, hash, String(body.phone || (ident.includes('@') ? '' : digits)), String(body.region || ''), role]);
          await q('INSERT INTO follows(user_id) VALUES($1) ON CONFLICT DO NOTHING', [rows[0].id]);
          const res = json({ ok: true, role });
          await createSession(res, rows[0].id);
          return res;
        } catch (e) {
          if (e.code === '23505') return err('هذا البريد مسجل من قبل — سجّل الدخول');
          throw e;
        }
      }
      case 'login': {
        const ident = String(body.email || '').trim().toLowerCase();
        const email = ident.includes('@') ? ident : `${ident.replace(/[^0-9]/g, '')}@phone.local`;
        const { rows } = await q('SELECT * FROM users WHERE email=$1', [email]);
        const u = rows[0];
        if (!u || !u.password_hash || !(await bcrypt.compare(String(body.password || ''), u.password_hash)))
          return err('البريد أو كلمة المرور غير صحيحة', 401);
        if (u.banned) return err('هذا الحساب محظور — تواصل مع المحل', 403);
        const res = json({ ok: true, role: u.role });
        await createSession(res, u.id);
        return res;
      }
      case 'google': {
        const clientId = process.env.GOOGLE_CLIENT_ID;
        if (!clientId) return err('الدخول بجوجل غير مفعّل', 501);
        const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.credential || '')}`);
        if (!r.ok) return err('تعذر التحقق من حساب جوجل', 401);
        const info = await r.json();
        if (info.aud !== clientId || info.email_verified !== 'true') return err('حساب جوجل غير صالح', 401);
        let { rows } = await q('SELECT * FROM users WHERE email=$1', [info.email.toLowerCase()]);
        let u = rows[0];
        if (!u) {
          const { rows: cnt } = await q('SELECT count(*)::int c FROM users');
          const ins = await q(
            'INSERT INTO users(name,email,role,google_sub) VALUES($1,$2,$3,$4) RETURNING *',
            [info.name || info.email, info.email.toLowerCase(), cnt[0].c === 0 ? 'admin' : 'user', info.sub]);
          u = ins.rows[0];
          await q('INSERT INTO follows(user_id) VALUES($1) ON CONFLICT DO NOTHING', [u.id]);
        }
        if (u.banned) return err('هذا الحساب محظور', 403);
        const res = json({ ok: true, role: u.role });
        await createSession(res, u.id);
        return res;
      }
      case 'logout': {
        const token = req.cookies.get('session')?.value;
        if (token) await q('DELETE FROM sessions WHERE token=$1', [token]);
        const res = json({ ok: true });
        res.cookies.set('session', '', { path: '/', maxAge: 0 });
        return res;
      }
      case 'updateProfile': {
        needAuth();
        await q('UPDATE users SET name=$1, phone=$2, region=$3 WHERE id=$4',
          [String(body.name || user.name), String(body.phone || ''), String(body.region || ''), user.id]);
        return json({ ok: true });
      }

      case 'toggleReaction': case 'toggleFavorite': {
        needAuth();
        const table = action === 'toggleReaction' ? 'reactions' : 'favorites';
        if (!TT.includes(body.targetType)) return err('نوع غير صالح');
        const del = await q(`DELETE FROM ${table} WHERE user_id=$1 AND target_type=$2 AND target_id=$3`,
          [user.id, body.targetType, body.targetId]);
        if (del.rowCount === 0)
          await q(`INSERT INTO ${table}(user_id,target_type,target_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,
            [user.id, body.targetType, body.targetId]);
        return json({ ok: true, active: del.rowCount === 0 });
      }
      case 'rate': {
        needAuth();
        const stars = Math.min(5, Math.max(1, parseInt(body.stars, 10) || 0));
        if (!TT.includes(body.targetType) || !stars) return err('تقييم غير صالح');
        await q(`INSERT INTO ratings(user_id,target_type,target_id,stars) VALUES($1,$2,$3,$4)
                 ON CONFLICT(user_id,target_type,target_id) DO UPDATE SET stars=$4, created_at=now()`,
          [user.id, body.targetType, body.targetId, stars]);
        return json({ ok: true, stars });
      }
      case 'comment': {
        needAuth();
        const text = String(body.body || '').trim();
        if (!text || !TT.includes(body.targetType)) return err('اكتب تعليقًا');
        const { rows } = await q(
          'INSERT INTO comments(user_id,target_type,target_id,parent_id,body) VALUES($1,$2,$3,$4,$5) RETURNING *',
          [user.id, body.targetType, body.targetId, body.parentId || null, text]);
        if (body.parentId) {
          const par = (await q('SELECT user_id FROM comments WHERE id=$1', [body.parentId])).rows[0];
          if (par && par.user_id !== user.id)
            await q('INSERT INTO notifications(user_id,title,body,target_type,target_id) VALUES($1,$2,$3,$4,$5)',
              [par.user_id, 'رد جديد على تعليقك', `${user.name}: ${text.slice(0, 80)}`, body.targetType, body.targetId]).catch(() => {});
        }
        return json({ ok: true, comment: { ...rows[0], user_name: user.name } });
      }
      case 'deleteComment': {
        needAuth();
        if (user.role === 'admin') await q('DELETE FROM comments WHERE id=$1', [body.id]);
        else await q('DELETE FROM comments WHERE id=$1 AND user_id=$2', [body.id, user.id]);
        return json({ ok: true });
      }
      case 'markSeen': {
        needAuth();
        if (TT.includes(body.targetType))
          await q('INSERT INTO seen_items(user_id,target_type,target_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
            [user.id, body.targetType, body.targetId]);
        return json({ ok: true });
      }
      case 'activity': {
        needAuth();
        await logActivity(user.id, String(body.name || 'نشاط').slice(0, 60), body.targetType || '', body.targetId || null);
        return json({ ok: true });
      }
      case 'createOrder': {
        needAuth();
        const { rows } = await q(
          'INSERT INTO orders(user_id,kind,name,phone,details,target_type,target_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
          [user.id, String(body.kind || 'order'), String(body.name || user.name), String(body.phone || ''),
           String(body.details || ''), body.targetType || '', body.targetId || null]);
        return json({ ok: true, id: rows[0].id });
      }
      case 'upload': {
        needAdmin();
        const mime = String(body.mime || '');
        if (!/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime))$/.test(mime)) return err('نوع ملف غير مدعوم');
        const buf = Buffer.from(String(body.data || ''), 'base64');
        const limit = mime.startsWith('video') ? 15 * 1024 * 1024 : 4 * 1024 * 1024;
        if (!buf.length || buf.length > limit) return err('الملف كبير جدًا');
        const { rows } = await q('INSERT INTO media(mime,data) VALUES($1,$2) RETURNING id', [mime, buf]);
        return json({ ok: true, url: `/api/media/${rows[0].id}` });
      }

      // ---------- Admin ----------
      case 'adminOverview': needAdmin(); return json(await adminOverview());
      case 'adminUsers': {
        needAdmin();
        const { rows } = await q(`SELECT u.id,u.name,u.email,u.phone,u.region,u.role,u.banned,u.created_at,
          (SELECT count(*)::int FROM reactions r WHERE r.user_id=u.id) +
          (SELECT count(*)::int FROM comments c WHERE c.user_id=u.id) interactions
          FROM users u ORDER BY u.id`);
        return json({ users: rows });
      }
      case 'adminUserAction': {
        needAdmin();
        const target = (await q('SELECT * FROM users WHERE id=$1', [body.id])).rows[0];
        if (!target) return err('المستخدم غير موجود', 404);
        const admins = (await q("SELECT count(*)::int c FROM users WHERE role='admin' AND banned=false")).rows[0].c;
        if (body.op === 'ban') {
          if (target.id === user.id) return err('لا يمكنك حظر نفسك');
          if (target.role === 'admin' && admins <= 1) return err('لا يمكن حظر المدير الأخير');
          await q('UPDATE users SET banned=$1 WHERE id=$2', [!target.banned, target.id]);
          if (!target.banned) await q('DELETE FROM sessions WHERE user_id=$1', [target.id]);
        } else if (body.op === 'delete') {
          if (target.id === user.id) return err('لا يمكنك حذف نفسك');
          if (target.role === 'admin' && admins <= 1) return err('لا يمكن حذف المدير الأخير');
          await q('DELETE FROM users WHERE id=$1', [target.id]);
        } else if (body.op === 'promote') {
          await q("UPDATE users SET role='admin' WHERE id=$1", [target.id]);
        } else if (body.op === 'demote') {
          if (target.id === user.id) return err('لا يمكنك تنزيل نفسك');
          if (admins <= 1) return err('لا يمكن تنزيل المدير الأخير');
          await q("UPDATE users SET role='user' WHERE id=$1", [target.id]);
        }
        return json({ ok: true });
      }
      case 'adminCreateUser': {
        needAdmin();
        const email = String(body.email || '').trim().toLowerCase();
        if (!body.name || !email || String(body.password || '').length < 6) return err('أكمل البيانات');
        const hash = await bcrypt.hash(String(body.password), 10);
        try {
          const { rows } = await q('INSERT INTO users(name,email,password_hash,phone,region,role) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
            [body.name, email, hash, body.phone || '', body.region || '', body.role === 'admin' ? 'admin' : 'user']);
          await q('INSERT INTO follows(user_id) VALUES($1) ON CONFLICT DO NOTHING', [rows[0].id]);
          return json({ ok: true });
        } catch (e) { if (e.code === '23505') return err('البريد مسجل من قبل'); throw e; }
      }
      case 'adminOrders': {
        needAdmin();
        const { rows } = await q(`SELECT o.*, u.name AS user_name, u.region FROM orders o
          LEFT JOIN users u ON u.id=o.user_id ORDER BY o.id DESC LIMIT 200`);
        return json({ orders: rows });
      }
      case 'adminOrderStatus': {
        needAdmin();
        await q('UPDATE orders SET status=$1 WHERE id=$2', [String(body.status || 'جديد'), body.id]);
        return json({ ok: true });
      }
      case 'adminSaveCategory': {
        needAdmin();
        if (!String(body.name || '').trim()) return err('اسم القسم مطلوب');
        if (body.id) await q('UPDATE categories SET name=$1, image_url=$2 WHERE id=$3', [body.name, body.imageUrl || '', body.id]);
        else await q('INSERT INTO categories(name,image_url,sort) VALUES($1,$2,(SELECT coalesce(max(sort),0)+1 FROM categories))',
          [body.name, body.imageUrl || '']);
        return json({ ok: true });
      }
      case 'adminDeleteCategory': needAdmin(); await q('DELETE FROM categories WHERE id=$1', [body.id]); return json({ ok: true });
      case 'adminSaveProduct': {
        needAdmin();
        const vals = [body.categoryId || null, String(body.title || '').trim(), body.description || '',
          body.price === '' || body.price == null ? null : Number(body.price), !!body.showPrice,
          body.imageUrl || '', JSON.stringify(body.images || []), !!body.featured, !!body.hidden];
        if (!vals[1]) return err('عنوان المنتج مطلوب');
        if (body.id) await q(`UPDATE products SET category_id=$1,title=$2,description=$3,price=$4,show_price=$5,
          image_url=$6,images=$7,featured=$8,hidden=$9 WHERE id=$10`, [...vals, body.id]);
        else {
          const r = await q(`INSERT INTO products(category_id,title,description,price,show_price,image_url,images,featured,hidden)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, vals);
          if (!body.hidden) await notifyAll('منتج جديد وصل', vals[1], 'product', r.rows[0].id, user.id);
        }
        return json({ ok: true });
      }
      case 'adminDeleteProduct': needAdmin(); await q('DELETE FROM products WHERE id=$1', [body.id]); return json({ ok: true });
      case 'adminSavePost': {
        needAdmin();
        const vals = [body.categoryId || null, body.title || '', body.body || '', body.mediaUrl || '',
          body.mediaType === 'video' ? 'video' : 'image',
          body.price === '' || body.price == null ? null : Number(body.price), !!body.showPrice, !!body.pinned, !!body.hidden];
        if (body.id) await q(`UPDATE posts SET category_id=$1,title=$2,body=$3,media_url=$4,media_type=$5,
          price=$6,show_price=$7,pinned=$8,hidden=$9 WHERE id=$10`, [...vals, body.id]);
        else {
          const r = await q(`INSERT INTO posts(category_id,title,body,media_url,media_type,price,show_price,pinned,hidden)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, vals);
          if (!body.hidden) await notifyAll('منشور جديد من المحل', body.title || '', 'post', r.rows[0].id, user.id);
        }
        return json({ ok: true });
      }
      case 'adminDeletePost': needAdmin(); await q('DELETE FROM posts WHERE id=$1', [body.id]); return json({ ok: true });
      case 'adminSaveOffer': {
        needAdmin();
        const vals = [String(body.title || '').trim(), body.body || '', body.imageUrl || '',
          body.mediaType === 'video' ? 'video' : 'image', body.endsAt || null, !!body.hidden];
        if (!vals[0]) return err('عنوان العرض مطلوب');
        if (body.id) await q('UPDATE offers SET title=$1,body=$2,image_url=$3,media_type=$4,ends_at=$5,hidden=$6 WHERE id=$7', [...vals, body.id]);
        else {
          const r = await q('INSERT INTO offers(title,body,image_url,media_type,ends_at,hidden) VALUES($1,$2,$3,$4,$5,$6) RETURNING id', vals);
          if (!body.hidden) await notifyAll('عرض جديد في المحل', vals[0], 'offer', r.rows[0].id, user.id);
        }
        return json({ ok: true });
      }
      case 'adminDeleteOffer': needAdmin(); await q('DELETE FROM offers WHERE id=$1', [body.id]); return json({ ok: true });
      case 'adminSettings': {
        needAdmin();
        for (const [k, v] of Object.entries(body.settings || {}))
          await q('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=$2', [k, String(v)]);
        return json({ ok: true });
      }
      case 'adminAll': {
        needAdmin();
        const p = await q('SELECT * FROM products ORDER BY id DESC');
        const po = await q('SELECT * FROM posts ORDER BY id DESC');
        const o = await q('SELECT * FROM offers ORDER BY id DESC');
        const va = await q('SELECT * FROM video_ads ORDER BY id DESC').catch(() => ({ rows: [] }));
        const ga = await q('SELECT * FROM gallery_photos ORDER BY sort,id').catch(() => ({ rows: [] }));
        return json({ products: p.rows, posts: po.rows, offers: o.rows, videoAds: va.rows, gallery: ga.rows });
      }
      case 'markNotificationsRead': {
        needAuth();
        await q('UPDATE notifications SET is_read=true WHERE user_id=$1', [user.id]);
        return json({ ok: true });
      }
      case 'adminSaveVideoAd': {
        needAdmin();
        if (body.id) await q('UPDATE video_ads SET title=$1,media_url=$2,active=$3 WHERE id=$4',
          [body.title || '', body.mediaUrl || '', body.active !== false, body.id]);
        else await q('INSERT INTO video_ads(title,media_url,active) VALUES($1,$2,$3)',
          [body.title || '', body.mediaUrl || '', body.active !== false]);
        return json({ ok: true });
      }
      case 'adminDeleteVideoAd': needAdmin(); await q('DELETE FROM video_ads WHERE id=$1', [body.id]); return json({ ok: true });
      case 'adminSaveGallery': {
        needAdmin();
        if (!body.imageUrl) return err('اختر صورة');
        await q('INSERT INTO gallery_photos(image_url,caption) VALUES($1,$2)', [body.imageUrl, body.caption || '']);
        return json({ ok: true });
      }
      case 'adminDeleteGallery': needAdmin(); await q('DELETE FROM gallery_photos WHERE id=$1', [body.id]); return json({ ok: true });
      case 'adminComments': {
        needAdmin();
        const { rows } = await q(`SELECT cm.*, u.name AS user_name FROM comments cm
          JOIN users u ON u.id=cm.user_id ORDER BY cm.id DESC LIMIT 200`);
        return json({ comments: rows });
      }
      case 'adminHideComment': {
        needAdmin();
        await q('UPDATE comments SET hidden=NOT hidden WHERE id=$1', [body.id]);
        return json({ ok: true });
      }
      default: return err('إجراء غير معروف', 404);
    }
  } catch (e) {
    console.error(e);
    return err(e.message || 'حدث خطأ', e.status || 500);
  }
}
