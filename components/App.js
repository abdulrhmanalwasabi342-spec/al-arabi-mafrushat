'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, fmtPrice, timeAgo, waMessage, useToast, Sheet, Comments, shareOrderCard, itemLink } from './ui';
import { Ic } from './icons';
import Viewer from './Viewer';
import Admin from './Admin';

const normProduct = (p) => ({ ...p, type: 'product', media_url: p.image_url, media_type: 'image', body: p.description });
const normPost = (p) => ({ ...p, type: 'post' });
const normOffer = (o) => ({ ...o, type: 'offer', media_url: o.image_url, description: o.body });

function openNow(settings) {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Aden' }));
  const day = now.getDay(); // 0 Sun .. 5 Fri 6 Sat
  const h = now.getHours() + now.getMinutes() / 60;
  const ranges = day === 5 ? [15, 22] : day === 4 ? [9, 22] : [9, 23];
  return { open: h >= ranges[0] && h < ranges[1], closes: ranges[1], opens: ranges[0] };
}

function PasswordField({ value, onChange, placeholder }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input type={show ? 'text' : 'password'} value={value} onChange={onChange} placeholder={placeholder} autoComplete="current-password" />
      <button type="button" onClick={() => setShow(!show)} aria-label="إظهار كلمة المرور"><Ic n={show ? 'eyeOff' : 'eye'} s={18} /></button>
    </div>
  );
}

function Auth({ data, refresh, toast }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ name: '', email: '', password: '', phone: '', region: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const s = data?.settings || {};

  useEffect(() => {
    if (!data?.googleClientId) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = () => {
      window.google?.accounts.id.initialize({
        client_id: data.googleClientId,
        callback: async (resp) => {
          try { await api('google', { credential: resp.credential }); refresh(); }
          catch (e) { setErr(e.message); }
        },
      });
      const el = document.getElementById('gbtn');
      if (el) window.google?.accounts.id.renderButton(el, { theme: 'outline', size: 'large', text: 'continue_with', locale: 'ar' });
    };
    document.head.appendChild(script);
  }, [data?.googleClientId, refresh]);

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api(mode === 'login' ? 'login' : 'register', f); toast('أهلًا بك في العربي للمفروشات'); refresh(); }
    catch (ex) { setErr(ex.message); }
    setBusy(false);
  };
  return (
    <div className="auth">
      <div className="auth-card">
        <img src="/logo.jpg" alt="العربي للمفروشات" />
        <h1>{s.store_name || 'العربي للمفروشات'}</h1>
        <div className="slogan">{s.slogan || 'فخامة وجودة بأسعار جملة الجملة'}</div>
        <div className="tabs">
          <button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>تسجيل الدخول</button>
          <button className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>حساب جديد</button>
        </div>
        <form onSubmit={submit}>
          {mode === 'register' && (<>
            <label>الاسم الكامل</label>
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
            <label>رقم الهاتف (اختياري)</label>
            <input dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            <label>المدينة / المنطقة (اختياري)</label>
            <input value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} placeholder="مثال: صنعاء — حدة" />
          </>)}
          <label>البريد الإلكتروني</label>
          <input type="email" dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
          <label>كلمة المرور</label>
          <PasswordField value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="••••••••" />
          {err && <div className="err">{err}</div>}
          <button className="btn" disabled={busy}>{busy ? 'جارٍ…' : mode === 'login' ? 'دخول' : 'إنشاء الحساب ومتابعة المحل'}</button>
        </form>
        {data?.googleClientId ? (<><div className="divider"><span>أو</span></div><div id="gbtn" style={{ display: 'flex', justifyContent: 'center' }} /></>) : null}
        <div style={{ marginTop: 14, fontSize: 12.5, color: 'var(--muted)' }}>{s.address}</div>
      </div>
    </div>
  );
}

