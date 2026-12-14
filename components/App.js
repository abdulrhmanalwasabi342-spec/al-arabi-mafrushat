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
      if (el) window.google?.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', width: 320, text: 'continue_with', locale: 'ar' });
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
      <div className="auth-in">
        <img className="logo-disc" src="/logo.jpg" alt="العربي للمفروشات" />
        <h1>{s.store_name || 'العربي للمفروشات'}</h1>
        <div className="slogan">{s.slogan || 'فخامة وجودة بأسعار جملة الجملة'}</div>
        <div className="auth-card">
          <div className="tabs">
            <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>تسجيل الدخول</button>
            <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>حساب جديد</button>
          </div>
          {data?.googleClientId ? <div id="gbtn" /> : null}
          <div className="divider"><span>أو بالهاتف / البريد</span></div>
          <form onSubmit={submit}>
            {mode === 'register' && (<>
              <label>الاسم الكامل</label>
              <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
              <label>المدينة / المنطقة (اختياري)</label>
              <input value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} placeholder="مثال: صنعاء — حدة" />
            </>)}
            <label>الهاتف / البريد الإلكتروني</label>
            <input dir="ltr" style={{ textAlign: 'start' }} value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
              placeholder="77xxxxxxx أو name@mail.com" required />
            <label>كلمة المرور</label>
            <PasswordField value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="٦ أحرف على الأقل" />
            {err && <div className="err">{err}</div>}
            <button className="btn" disabled={busy}>{busy ? 'جارٍ…' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
          </form>
        </div>
        <div className="auth-addr"><Ic n="pin" s={14} /> {s.address || 'صنعاء — شارع 16، القبة الخضراء'}</div>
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
  const rawImg = item.media_url || item.image_url;
  const img = !rawImg || rawImg === '/logo.jpg' ? '/hero.jpg' : rawImg;
  const isVideo = item.media_type === 'video';
  const toggle = async (action, e) => {
    e.stopPropagation();
    try { await api(action, { targetType: item.type, targetId: item.id }); refresh(); }
    catch (ex) { toast(ex.message); }
  };
  const wa = waMessage(data.settings, { title: item.title, type: item.type, id: item.id, price: item.price, showPrice: item.show_price });
  return (
    <div className="card" onClick={onOpen}>
      <div className="thumb">
        {isVideo
          ? <video src={img} muted playsInline preload="metadata" />
          : <img src={img} alt={item.title} loading="lazy" />}
        {isVideo && <span className="play-ic"><span><Ic n="play" s={22} fill="currentColor" sw={1} /></span></span>}
        {unseen && <span className="badge-new">جديد</span>}
        {item.featured && <span className="badge-feat"><Ic n="star" s={11} fill="currentColor" sw={1} /> مميز</span>}
        {item.pinned && !item.featured && <span className="badge-feat"><Ic n="pin2" s={11} /> مثبت</span>}
        {item.type === 'post' && (
          <span className="badge-media"><Ic n={isVideo ? 'film' : 'image'} s={12} /> {isVideo ? 'فيديو' : 'صورة'}</span>)}
        {isVideo && item.show_price && item.price
          ? <span className="badge-price">{fmtPrice(item.price)}</span> : null}
        <button className={`heart-btn ${faved ? 'on' : ''}`} aria-label="المفضلة"
          onClick={(e) => toggle('toggleFavorite', e)}>
          <Ic n="heart" s={20} fill={faved ? '#e11d48' : 'none'} /></button>
      </div>
      <div className="body">
        {item.category_name && <div className="cat-name">{item.category_name}</div>}
        <div className="title">{item.title}</div>
        <div className="meta">
          {rating
            ? <span className="rate-mini"><Ic n="star" s={13} fill="#C08A2D" sw={1} /> {rating.avg} ({rating.c})</span>
            : <span className="rate-mini"><Ic n="star" s={13} /> جديد</span>}
          {item.created_at && <span>{timeAgo(item.created_at)}</span>}
        </div>
        <div className="foot">
          {item.show_price && item.price
            ? <span className="price">{fmtPrice(item.price)}</span>
            : <span className="price-ask">السعر عند التواصل</span>}
          <a className="wa-circle" target="_blank" rel="noreferrer" aria-label="واتساب"
            onClick={(e) => e.stopPropagation()} href={wa}><Ic n="whatsapp" s={21} /></a>
        </div>
        <div className="iconrow">
          <button className={`ibtn ${liked ? 'on' : ''}`} onClick={(e) => toggle('toggleReaction', e)} aria-label="إعجاب">
            <Ic n="heart" s={18} fill={liked ? '#e11d48' : 'none'} /><small>{data.counts[`reactions:${key}`] || 0}</small></button>
          <button className="ibtn" onClick={onOpen} aria-label="التعليقات">
            <Ic n="comment" s={18} /><small>{data.comments.filter((c) => c.target_type === item.type && c.target_id === item.id).length}</small></button>
          <button className={`ibtn fav ${faved ? 'on' : ''}`} onClick={(e) => toggle('toggleFavorite', e)} aria-label="حفظ">
            <Ic n="bookmark" s={17} fill={faved ? '#B98A3E' : 'none'} /></button>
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
  const [moreOpen, setMoreOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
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
    <img src="/logo.jpg" alt="" className="logo-disc" style={{ width: 92, height: 92 }} />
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
        <img className="logo-disc" src="/logo.jpg" alt="" onClick={() => go('home')} />
        <div className="brand"><b>{s.store_name}</b><span>{s.slogan}</span></div>
        <nav className="hnav">
          {[['home', 'الرئيسية'], ['products', 'المنتجات'], ['posts', 'المنشورات']].map(([v, l]) => (
            <button key={v} className={view === v ? 'on' : ''} onClick={() => go(v)}>{l}</button>))}
          <button className={view === 'page' && page === 'offers' ? 'on' : ''} onClick={() => go('page', 'offers')}>العروض</button>
          <span className="more-wrap">
            <button onClick={() => setMoreOpen(!moreOpen)}>المزيد <Ic n="chevD" s={15} /></button>
            {moreOpen && (
              <span className="more-menu">
                {[['tour', 'film', 'جولة المحل'], ['curtain', 'curtain', 'حاسبة الستائر'],
                  ['booking', 'calendar', 'حجز زيارة'], ['about', 'info', 'من نحن'],
                  ['faq', 'help', 'الأسئلة الشائعة'], ['contact', 'pin', 'تواصل معنا والخريطة']]
                  .map(([pg, ic, l]) => (
                    <button key={pg} onClick={() => { setMoreOpen(false); go('page', pg); }}>
                      <span className="mic"><Ic n={ic} s={18} /></span>{l}</button>))}
              </span>)}
          </span>
        </nav>
        <span className="hspacer" />
        <button className="hicon hdesk" aria-label="المفضلة" onClick={() => go('favorites')}>
          <Ic n="heart" s={20} fill="#e11d48" sw={1} /></button>
        <button className="hicon" aria-label="الإشعارات" onClick={() => {
          setNotifOpen(true); api('markNotificationsRead').then(refresh).catch(() => {});
        }}><Ic n="inbox" s={20} />{data.unread > 0 && <span className="hcnt">{data.unread}</span>}</button>
        {data.user.role === 'admin' && (
          <button className="hicon hdesk" aria-label="الإدارة" title="الإدارة" onClick={() => go('admin')}>
            <Ic n="shield" s={20} /></button>)}
        <button className="hicon hdesk" aria-label="حسابي" onClick={() => go('account')}><Ic n="user" s={20} /></button>
        <a className="hwa" target="_blank" rel="noreferrer" aria-label="واتساب"
          href={waMessage(s, { title: 'استفسار عام عن المحل' })}><Ic n="whatsapp" s={19} /><span className="hwa-txt">واتساب</span></a>
        <button className="hicon burger" aria-label="القائمة" onClick={() => setDrawerOpen(true)}>
          <Ic n="menu" s={20} /></button>
      </div></header>
      {drawerOpen && (
        <div className="drawer" onClick={() => setDrawerOpen(false)}>
          <div className="drawer-in" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <img className="logo-disc" src="/logo.jpg" alt="" />
              <div className="brand"><b>{s.store_name}</b><span>{s.slogan}</span></div>
              <button className="hicon" style={{ marginInlineStart: 'auto' }} aria-label="إغلاق"
                onClick={() => setDrawerOpen(false)}><Ic n="close" s={19} /></button>
            </div>
            <div className="more-menu">
              {[['home', 'home', 'الرئيسية'], ['products', 'grid', 'المنتجات'], ['posts', 'news', 'المنشورات'],
                ['favorites', 'heart', 'المفضلة'], ['account', 'user', 'حسابي']].map(([v, ic, l]) => (
                <button key={v} onClick={() => { setDrawerOpen(false); go(v); }}>
                  <span className="mic"><Ic n={ic} s={18} /></span>{l}</button>))}
              {[['offers', 'tag', 'العروض'], ['tour', 'film', 'جولة المحل'], ['curtain', 'curtain', 'حاسبة الستائر'],
                ['booking', 'calendar', 'حجز زيارة'], ['about', 'info', 'من نحن'],
                ['faq', 'help', 'الأسئلة الشائعة'], ['contact', 'pin', 'تواصل معنا والخريطة']]
                .map(([pg, ic, l]) => (
                  <button key={pg} onClick={() => { setDrawerOpen(false); go('page', pg); }}>
                    <span className="mic"><Ic n={ic} s={18} /></span>{l}</button>))}
              {data.user.role === 'admin' && (
                <button onClick={() => { setDrawerOpen(false); go('admin'); }}>
                  <span className="mic"><Ic n="shield" s={18} /></span>الإدارة</button>)}
            </div>
          </div>
        </div>
      )}

      <main className="main">
        {view === 'home' && (<>
          <section className="hero">
            <img className="hero-img" src="/hero.jpg" alt="" />
            <div className="hero-in">
              <img className="logo-disc" src="/logo.jpg" alt="" />
              <span className="addr-pill"><Ic n="pin" s={14} /> صنعاء — شارع 16، القبة الخضراء</span>
              <h1>{s.store_name}</h1>
              <p className="slogan">{s.slogan}</p>
              <p className="desc">مجالس عربية وقطنية ومغربي ووجهين، كنب وانتريهات وستائر — تفصيل حسب الطلب وجودة تليق ببيتك.</p>
              <div className="hero-ctas">
                <button className="btn" onClick={() => go('products')}><Ic n="sofa" s={18} /> تصفح المنتجات</button>
                <a className="btn wa" target="_blank" rel="noreferrer"
                  href={waMessage(s, { title: 'استفسار عام عن المحل' })}><Ic n="whatsapp" s={18} /> اطلب واتساب</a>
              </div>
              <div className="follow-strip"><Ic n="heart" s={17} fill="#e11d48" sw={1} /> تتابع المحل ✓</div>
              <div className="hero-stats">
                <span>{data.categories.length} أقسام</span>
                <span>{data.products.length} منتج</span>
                <span>تفصيل حسب الطلب</span>
                <span>أسعار جملة الجملة</span>
              </div>
            </div>
          </section>

          <div className="wrap">
            <section className="sec">
              <div className="ticker">
                {posts[0] && <span><Ic n="spark" s={16} /> {posts[0].title} · {timeAgo(posts[0].created_at)}</span>}
                {products[0] && <span><Ic n="sofa" s={16} /> أحدث منتج: {products[0].title}</span>}
                {offers[0] && <span><Ic n="tag" s={16} /> {offers[0].title}</span>}
                <span><Ic n="pin" s={16} /> صنعاء — شارع 16، القبة الخضراء</span>
                <span><Ic n="clock" s={16} /> {status.open ? `مفتوح الآن · يغلق ${status.closes - 12} مساءً` : 'مغلق الآن'}</span>
              </div>
              <div className="sec-head">
                <div>
                  <h2 className="red"><Ic n="spark" s={24} /> الجديد وصل</h2>
                  <div className="sub">{unseenCount > 0 ? `${unseenCount} جديد لم تفتحه بعد` : 'كل جديد المحل أولًا بأول'}</div>
                </div>
                <button className="btn ghost sm" onClick={() => go('posts')}>كل المنشورات</button>
              </div>
              {posts.length === 0
                ? <div className="empty"><span className="big"><Ic n="news" s={38} /></span>لا منشورات بعد</div>
                : <div className="grid">{posts.slice(0, 8).map((p, i) => (
                    <Card key={p.id} ctx={ctx} item={p} unseen={unseenSet.has(`post:${p.id}`)}
                      onOpen={() => openViewer(posts, i)} />))}</div>}
            </section>

            <section className="sec">
              <div className="center-head">
                <div className="ornament"><i /><Ic n="spark" s={16} /><i /></div>
                <h2>أقسام المحل</h2>
                <div className="sub">اختر قسمك وتصفح منتجاته ومنشوراته</div>
              </div>
              <div className="cats">
                {data.categories.map((c, ci) => (
                  <div className="cat" key={c.id} onClick={() => { setCatId(c.id); go('category'); }}>
                    <div className="arch">
                      <img src={c.image_url || '/hero.jpg'} alt={c.name} loading="lazy" style={c.image_url ? undefined : { objectPosition: `${[50,18,82,35,65,25,75][ci % 7]}% 50%` }} />
                      {catNewCount(c.id) > 0 && <span className="badge-new">جديد · {catNewCount(c.id)}</span>}
                    </div>
                    <span className="cname">{c.name}</span>
                    <span className="ccount">{products.filter((x) => x.category_id === c.id).length} منتج</span>
                  </div>
                ))}
              </div>
              <div className="center-cta">
                <button className="btn ghost" onClick={() => go('products')}>عرض كل المنتجات</button>
              </div>
            </section>

            <section className="sec" style={{ paddingBottom: 8 }}>
              <div className="center-head">
                <div className="ornament"><i /><Ic n="spark" s={16} /><i /></div>
                <h2>تصفح المحل</h2>
                <div className="sub">كل خدمات المحل في مكان واحد</div>
              </div>
              <div className="entry-grid">
                {[['products', '', 'sofa', 'المنتجات', 'مجالس وكنب وستائر المحل'],
                  ['posts', '', 'news', 'المنشورات', 'جديد المحل بالصور والفيديو'],
                  ['page', 'offers', 'tag', 'العروض', 'أحدث العروض والخصومات'],
                  ['page', 'tour', 'film', 'جولة المحل', 'صور وفيديوهات من داخل المحل'],
                  ['page', 'curtain', 'curtain', 'حاسبة الستائر', 'احسب قماش ستائرك بالمقاس'],
                  ['page', 'booking', 'calendar', 'حجز زيارة', 'احجز موعد زيارتك للمحل'],
                  ['page', 'about', 'info', 'من نحن', 'تعرّف على المحل وأقسامه'],
                  ['page', 'faq', 'help', 'الأسئلة الشائعة', 'إجابات سريعة عن المحل'],
                  ['page', 'contact', 'pin', 'تواصل معنا والخريطة', 'العنوان والأرقام والاتجاهات']]
                  .map(([v, pg, ic, title, sub]) => (
                    <button key={title} className="entry" onClick={() => go(v, pg)}>
                      <span className="entry-ic"><Ic n={ic} s={23} /></span>
                      <span className="etitle">{title}<Ic n="chevL" s={16} /></span>
                      <span className="esub" style={{ display: 'block' }}>{sub}</span>
                    </button>))}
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

      <footer className="footer"><div className="footer-in">
        <div className="row">
          <img className="logo-disc" src="/logo.jpg" alt="" />
          <div><b>{s.store_name}</b><div className="fslogan">{s.slogan}</div></div>
          <div className="cbtns">
            <a className="cbtn" href={`tel:${s.phone}`} aria-label="اتصال"><Ic n="phone" s={16} /></a>
            <a className="cbtn wa" target="_blank" rel="noreferrer" aria-label="واتساب"
              href={waMessage(s, { title: 'استفسار عام' })}><Ic n="whatsapp" s={17} /></a>
            <a className="cbtn" target="_blank" rel="noreferrer" href={s.facebook} aria-label="فيسبوك"><Ic n="facebook" s={16} /></a>
          </div>
        </div>
        <div className="faddr"><Ic n="pin" s={14} /> {s.address}</div>
        <button className="hours-line" onClick={() => setHoursOpen(!hoursOpen)}>
          <Ic n="clock" s={15} style={{ color: '#D9B36A' }} />
          <span className={`dot ${status.open ? '' : 'closed'}`} />
          <span className={status.open ? 'open-now' : 'closed-now'}>
            {status.open ? `مفتوح الآن · يغلق ${status.closes - 12} مساءً` : 'مغلق الآن'}</span>
          <span>· ساعات العمل</span>
          <Ic n="chevD" s={14} style={{ transform: hoursOpen ? 'rotate(180deg)' : 'none', transition: '.2s' }} />
        </button>
        {hoursOpen && <div className="hours-full">{(s.hours || '').split('|').map((h, i) => <div key={i}>{h}</div>)}</div>}
        <div className="links">
          {[['about', 'من نحن'], ['offers', 'العروض'], ['faq', 'الأسئلة الشائعة'],
            ['contact', 'تواصل معنا والخريطة'], ['curtain', 'حاسبة الستائر'], ['booking', 'حجز زيارة']]
            .map(([pg, l]) => <a key={pg} onClick={() => go('page', pg)}>{l}</a>)}
        </div>
        <div className="copy">© {s.store_name} — صنعاء · {s.slogan}</div>
      </div></footer>

      <nav className="bottombar">
        {[['home', 'home', 'الرئيسية'], ['products', 'grid', 'المنتجات'], ['posts', 'news', 'المنشورات'],
          ['favorites', 'heart', 'المفضلة'], ['account', 'user', 'حسابي']].map(([v, ic, l]) => (
          <button key={v} className={view === v ? 'on' : ''} onClick={() => go(v)}>
            <span className="pill"><Ic n={ic} s={19} fill={v === 'favorites' && view === v ? '#e11d48' : 'none'} />
              {v === 'home' && unseenCount > 0 && <span className="cnt">{unseenCount}</span>}
              {v === 'favorites' && data.mine.favorites.length > 0 &&
                <span className="cnt">{data.mine.favorites.length}</span>}
            </span>{l}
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
        {data.categories.map((c, ci) => (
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
