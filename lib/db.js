import { Pool } from 'pg';

let pool;
export function getPool() {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    pool = new Pool({
      connectionString: url,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false },
      max: 5,
    });
  }
  return pool;
}
export async function q(text, params) {
  try { return await getPool().query(text, params); }
  catch (e) {
    if (!/Connection terminated|ECONNRESET|timeout/i.test(e.message || '')) throw e;
    await new Promise((r) => setTimeout(r, 400));
    return getPool().query(text, params);
  }
}

let ready;
export function ensureDb() {
  if (!ready) ready = init().catch((e) => { ready = null; throw e; });
  return ready;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  password_hash TEXT, phone TEXT DEFAULT '', region TEXT DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user', banned BOOLEAN NOT NULL DEFAULT false,
  google_sub TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS follows(
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS categories(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, image_url TEXT DEFAULT '',
  sort INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS media(
  id SERIAL PRIMARY KEY, mime TEXT NOT NULL, data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS products(
  id SERIAL PRIMARY KEY, category_id INT REFERENCES categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL, description TEXT DEFAULT '', price NUMERIC,
  show_price BOOLEAN NOT NULL DEFAULT false, image_url TEXT DEFAULT '',
  images JSONB NOT NULL DEFAULT '[]', featured BOOLEAN NOT NULL DEFAULT false,
  hidden BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS posts(
  id SERIAL PRIMARY KEY, category_id INT REFERENCES categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '', body TEXT DEFAULT '', media_url TEXT DEFAULT '',
  media_type TEXT NOT NULL DEFAULT 'image', price NUMERIC, show_price BOOLEAN NOT NULL DEFAULT false,
  pinned BOOLEAN NOT NULL DEFAULT false, hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS offers(
  id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT DEFAULT '',
  image_url TEXT DEFAULT '', media_type TEXT NOT NULL DEFAULT 'image',
  ends_at TIMESTAMPTZ, hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS comments(
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL, target_id INT NOT NULL,
  parent_id INT REFERENCES comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL, hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS reactions(
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL, target_id INT NOT NULL, kind TEXT NOT NULL DEFAULT 'heart',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, target_type, target_id));
CREATE TABLE IF NOT EXISTS ratings(
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL, target_id INT NOT NULL, stars INT NOT NULL CHECK(stars BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, target_type, target_id));
CREATE TABLE IF NOT EXISTS favorites(
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL, target_id INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, target_type, target_id));
CREATE TABLE IF NOT EXISTS seen_items(
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL, target_id INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, target_type, target_id));
CREATE TABLE IF NOT EXISTS orders(
  id SERIAL PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'order', name TEXT DEFAULT '', phone TEXT DEFAULT '',
  details TEXT DEFAULT '', target_type TEXT DEFAULT '', target_id INT,
  status TEXT NOT NULL DEFAULT 'جديد', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS activity(
  id SERIAL PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL, target_type TEXT DEFAULT '', target_id INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS video_ads(
  id SERIAL PRIMARY KEY, title TEXT NOT NULL DEFAULT '', media_url TEXT NOT NULL DEFAULT '',
  link_type TEXT DEFAULT '', link_id INT, active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS notifications(
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, body TEXT DEFAULT '', target_type TEXT DEFAULT '', target_id INT,
  is_read BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS gallery_photos(
  id SERIAL PRIMARY KEY, image_url TEXT NOT NULL, caption TEXT DEFAULT '',
  sort INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
`;

const CATEGORIES = ['مجالس عربية', 'مجالس قطنية', 'مجالس مغربي', 'مجالس وجهين', 'كنب', 'انتريهات', 'ستائر'];
const STARTERS = [
  [0, 'مجلس عربي فاخر'], [0, 'مجلس عربي كلاسيك'], [1, 'مجلس قطني مريح'], [1, 'مجلس قطني عصري'],
  [2, 'مجلس مغربي مزخرف'], [2, 'مجلس مغربي ملكي'], [3, 'مجلس وجهين عملي'], [3, 'مجلس وجهين فاخر'],
  [4, 'كنب ثلاثي أنيق'], [4, 'كنب زاوية واسع'], [4, 'طقم كنب كامل'], [5, 'انتريه مودرن'],
  [5, 'انتريه كلاسيك'], [6, 'ستائر شيفون راقية'], [6, 'ستائر بلاك أوت'], [6, 'ستائر مطرزة فاخرة'],
];
const DEFAULT_SETTINGS = {
  store_name: 'العربي للمفروشات',
  slogan: 'فخامة وجودة بأسعار جملة الجملة',
  address: 'صنعاء — شارع 16، القبة الخضراء، الموازي لشارع هايل (جوار محطة القبة الخضراء)',
  phone: '773656408',
  whatsapp: '967778090949',
  facebook: 'https://www.facebook.com/people/العربي-للمفروشات/100083827470988/',
  lat: '15.347926', lng: '44.181286',
  hours: 'السبت – الأربعاء: 9 صباحًا – 11 مساءً|الخميس: 9 صباحًا – 10 مساءً|الجمعة: 3 عصرًا – 10 مساءً',
};

async function init() {
  await q(SCHEMA);
  const { rows } = await q('SELECT count(*)::int AS c FROM categories');
  if (rows[0].c === 0) {
    const ids = [];
    for (let i = 0; i < CATEGORIES.length; i++) {
      const r = await q('INSERT INTO categories(name,sort) VALUES($1,$2) RETURNING id', [CATEGORIES[i], i]);
      ids.push(r.rows[0].id);
    }
    for (const [ci, title] of STARTERS) {
      await q('INSERT INTO products(category_id,title,description) VALUES($1,$2,$3)',
        [ids[ci], title, 'متوفر في المحل — تواصل معنا لمعرفة التفاصيل والألوان المتوفرة.']);
    }
    await q(`INSERT INTO posts(title,body,media_url,media_type,pinned) VALUES($1,$2,'/hero.jpg','image',true)`,
      ['أهلًا بكم في العربي للمفروشات', 'فخامة وجودة بأسعار جملة الجملة — مجالس وكنب وانتريهات وستائر. تابعونا ليصلكم كل جديد.']);
  }
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    await q('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO NOTHING', [k, v]);
  }
  await seedContentV3();
}

// Restore real shop media (video + photos from the shop montage) once.
async function seedContentV3() {
  const done = await q("SELECT value FROM settings WHERE key='seed_v3'");
  if (done.rows.length) return;
  const cats = (await q('SELECT id,name FROM categories ORDER BY sort,id')).rows;
  const catImg = {
    'مجالس عربية': '/media/majlis.jpg', 'مجالس قطنية': '/media/shop6.jpg',
    'مجالس مغربي': '/media/shop8.jpg', 'مجالس وجهين': '/media/shop4.jpg',
    'كنب': '/media/shop10.jpg', 'انتريهات': '/media/shop7.jpg', 'ستائر': '/media/shop2.jpg',
  };
  for (const c of cats) {
    if (catImg[c.name]) await q("UPDATE categories SET image_url=$1 WHERE id=$2 AND (image_url='' OR image_url IS NULL)", [catImg[c.name], c.id]);
  }
  const pool = ['/media/majlis.jpg', '/media/shop10.jpg', '/media/shop11.jpg',
    '/media/shop1.jpg', '/media/shop2.jpg', '/media/shop3.jpg', '/media/shop4.jpg',
    '/media/shop5.jpg', '/media/shop6.jpg', '/media/shop7.jpg', '/media/shop8.jpg',
    '/media/shop9.jpg', '/media/shop10.jpg', '/media/shop11.jpg'];
  const prods = (await q('SELECT id FROM products ORDER BY id')).rows;
  for (let i = 0; i < prods.length; i++) {
    const img = pool[i % pool.length];
    await q(`UPDATE products SET image_url=$1, images=$2::jsonb WHERE id=$3
             AND (image_url='' OR image_url='/hero.jpg' OR image_url='/logo.jpg')`,
      [img, JSON.stringify([img, pool[(i + 5) % pool.length]]), prods[i].id]);
  }
  const postCount = (await q('SELECT count(*)::int c FROM posts')).rows[0].c;
  const hasVideo = (await q("SELECT count(*)::int c FROM posts WHERE media_type='video'")).rows[0].c;
  const byName = Object.fromEntries(cats.map((c) => [c.name, c.id]));
  if (postCount <= 1 || hasVideo === 0) {
    await q(`INSERT INTO posts(category_id,title,body,media_url,media_type,price,show_price,pinned)
             VALUES($1,$2,$3,'/media/shop-video.mp4','video',50000,true,true)`,
      [byName['ستائر'] || null, 'كتالوجات الموسم وصلت المحل',
       'تشكيلة جديدة من أقمشة المجالس والستائر — ألوان وخامات فاخرة بأسعار جملة الجملة. السعر 50,000 ريال يمني للمتر، تواصل معنا واتساب للحجز والاستفسار.']);
  }
  if (postCount <= 1) {
    const posts = [
      ['مجالس عربية', 'مجالس عربية فاخرة', 'تشكيلة مجالس عربية بأقمشة راقية وتفصيل حسب المقاس.', '/media/majlis.jpg'],
      ['ستائر', 'أقمشة وستائر الموسم', 'كتالوجات جديدة وصلت المحل — اختر قماشك ونفصّله لك.', '/media/shop2.jpg'],
      ['كنب', 'كنب وانتريهات', 'كنب مريح وخامات تدوم، بأسعار جملة الجملة.', '/media/shop10.jpg'],
      ['مجالس قطنية', 'من داخل المحل', 'جولة سريعة بين كتالوجات الأقمشة في المحل.', '/media/shop6.jpg'],
      ['ستائر', 'ألوان جديدة', 'ألوان وخامات جديدة للمجالس والستائر متوفرة الآن.', '/media/shop9.jpg'],
    ];
    for (const [cat, title, body, img] of posts) {
      await q('INSERT INTO posts(category_id,title,body,media_url,media_type) VALUES($1,$2,$3,$4,$5)',
        [byName[cat] || null, title, body, img, 'image']);
    }
  }
  const gal = (await q('SELECT count(*)::int c FROM gallery_photos')).rows[0].c;
  if (gal === 0) {
    const shots = [['/media/shop1.jpg', 'كتالوجات الموسم'], ['/media/shop3.jpg', 'أقمشة المجالس'],
      ['/media/shop5.jpg', 'من داخل المحل'], ['/media/shop7.jpg', 'خامات فاخرة'],
      ['/media/shop10.jpg', 'ألوان جديدة'], ['/media/majlis.jpg', 'مجالس عربية'],
      ['/media/shop10.jpg', 'كنب وانتريهات'], ['/media/shop11.jpg', 'تشكيلة المحل']];
    for (let i = 0; i < shots.length; i++) {
      await q('INSERT INTO gallery_photos(image_url,caption,sort) VALUES($1,$2,$3)', [shots[i][0], shots[i][1], i]);
    }
  }
  await q("INSERT INTO settings(key,value) VALUES('seed_v3','1') ON CONFLICT(key) DO NOTHING");
}