function Card({ ctx, item, onOpen, unseen }) {
  const { data, refresh, toast } = ctx;
  const key = `${item.type}:${item.id}`;
  const liked = data.mine.reactions.includes(key);
  const faved = data.mine.favorites.includes(key);
  const rating = data.counts[`rating:${key}`];
  const img = item.media_url || item.image_url;
  const toggle = async (action, e) => {
    e.stopPropagation();
    try { await api(action, { targetType: item.type, targetId: item.id }); refresh(); }
    catch (ex) { toast(ex.message); }
  };
  return (
    <div className="card" onClick={onOpen}>
      <div className="thumb">
        {img ? (item.media_type === 'video'
          ? <video src={img} muted playsInline preload="metadata" />
          : <img src={img} alt={item.title} loading="lazy" />)
           : <span className="ph"><Ic n="sofa" s={40} sw={1.2} /></span>}
        {item.media_type === 'video' && <span className="play-ic"><Ic n="play" s={34} fill="rgba(255,255,255,.92)" sw={1} /></span>}
        {unseen && <span className="badge-new">جديد</span>}
        {item.pinned && <span className="badge-pin"><Ic n="pin2" s={11} /> مثبت</span>}
        {item.featured && <span className="badge-pin"><Ic n="star" s={11} fill="currentColor" /> مميز</span>}
      </div>
      <div className="body">
        <div className="title">{item.title}</div>
        <div className="meta">
          {item.show_price && item.price
            ? <span className="price">{fmtPrice(item.price)}</span>
            : <span>السعر عند التواصل</span>}
          {rating && <span className="rate-mini"><Ic n="star" s={12} fill="#F2B01E" sw={1} /> {rating.avg} ({rating.c})</span>}
          {item.category_name && <span>{item.category_name}</span>}
        </div>
        <div className="iconrow">
          <button className={`ibtn ${liked ? 'on' : ''}`} onClick={(e) => toggle('toggleReaction', e)} aria-label="إعجاب">
            <Ic n="heart" s={18} fill={liked ? 'var(--red)' : 'none'} /><small>{data.counts[`reactions:${key}`] || 0}</small></button>
          <button className="ibtn" onClick={onOpen} aria-label="التعليقات">
            <Ic n="comment" s={18} /><small>{data.comments.filter((c) => c.target_type === item.type && c.target_id === item.id).length}</small></button>
          <button className={`ibtn fav ${faved ? 'on' : ''}`} onClick={(e) => toggle('toggleFavorite', e)} aria-label="حفظ">
            <Ic n="bookmark" s={17} fill={faved ? 'var(--brass)' : 'none'} /></button>
          <a className="ibtn wa" target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
            href={waMessage(data.settings, { title: item.title, type: item.type, id: item.id, price: item.price, showPrice: item.show_price })}>
            <Ic n="whatsapp" s={19} /></a>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [data, setData] = useState(null);
  const [view, setView] = useState('home'); // home|products|posts|favorites|account|admin|page|category
  const [page, setPage] = useState('');
  const [catId, setCatId] = useState(null);
  const [viewer, setViewer] = useState(null); // {items, start}
  const [orderForm, setOrderForm] = useState(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [adDismissed, setAdDismissed] = useState(false);
  const [openEntry, setOpenEntry] = useState('');
  const [hoursOpen, setHoursOpen] = useState(false);
  const [lastOrder, setLastOrder] = useState(null);
  const [toastMsg, toast] = useToast();
  const deepDone = useRef(false);

  const refresh = useCallback(async () => {
    try { setData(await api('bootstrap')); } catch { /* keep */ }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const scrollMem = useRef({});
  const go = (v, p = '') => {
    scrollMem.current[view + ':' + page] = window.scrollY;
    window.history.pushState({ view: v, page: p }, '');
    setView(v); setPage(p); window.scrollTo({ top: 0 });
  };
  const ctx = { data, refresh, toast, go };

  const unseenSet = useMemo(() => {
    if (!data?.user) return new Set();
    const seen = new Set(data.mine.seen);
    const s = new Set();
    for (const p of data.products) if (!seen.has(`product:${p.id}`)) s.add(`product:${p.id}`);
    for (const p of data.posts) if (!seen.has(`post:${p.id}`)) s.add(`post:${p.id}`);
    for (const o of data.offers) if (!seen.has(`offer:${o.id}`)) s.add(`offer:${o.id}`);
    return s;
  }, [data]);
  const catNewCount = useCallback((cid) => {
    if (!data) return 0;
    let n = 0;
    for (const p of data.products) if (p.category_id === cid && unseenSet.has(`product:${p.id}`)) n++;
    for (const p of data.posts) if (p.category_id === cid && unseenSet.has(`post:${p.id}`)) n++;
    return n;
  }, [data, unseenSet]);

  const openViewer = (items, start) => {
    window.history.pushState({ viewer: true }, '');
    setViewer({ items, start });
  };
  useEffect(() => {
    const onPop = (e) => {
      if (viewer || orderForm || notifOpen) { setViewer(null); setOrderForm(null); setNotifOpen(false); return; }
      const st = e.state || {};
      if (st.view) {
        setView(st.view); setPage(st.page || '');
        requestAnimationFrame(() => window.scrollTo({ top: scrollMem.current[st.view + ':' + (st.page || '')] || 0 }));
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [viewer, orderForm, notifOpen]);
  // Screenshot deterrents for non-admin users (no watermark)
  useEffect(() => {
    if (!data?.user || data.user.role === 'admin') return;
    const block = (e) => e.preventDefault();
    const onKey = (e) => { if (e.key === 'PrintScreen') document.body.classList.add('blurred'); };
    const onVis = () => document.body.classList.toggle('blurred', document.hidden);
    document.addEventListener('contextmenu', block);
    document.addEventListener('dragstart', block);
    document.addEventListener('keyup', onKey);
    document.addEventListener('visibilitychange', onVis);
    document.body.classList.add('protect');
    return () => {
      document.removeEventListener('contextmenu', block);
      document.removeEventListener('dragstart', block);
      document.removeEventListener('keyup', onKey);
      document.removeEventListener('visibilitychange', onVis);
      document.body.classList.remove('protect', 'blurred');
    };
  }, [data?.user]);
  const closeViewer = () => { setViewer(null); if (window.history.state?.viewer) window.history.back(); };

  // Deep links ?product= / ?post= / ?offer=
  useEffect(() => {
    if (!data?.user || deepDone.current) return;
    const qs = new URLSearchParams(window.location.search);
    for (const type of ['product', 'post', 'offer']) {
      const id = Number(qs.get(type));
      if (!id) continue;
      const src = type === 'product' ? data.products.map(normProduct)
        : type === 'post' ? data.posts.map(normPost) : data.offers.map(normOffer);
      const idx = src.findIndex((x) => x.id === id);
      if (idx >= 0) { deepDone.current = true; openViewer(src, idx); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!data) return <div className="auth"><div style={{ color: '#F7EBD7', textAlign: 'center' }}>
    <img src="/logo.jpg" alt="" style={{ width: 90, height: 90, borderRadius: '50%', border: '3px solid #D9B36A' }} />
    <div style={{ marginTop: 10 }}>العربي للمفروشات…</div></div></div>;
  if (!data.user) return (<><Auth data={data} refresh={refresh} toast={toast} />{toastMsg && <div className="toast">{toastMsg}</div>}</>);

  const s = data.settings;
  const status = openNow(s);
  const posts = data.posts.map(normPost);
  const products = data.products.map(normProduct);
  const offers = data.offers.map(normOffer);
  const unseenCount = unseenSet.size;

  const submitOrder = async (e) => {
    e.preventDefault();
    const f = orderForm;
    try {
      const r = await api('createOrder', f);
      const msg = [
        `*${s.store_name}*`, `طلب جديد #${r.id} — ${f.kindLabel || f.kind}`,
        `👤 ${f.name}`, f.phone && `📱 ${f.phone}`, f.details,
        f.targetType && f.targetId && `🔗 الرابط: ${window.location.origin}/?${f.targetType}=${f.targetId}`,
        '———————————', `📍 ${s.address}`, `واتساب: +${s.whatsapp} ✦ اتصال: ${s.phone}`,
      ].filter(Boolean).join('\n');
      window.open(`https://wa.me/${s.whatsapp}?text=${encodeURIComponent(msg)}`, '_blank');
      toast('تم إرسال طلبك ✓');
      setLastOrder({ id: r.id, kindLabel: f.kindLabel || f.kind, name: f.name, phone: f.phone, details: f.details,
        link: f.targetType && f.targetId ? itemLink(f.targetType, f.targetId) : '' });
      setOrderForm(null); refresh();
    } catch (ex) { toast(ex.message); }
  };

  return (
    <div>
      <header className="header"><div className="header-in">
        <img className="logo" src="/logo.jpg" alt="" onClick={() => go('home')} style={{ cursor: 'pointer' }} />
        <div className="brand"><b>{s.store_name}</b><span>{s.slogan}</span></div>
        {data.user.role === 'admin' && (
          <button className="hbtn" onClick={() => go('admin')}><Ic n="shield" s={15} /> الإدارة</button>)}
        <button className="hbtn icon-only" aria-label="الإشعارات" onClick={() => {
          setNotifOpen(true); api('markNotificationsRead').then(refresh).catch(() => {});
        }}><Ic n="bell" s={17} />{data.unread > 0 && <span className="hcnt">{data.unread}</span>}</button>
        <a className="hbtn" href={`tel:${s.phone}`}><Ic n="phone" s={15} /> {s.phone}</a>
      </div></header>

      <main className="main">
        {view === 'home' && (<>
          <section className="hero"><div className="wrap">
            <img src="/logo.jpg" alt="" />
            <h1>{s.store_name}</h1>
            <p>{s.slogan}</p>
            <p className="addr"><Ic n="pin" s={14} /> {s.address}</p>
            <p className={status.open ? 'open-now' : 'closed-now'} style={{ fontSize: 13 }}>
              ● {status.open ? `مفتوح الآن · يغلق ${status.closes - 12} مساءً` : `مغلق الآن · يفتح ${status.opens > 12 ? status.opens - 12 + ' عصرًا' : status.opens + ' صباحًا'}`}
            </p>
            <div className="hero-btns">
              <button className="btn" onClick={() => go('products')}><Ic n="sofa" s={17} /> تصفح المنتجات</button>
              <a className="btn wa" target="_blank" rel="noreferrer"
                href={waMessage(s, { title: 'استفسار عام عن المحل' })}><Ic n="whatsapp" s={17} /> واتساب</a>
              <button className="btn ghost" onClick={() => go('page', 'contact')}><Ic n="pin" s={16} /> الموقع والخريطة</button>
            </div>
          </div></section>

          <div className="wrap">
            <section className="sec">
              <div className="sec-head"><h2><Ic n="spark" s={19} /> الجديد وصل</h2>
                <a onClick={() => go('posts')}>كل المنشورات ←</a></div>
              {posts.length === 0
                ? <div className="empty"><span className="big"><Ic n="news" s={38} /></span>لا منشورات بعد</div>
                : <div className="grid">{posts.slice(0, 8).map((p, i) => (
                    <Card key={p.id} ctx={ctx} item={p} unseen={unseenSet.has(`post:${p.id}`)}
                      onOpen={() => openViewer(posts, i)} />))}</div>}
            </section>

            <section className="sec">
              <div className="sec-head"><h2>أقسام المحل</h2>
                <a onClick={() => go('products')}>كل المنتجات ←</a></div>
              <div className="cats">
                {data.categories.map((c) => (
                  <div className="cat" key={c.id} onClick={() => { setCatId(c.id); go('category'); }}>
                    <div className="arch">
                      {c.image_url ? <img src={c.image_url} alt={c.name} />  : <span className="ph"><Ic n="sofa" s={40} sw={1.2} /></span>}
                      {catNewCount(c.id) > 0 && <span className="badge-new">جديد · {catNewCount(c.id)}</span>}
                    </div>
                    <span>{c.name}</span>
                  </div>
                ))}
              </div>
            </section>

            {offers.length > 0 && (
              <section className="sec">
                <div className="sec-head"><h2><Ic n="tag" s={19} /> عروض المحل</h2><a onClick={() => go('page', 'offers')}>كل العروض ←</a></div>
                <div className="grid">
                  {offers.slice(0, 4).map((o, i) => (
                    <Card key={o.id} ctx={ctx} item={o} unseen={unseenSet.has(`offer:${o.id}`)}
                      onOpen={() => openViewer(offers, i)} />))}
                </div>
              </section>
            )}


            <section className="sec">
              <div className="sec-head"><h2><Ic n="star" s={18} /> منتجات مميزة</h2>
                <a onClick={() => go('products')}>كل المنتجات ←</a></div>
              <div className="grid">
                {(products.filter((p) => p.featured).length ? products.filter((p) => p.featured) : products)
                  .slice(0, 8).map((p) => (
                    <Card key={p.id} ctx={ctx} item={p} unseen={unseenSet.has(`product:${p.id}`)}
                      onOpen={() => openViewer(products, products.findIndex((x) => x.id === p.id))} />))}
              </div>
            </section>

            <section className="sec">
              <div className="sec-head"><h2><Ic n="layers" s={19} /> خدمات المحل</h2></div>
              <div className="entry-grid">
                {[['offers', 'tag', 'العروض', 'أحدث عروض المحل مع العدّ التنازلي'],
                  ['tour', 'film', 'جولة المحل', 'صور وفيديوهات من داخل المحل'],
                  ['booking', 'calendar', 'حجز زيارة', 'احجز موعد زيارتك للمحل'],
                  ['curtain', 'curtain', 'حاسبة الستائر', 'احسب قماش ستائرك بالمقاس'],
                  ['about', 'info', 'من نحن', 'تعرّف على المحل وأقسامه'],
                  ['faq', 'help', 'الأسئلة الشائعة', 'إجابات سريعة عن المحل'],
                  ['contact', 'pin', 'تواصل معنا والخريطة', 'العنوان والأرقام والاتجاهات']].map(([p, ic, t, d]) => (
                  <div key={p} className={`entry ${openEntry === p ? 'open' : ''}`}>
                    <button className="entry-head" onClick={() => setOpenEntry(openEntry === p ? '' : p)}>
                      <span className="entry-ic"><Ic n={ic} s={21} /></span>{t}
                      <Ic n="chevD" s={16} style={{ marginInlineStart: 'auto', transform: openEntry === p ? 'rotate(180deg)' : 'none', transition: '.2s' }} />
                    </button>
                    {openEntry === p && (
                      <div className="entry-body"><p>{d}</p>
                        <button className="btn sm" onClick={() => go('page', p)}>فتح {t}</button></div>)}
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>)}

        {view === 'products' && <Catalog ctx={ctx} products={products} unseenSet={unseenSet}
          catNewCount={catNewCount} openViewer={openViewer} initialCat={null} />}
        {view === 'category' && <Catalog ctx={ctx} products={products} posts={posts} unseenSet={unseenSet}
          catNewCount={catNewCount} openViewer={openViewer} initialCat={catId} />}
        {view === 'posts' && (
          <div className="wrap page"><h1><Ic n="news" s={22} /> منشورات المحل</h1>
            {posts.length === 0 ? <div className="empty"><span className="big"><Ic n="news" s={38} /></span>لا منشورات بعد</div>
              : <div className="grid">{posts.map((p, i) => (
                  <Card key={p.id} ctx={ctx} item={p} unseen={unseenSet.has(`post:${p.id}`)}
                    onOpen={() => openViewer(posts, i)} />))}</div>}
          </div>
        )}
        {view === 'favorites' && (
          <div className="wrap page"><h1><Ic n="bookmark" s={22} /> المفضلة</h1>
            {(() => {
              const favs = [...products, ...posts, ...offers]
                .filter((x) => data.mine.favorites.includes(`${x.type}:${x.id}`));
              return favs.length === 0
                ? <div className="empty"><span className="big"><Ic n="bookmark" s={38} /></span>لا عناصر محفوظة بعد — اضغط علامة الحفظ على أي منتج أو منشور</div>
                : <div className="grid">{favs.map((x, i) => (
                    <Card key={`${x.type}-${x.id}`} ctx={ctx} item={x} onOpen={() => openViewer(favs, i)} />))}</div>;
            })()}
          </div>
        )}
        {view === 'account' && <Account ctx={ctx} setOrderForm={setOrderForm} />}
        {view === 'admin' && data.user.role === 'admin' && <Admin ctx={ctx} />}
        {view === 'page' && <InfoPage ctx={ctx} page={page} offers={offers} posts={posts}
          unseenSet={unseenSet} openViewer={openViewer} setOrderForm={setOrderForm} />}
      </main>

      <footer className="footer"><div className="wrap">
        <div className="row">
          <img src="/logo.jpg" alt="" />
          <div style={{ flex: 1, minWidth: 180 }}><b>{s.store_name}</b>
            <div style={{ opacity: .85 }}>{s.slogan}</div></div>
          <a className="cbtn" href={`tel:${s.phone}`} aria-label="اتصال"><Ic n="phone" s={16} /></a>
          <a className="cbtn wa" target="_blank" rel="noreferrer" aria-label="واتساب"
            href={waMessage(s, { title: 'استفسار عام' })}><Ic n="whatsapp" s={17} /></a>
          <a className="cbtn" target="_blank" rel="noreferrer" href={s.facebook} aria-label="فيسبوك"><Ic n="facebook" s={16} /></a>
        </div>
        <div className="faddr"><Ic n="pin" s={14} /> {s.address}</div>
        <button className="hours-line" onClick={() => setHoursOpen(!hoursOpen)}>
          <Ic n="clock" s={14} />
          <span className={status.open ? 'open-now' : 'closed-now'}>
            {status.open ? `مفتوح الآن · يغلق ${status.closes - 12} مساءً` : 'مغلق الآن'}</span>
          <span>· ساعات العمل</span>
          <Ic n="chevD" s={14} style={{ transform: hoursOpen ? 'rotate(180deg)' : 'none', transition: '.2s' }} />
        </button>
        {hoursOpen && <div className="hours-full">{(s.hours || '').split('|').map((h, i) => <div key={i}>{h}</div>)}</div>}
        <div className="links">
          {[['about', 'من نحن'], ['offers', 'العروض'], ['tour', 'جولة المحل'], ['booking', 'حجز زيارة'],
            ['curtain', 'حاسبة الستائر'], ['faq', 'الأسئلة الشائعة'], ['contact', 'تواصل معنا والخريطة']]
            .map(([p, l]) => <a key={p} onClick={() => go('page', p)}>{l}</a>)}
        </div>
        <div className="copy">© {s.store_name} — صنعاء · {s.slogan}</div>
      </div></footer>

      <nav className="bottombar">
        {[['home', 'home', 'الرئيسية'], ['products', 'grid', 'المنتجات'], ['posts', 'news', 'المنشورات'],
          ['favorites', 'bookmark', 'المفضلة'], ['account', 'user', 'حسابي']].map(([v, ic, l]) => (
          <button key={v} className={view === v ? 'on' : ''} onClick={() => go(v)}>
            <span className="ic"><Ic n={ic} s={20} /></span>{l}
            {v === 'home' && unseenCount > 0 && <span className="cnt">{unseenCount}</span>}
          </button>
        ))}
      </nav>

      {viewer && <Viewer ctx={ctx} items={viewer.items} start={viewer.start} onClose={closeViewer} />}
      {orderForm && (
        <Sheet title={orderForm.title} onClose={() => setOrderForm(null)}>
          <form onSubmit={submitOrder}>
            <label>الاسم</label>
            <input value={orderForm.name} onChange={(e) => setOrderForm({ ...orderForm, name: e.target.value })} required />
            <label>رقم الهاتف / واتساب</label>
            <input dir="ltr" value={orderForm.phone} onChange={(e) => setOrderForm({ ...orderForm, phone: e.target.value })} required />
            <label>التفاصيل</label>
            <textarea rows={4} value={orderForm.details}
              onChange={(e) => setOrderForm({ ...orderForm, details: e.target.value })} />
            <button className="btn wa" style={{ width: '100%', marginTop: 14 }}><Ic n="whatsapp" s={17} /> إرسال عبر واتساب</button>
          </form>
        </Sheet>
      )}
      {notifOpen && (
        <Sheet title="الإشعارات" onClose={() => setNotifOpen(false)}>
          {(data.notifications || []).length === 0
            ? <div className="empty"><span className="big"><Ic n="bell" s={38} /></span>لا إشعارات بعد</div>
            : data.notifications.map((n) => (
              <div className={`notif ${n.is_read ? '' : 'unread'}`} key={n.id}
                onClick={() => {
                  setNotifOpen(false);
                  const src = n.target_type === 'product' ? products : n.target_type === 'post' ? posts : offers;
                  const idx = src.findIndex((x) => x.id === n.target_id);
                  if (idx >= 0) openViewer(src, idx);
                }}>
                <span className="entry-ic"><Ic n="bell" s={17} /></span>
                <div><b>{n.title}</b>{n.body && <div>{n.body}</div>}
                  <small>{timeAgo(n.created_at)}</small></div>
              </div>))}
        </Sheet>
      )}
      {lastOrder && (
        <Sheet title="تم استلام طلبك" onClose={() => setLastOrder(null)}>
          <p>رقم طلبك <b>#{lastOrder.id}</b> — {lastOrder.kindLabel}. أرسلنا التفاصيل عبر واتساب،
            ويمكنك أيضًا مشاركة بطاقة الطلب كصورة.</p>
          <button className="btn" style={{ width: '100%' }} onClick={async () => {
            try { await shareOrderCard(s, lastOrder); } catch { toast('تعذرت المشاركة'); }
          }}><Ic n="share" s={17} /> مشاركة بطاقة الطلب</button>
        </Sheet>
      )}
      {!adDismissed && (data.videoAds || []).length > 0 && data.user.role !== 'admin' &&
        localStorage.getItem('adHideDay') !== new Date().toDateString() && (
        <div className="ad-overlay">
          <div className="ad-box">
            <button className="ad-x" aria-label="إغلاق" onClick={() => setAdDismissed(true)}><Ic n="close" s={16} /></button>
            <video src={data.videoAds[0].media_url} autoPlay muted loop playsInline />
            {data.videoAds[0].title && <div className="ad-title">{data.videoAds[0].title}</div>}
            <div className="rowbtns" style={{ justifyContent: 'center', marginTop: 10 }}>
              <button className="btn sm ghost" onClick={() => {
                localStorage.setItem('adHideDay', new Date().toDateString()); setAdDismissed(true);
              }}>لا تُظهر اليوم</button>
              <button className="btn sm" onClick={() => setAdDismissed(true)}>متابعة التصفح</button>
            </div>
          </div>
        </div>
      )}
      {toastMsg && <div className="toast">{toastMsg}</div>}
    </div>
  );
}

function Catalog({ ctx, products, posts = [], unseenSet, catNewCount, openViewer, initialCat }) {
  const { data } = ctx;
  const [cat, setCat] = useState(initialCat);
  const [search, setSearch] = useState('');
  useEffect(() => setCat(initialCat), [initialCat]);
  const sortNewFirst = (arr, type) => [...arr].sort((a, b) =>
    (unseenSet.has(`${type}:${b.id}`) ? 1 : 0) - (unseenSet.has(`${type}:${a.id}`) ? 1 : 0) || b.id - a.id);
  let list = products.filter((p) => (!cat || p.category_id === cat) &&
    (!search || p.title.includes(search) || (p.description || '').includes(search)));
  list = sortNewFirst(list, 'product');
  const catPosts = cat ? sortNewFirst(posts.filter((p) => p.category_id === cat), 'post') : [];
  const catName = data.categories.find((c) => c.id === cat)?.name;
  return (
    <div className="wrap page">
      <h1><Ic n="sofa" s={23} /> {catName || 'منتجات المحل'}</h1>
      <div className="chips">
        <button className={`chip ${!cat ? 'on' : ''}`} onClick={() => setCat(null)}>الكل</button>
        {data.categories.map((c) => (
          <button key={c.id} className={`chip ${cat === c.id ? 'on' : ''}`} onClick={() => setCat(c.id)}>
            {c.name}{catNewCount(c.id) > 0 && <span className="dot">جديد {catNewCount(c.id)}</span>}
          </button>
        ))}
      </div>
      <input className="searchbar" placeholder="ابحث عن منتج…" value={search}
        onChange={(e) => setSearch(e.target.value)} />
      {catPosts.length > 0 && (<>
        <h2 style={{ color: 'var(--walnut)', fontSize: 17 }}>منشورات هذا القسم</h2>
        <div className="grid" style={{ marginBottom: 18 }}>
          {catPosts.map((p, i) => (
            <Card key={p.id} ctx={ctx} item={p} unseen={unseenSet.has(`post:${p.id}`)}
              onOpen={() => openViewer(catPosts, i)} />))}
        </div>
        <h2 style={{ color: 'var(--walnut)', fontSize: 17 }}>منتجات القسم</h2>
      </>)}
      {list.length === 0
        ? <div className="empty"><span className="big"><Ic n="sofa" s={38} /></span>لا منتجات هنا بعد</div>
        : <div className="grid">{list.map((p, i) => (
            <Card key={p.id} ctx={ctx} item={p} unseen={unseenSet.has(`product:${p.id}`)}
              onOpen={() => openViewer(list, i)} />))}</div>}
    </div>
  );
}

function Account({ ctx, setOrderForm }) {
  const { data, refresh, toast, go } = ctx;
  const u = data.user;
  const [f, setF] = useState({ name: u.name, phone: u.phone || '', region: u.region || '' });
  const save = async () => {
    try { await api('updateProfile', f); toast('تم حفظ بياناتك ✓'); refresh(); }
    catch (e) { toast(e.message); }
  };
  const logout = async () => { await api('logout'); refresh(); };
  return (
    <div className="wrap page">
      <h1><Ic n="user" s={22} /> حسابي</h1>
      <div className="panel" style={{ textAlign: 'center' }}>
        <div className="ava" style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--walnut)', color: 'var(--brass2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, fontWeight: 800, margin: '0 auto' }}>
          {(u.name || '؟')[0]}</div>
        <h3 style={{ marginBottom: 2 }}>{u.name}</h3>
        <div style={{ color: 'var(--muted)', fontSize: 13 }} dir="ltr">{u.email}</div>
        <div style={{ marginTop: 8 }}><span className="follow-badge">تتابع المحل ✓</span>
          {u.role === 'admin' && <> <span className="tag"><Ic n="shield" s={12} /> مدير المحل</span></>}</div>
      </div>
      <div className="panel"><h3>بياناتي</h3>
        <label>الاسم</label><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <label>رقم الهاتف</label><input dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <label>المدينة / المنطقة</label><input value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} />
        <button className="btn sm" style={{ marginTop: 12 }} onClick={save}>حفظ</button>
      </div>
      <div className="menu-list">
        {u.role === 'admin' && <button onClick={() => go('admin')}><Ic n="shield" s={18} /> الإدارة والداش بورد<span className="arr">←</span></button>}
        <button onClick={() => go('favorites')}><Ic n="bookmark" s={18} /> المفضلة<span className="arr">←</span></button>
        <button onClick={() => setOrderForm({ title: 'استفسار عام', kind: 'inquiry', kindLabel: 'استفسار', name: u.name, phone: u.phone || '', details: '' })}>
          <Ic n="whatsapp" s={18} /> إرسال استفسار<span className="arr">←</span></button>
        <button onClick={() => go('page', 'booking')}><Ic n="calendar" s={18} /> حجز زيارة للمحل<span className="arr">←</span></button>
        <button onClick={() => go('page', 'curtain')}><Ic n="curtain" s={18} /> حاسبة الستائر<span className="arr">←</span></button>
        <button onClick={logout} style={{ color: '#B3122B' }}><Ic n="logout" s={18} /> تسجيل الخروج<span className="arr">←</span></button>
      </div>
    </div>
  );
}

function InfoPage({ ctx, page, offers, posts, unseenSet, openViewer, setOrderForm }) {
  const { data, go } = ctx;
  const s = data.settings;
  const [curtain, setCurtain] = useState({ width: '', height: '', type: 'شيفون', layers: 'طبقة واحدة' });
  const [countdown, setCountdown] = useState('');
  const nextOffer = offers.find((o) => o.ends_at && new Date(o.ends_at) > new Date());
  useEffect(() => {
    if (!nextOffer) return;
    const t = setInterval(() => {
      const diff = new Date(nextOffer.ends_at) - Date.now();
      if (diff <= 0) { setCountdown('انتهى العرض'); return; }
      const d = Math.floor(diff / 86400000), h = Math.floor(diff / 3600000) % 24,
        m = Math.floor(diff / 60000) % 60, sec = Math.floor(diff / 1000) % 60;
      setCountdown(`${d} يوم و${h} ساعة و${m} دقيقة و${sec} ثانية`);
    }, 1000);
    return () => clearInterval(t);
  }, [nextOffer]);

  if (page === 'about') return (
    <div className="wrap page"><h1>من نحن</h1>
      <div className="panel" style={{ textAlign: 'center' }}>
        <img src="/logo.jpg" alt="" style={{ width: 100, height: 100, borderRadius: '50%', border: '3px solid var(--brass2)' }} />
        <h3>{s.store_name}</h3><p>{s.slogan}</p></div>
      <div className="panel">
        <p>محل {s.store_name} في صنعاء متخصص في المجالس العربية والقطنية والمغربية ومجالس الوجهين، والكنب والانتريهات والستائر — بجودة عالية وأسعار جملة الجملة.</p>
        <p><Ic n="pin" s={15} /> {s.address}</p>
        <p><Ic n="phone" s={15} /> <a href={`tel:${s.phone}`}>{s.phone}</a> · <Ic n="whatsapp" s={15} /> واتساب: <span dir="ltr">+{s.whatsapp}</span></p>
        <p><Ic n="clock" s={15} /> {(s.hours || '').split('|').join(' · ')}</p>
      </div>
    </div>);
  if (page === 'offers') return (
    <div className="wrap page"><h1><Ic n="tag" s={22} /> عروض المحل</h1>
      {nextOffer && countdown && <p>ينتهي عرض «{nextOffer.title}» خلال: <span className="countdown">{countdown}</span></p>}
      {offers.length === 0 ? <div className="empty"><span className="big"><Ic n="tag" s={38} /></span>لا عروض حاليًا — تابعنا ليصلك كل جديد</div>
        : <div className="grid">{offers.map((o, i) => (
            <Card key={o.id} ctx={ctx} item={o} unseen={unseenSet.has(`offer:${o.id}`)}
              onOpen={() => openViewer(offers, i)} />))}</div>}
    </div>);
  if (page === 'tour') return (
    <div className="wrap page"><h1><Ic n="film" s={22} /> جولة المحل</h1>
      <p style={{ color: 'var(--muted)' }}>شاهد أحدث منشورات وفيديوهات المحل من الداخل.</p>
      {(data.gallery || []).length > 0 && (
        <div className="grid" style={{ marginBottom: 16 }}>
          {data.gallery.map((g, i) => (
            <div className="card" key={g.id} onClick={() => openViewer(
              data.gallery.map((x) => ({ id: x.id, type: 'post', title: x.caption || 'من داخل المحل', media_url: x.image_url, media_type: 'image', body: '' })), i)}>
              <div className="thumb"><img src={g.image_url} alt={g.caption || ''} loading="lazy" /></div>
              {g.caption && <div className="body"><div className="title">{g.caption}</div></div>}
            </div>))}
        </div>)}
      {posts.length === 0 ? <div className="empty"><span className="big"><Ic n="film" s={38} /></span>لا فيديوهات بعد</div>
        : <div className="grid">{posts.map((p, i) => (
            <Card key={p.id} ctx={ctx} item={p} unseen={unseenSet.has(`post:${p.id}`)}
              onOpen={() => openViewer(posts, i)} />))}</div>}
    </div>);
  if (page === 'booking') return (
    <div className="wrap page"><h1><Ic n="calendar" s={22} /> حجز زيارة</h1>
      <div className="panel"><p>احجز موعد زيارتك للمحل وسنستقبلك في الوقت المناسب لك.</p>
        <button className="btn wa" onClick={() => setOrderForm({
          title: 'حجز زيارة للمحل', kind: 'booking', kindLabel: 'حجز زيارة',
          name: data.user.name, phone: data.user.phone || '',
          details: 'أرغب بحجز زيارة للمحل في يوم: … الساعة: …',
        })}><Ic n="whatsapp" s={17} /> احجز عبر واتساب</button></div>
    </div>);
  if (page === 'curtain') {
    const w = parseFloat(curtain.width) || 0, h = parseFloat(curtain.height) || 0;
    const fabric = w && h ? (w * 2).toFixed(1) : null;
    return (
      <div className="wrap page"><h1><Ic n="curtain" s={18} /> حاسبة الستائر</h1>
        <div className="panel">
          <div className="grid2">
            <div><label>عرض النافذة (متر)</label>
              <input type="number" step="0.1" value={curtain.width} onChange={(e) => setCurtain({ ...curtain, width: e.target.value })} /></div>
            <div><label>الارتفاع (متر)</label>
              <input type="number" step="0.1" value={curtain.height} onChange={(e) => setCurtain({ ...curtain, height: e.target.value })} /></div>
            <div><label>نوع القماش</label>
              <select value={curtain.type} onChange={(e) => setCurtain({ ...curtain, type: e.target.value })}>
                {['شيفون', 'بلاك أوت', 'مطرز', 'قطيفة', 'كتان'].map((t) => <option key={t}>{t}</option>)}</select></div>
            <div><label>الطبقات</label>
              <select value={curtain.layers} onChange={(e) => setCurtain({ ...curtain, layers: e.target.value })}>
                <option>طبقة واحدة</option><option>طبقتان</option></select></div>
          </div>
          {fabric && <div className="ok">القماش التقريبي المطلوب: <b>{fabric} متر</b> بعرض {curtain.width}م وارتفاع {curtain.height}م
            (مع كسرات مضاعفة) — السعر النهائي عند التواصل.</div>}
          <button className="btn wa" style={{ marginTop: 14 }} onClick={() => setOrderForm({
            title: 'طلب ستائر', kind: 'curtain', kindLabel: 'حاسبة الستائر',
            name: data.user.name, phone: data.user.phone || '',
            details: `ستائر ${curtain.type} — ${curtain.layers} — العرض ${curtain.width || '؟'}م × الارتفاع ${curtain.height || '؟'}م${fabric ? ` — قماش تقريبي ${fabric}م` : ''}`,
          })}><Ic n="whatsapp" s={17} /> أرسل الطلب واتساب</button>
        </div>
      </div>);
  }
  if (page === 'faq') return (
    <div className="wrap page faq"><h1><Ic n="help" s={22} /> الأسئلة الشائعة</h1>
      {[['أين يقع المحل؟', s.address],
        ['ما هي ساعات العمل؟', (s.hours || '').split('|').join('، ')],
        ['كيف أعرف الأسعار؟', 'الأسعار عند التواصل — اضغط زر الواتساب على أي منتج وسيصلنا استفسارك مع رابط المنتج مباشرة.'],
        ['هل يوجد توصيل؟', 'تواصل معنا واتساب لمعرفة إمكانية التوصيل داخل صنعاء وخارجها.'],
        ['هل يمكن تفصيل مجالس وستائر حسب المقاس؟', 'نعم، تواصل معنا بالمقاسات وسنجهز لك طلبك.'],
        ['كيف أتابع جديد المحل؟', 'بمجرد تسجيلك أنت تتابع المحل تلقائيًا، وستظهر علامة «جديد» على كل ما لم تفتحه بعد.'],
      ].map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
    </div>);
  // contact
  const lat = s.lat || '15.347926', lng = s.lng || '44.181286';
  return (
    <div className="wrap page"><h1><Ic n="pin" s={22} /> تواصل معنا والخريطة</h1>
      <div className="panel">
        <p><Ic n="pin" s={15} /> {s.address}</p>
        <p><Ic n="phone" s={15} /> اتصال: <a href={`tel:${s.phone}`}>{s.phone}</a></p>
        <p><Ic n="whatsapp" s={15} /> واتساب: <a target="_blank" rel="noreferrer" href={`https://wa.me/${s.whatsapp}`} dir="ltr">+{s.whatsapp}</a></p>
        <p><Ic n="clock" s={15} /> {(s.hours || '').split('|').map((h, i) => <span key={i}>{h}<br /></span>)}</p>
        <div className="rowbtns">
          <a className="btn wa sm" target="_blank" rel="noreferrer"
            href={waMessage(s, { title: 'استفسار عام' })}><Ic n="whatsapp" s={17} /> واتساب</a>
          <a className="btn dark sm" target="_blank" rel="noreferrer"
            href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`}><Ic n="nav" s={15} /> الاتجاهات</a>
          <a className="btn ghost sm" target="_blank" rel="noreferrer" href={s.facebook}>فيسبوك</a>
        </div>
      </div>
      <iframe className="map" title="خريطة المحل" loading="lazy"
        src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(lng) - 0.01}%2C${Number(lat) - 0.006}%2C${Number(lng) + 0.01}%2C${Number(lat) + 0.006}&layer=mapnik&marker=${lat}%2C${lng}`} />
    </div>);
}
