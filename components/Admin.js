'use client';
import { useEffect, useState } from 'react';
import { api, fmtPrice, timeAgo, uploadFile } from './ui';
import { Ic } from './icons';

const titleOf = (data, type, id) => {
  const src = type === 'product' ? data.products : type === 'post' ? data.posts : data.offers;
  return src.find((x) => x.id === id)?.title || `#${id}`;
};

function Bars({ rows, label, value, alt }) {
  const max = Math.max(1, ...rows.map(value));
  return (
    <div className="bars">
      {rows.map((r, i) => (
        <div className="col" key={i}>
          <span className="val">{value(r) || ''}</span>
          <div className={`bar ${alt ? 'alt' : ''}`} style={{ height: `${(value(r) / max) * 72}%` }} />
          <small>{label(r)}</small>
        </div>
      ))}
    </div>
  );
}
function HBars({ rows, label, value }) {
  const max = Math.max(1, ...rows.map(value));
  const total = rows.reduce((a, r) => a + value(r), 0);
  if (!rows.length) return <div className="empty">لا بيانات بعد</div>;
  return rows.map((r, i) => (
    <div className="hbar" key={i}>
      <span className="lbl">{label(r)}</span>
      <span className="track"><span className="fill" style={{ display: 'block', width: `${(value(r) / max) * 100}%` }} /></span>
      <b>{value(r)}</b><small className="pct">{total ? Math.round((value(r) / total) * 100) : 0}%</small>
    </div>
  ));
}
const DONUT_COLORS = ['#B98A3E', '#3B2416', '#D9B36A', '#8A5A33', '#C08552', '#6B4525', '#E2CDA6'];
function Donut({ rows, label, value }) {
  const total = rows.reduce((a, r) => a + value(r), 0);
  if (!total) return <div className="empty">لا بيانات بعد</div>;
  let acc = 0;
  const segs = rows.map((r, i) => {
    const frac = value(r) / total; const start = acc; acc += frac;
    return { r, i, frac, start };
  });
  const R = 52, C = 2 * Math.PI * R;
  return (
    <div className="donut-wrap">
      <svg width="140" height="140" viewBox="0 0 140 140">
        {segs.map(({ r, i, frac, start }) => (
          <circle key={i} cx="70" cy="70" r={R} fill="none" strokeWidth="20"
            stroke={DONUT_COLORS[i % DONUT_COLORS.length]}
            strokeDasharray={`${Math.max(0, frac * C - 2)} ${C}`}
            strokeDashoffset={-start * C} transform="rotate(-90 70 70)" />
        ))}
        <text x="70" y="66" textAnchor="middle" fontSize="24" fontWeight="800" fill="#3B2416">{total}</text>
        <text x="70" y="86" textAnchor="middle" fontSize="11" fill="#8A7663">الإجمالي</text>
      </svg>
      <div className="legend">
        {segs.map(({ r, i, frac }) => (
          <div key={i}><span className="sw" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
            {label(r)} — <b>{value(r)}</b> ({Math.round(frac * 100)}%)</div>
        ))}
      </div>
    </div>
  );
}

function Dashboard({ data, setTab }) {
  const [ov, setOv] = useState(null);
  const [filter, setFilter] = useState('الكل');
  useEffect(() => { api('adminOverview').then(setOv).catch(() => {}); }, []);
  if (!ov) return <div className="empty">جارٍ تحميل الداش بورد…</div>;
  const k = ov.kpis;
  const kpis = [
    ['users', 'المستخدمون', k.users], ['heart', 'المتابعون', k.followers], ['sofa', 'المنتجات', k.products],
    ['news', 'المنشورات', k.posts], ['order', 'الطلبات', k.orders], ['bell', 'طلبات جديدة', k.new_orders],
    ['comment', 'التعليقات', k.comments], ['heart', 'الإعجابات', k.reactions], ['bookmark', 'المفضلة', k.favorites],
    ['star', 'متوسط التقييم', k.avg_rating || '—'],
  ];
  const filters = ['الكل', 'إعجاب', 'تعليق', 'تقييم', 'مفضلة', 'تواصل واتساب', 'طلب/استفسار'];
  const feed = ov.feed.filter((f) => filter === 'الكل' || f.action.startsWith(filter));
  const peak = ov.peakHours.reduce((a, b) => (b.c > (a?.c || 0) ? b : a), null);
  const hours = Array.from({ length: 24 }, (_, h) => ({ h, c: ov.peakHours.find((x) => x.h === h)?.c || 0 }));
  return (
    <div>
      <div className="kpis">{kpis.map(([ic, l, v]) => <div className="kpi" key={l}><span className="kpi-ic"><Ic n={ic} s={19} /></span><b>{v}</b><span>{l}</span></div>)}</div>

      {ov.attention && (
        <div className="panel attention"><h3><Ic n="alert" s={17} /> يحتاج انتباهك</h3>
          <div className="att-grid">
            <button onClick={() => setTab('الطلبات')}><b>{ov.attention.new_orders}</b><span>طلبات جديدة</span></button>
            <button onClick={() => setTab('التعليقات')}><b>{ov.attention.unanswered_comments}</b><span>تعليقات بلا رد</span></button>
            <button onClick={() => setTab('المنتجات')}><b>{ov.attention.products_no_image}</b><span>منتجات بلا صورة</span></button>
            <button onClick={() => setTab('الأقسام')}><b>{ov.attention.categories_no_image}</b><span>أقسام بلا صورة</span></button>
          </div>
          <div className="quick">
            <button className="btn sm" onClick={() => setTab('المنشورات')}><Ic n="plus" s={14} /> منشور جديد</button>
            <button className="btn sm" onClick={() => setTab('المنتجات')}><Ic n="plus" s={14} /> منتج جديد</button>
            <button className="btn sm" onClick={() => setTab('العروض')}><Ic n="tag" s={14} /> عرض جديد</button>
            <button className="btn sm ghost" onClick={() => setTab('الطلبات')}><Ic n="order" s={14} /> مراجعة الطلبات</button>
          </div>
        </div>
      )}
      <div className="panel"><h3><Ic n="bulb" s={17} /> اقتراحات ذكية</h3>
        <div className="sub">من بيانات محلك الحقيقية</div>
        <ul className="suggest">
          {ov.attention?.new_orders > 0 && <li>عندك {ov.attention.new_orders} طلبات جديدة — تواصل مع أصحابها واتساب بسرعة.</li>}
          {ov.attention?.products_no_image > 0 && <li>{ov.attention.products_no_image} منتجات بلا صورة — الصور ترفع التفاعل، ارفع صورها من «المنتجات».</li>}
          {ov.attention?.categories_no_image > 0 && <li>{ov.attention.categories_no_image} أقسام بلا صورة — أضف صورة لكل قسم لتظهر الأقواس جميلة.</li>}
          {peak && peak.c > 0 && <li>ذروة تفاعل زبائنك الساعة {peak.h}:00 بتوقيت صنعاء — انشر جديدك قبلها بقليل.</li>}
          {ov.topContent[0] && <li>أكثر محتوى تفاعلًا: «{titleOf(data, ov.topContent[0].target_type, ov.topContent[0].target_id)}» — انشر مثله.</li>}
          {ov.regions[0] && ov.regions[0].region !== 'غير محددة' && <li>أكثر زبائنك من {ov.regions[0].region} ({ov.regions[0].c}) — راعِ ذلك في عروضك.</li>}
          {k.avg_rating > 0 && k.avg_rating < 4 && <li>متوسط التقييم {k.avg_rating} — راجع التعليقات لمعرفة ملاحظات الزبائن.</li>}
          {!ov.attention?.new_orders && !ov.attention?.products_no_image && <li>كل شيء مرتب — انشر منشورًا جديدًا ليبقى «الجديد وصل» حيًا.</li>}
        </ul>
      </div>

      <div className="panel"><h3>نمو آخر 14 يومًا</h3><div className="sub">مستخدمون جدد (ذهبي) وطلبات (بني) كل يوم</div>
        <Bars rows={ov.growth} label={(r) => r.lbl.slice(8)} value={(r) => r.users + r.orders} /></div>

      <div className="grid2">
        <div className="panel"><h3>المنتجات حسب القسم</h3><div className="sub">عدد المنتجات في كل قسم</div>
          <HBars rows={ov.byCategory} label={(r) => r.name} value={(r) => r.c} /></div>
        <div className="panel"><h3>المستخدمون حسب المنطقة</h3><div className="sub">من حقل المدينة/المنطقة عند التسجيل</div>
          <HBars rows={ov.regions} label={(r) => r.region} value={(r) => r.c} /></div>
        <div className="panel"><h3>الأكثر تفاعلًا من المستخدمين</h3><div className="sub">إعجاب + تعليق + تقييم + مفضلة + نشاط</div>
          <HBars rows={ov.topUsers} label={(r) => r.name} value={(r) => r.c} /></div>
        <div className="panel"><h3>المحتوى الأكثر تفاعلًا</h3><div className="sub">أعلى المنشورات والمنتجات تفاعلًا</div>
          <HBars rows={ov.topContent} label={(r) => titleOf(data, r.target_type, r.target_id)} value={(r) => r.c} /></div>
        <div className="panel"><h3>التقييمات بالنجوم</h3><div className="sub">توزيع التقييمات من 1 إلى 5</div>
          <Bars rows={[1, 2, 3, 4, 5].map((s) => ({ s, c: ov.ratingsByStars.find((x) => x.stars === s)?.c || 0 }))}
            label={(r) => `${r.s}★`} value={(r) => r.c} /></div>
        <div className="panel"><h3>الطلبات حسب النوع</h3><div className="sub">طلبات واستفسارات وحجوزات وحاسبة ستائر</div>
          <HBars rows={ov.ordersByKind} label={(r) => r.kind} value={(r) => r.c} /></div>
        <div className="panel"><h3>توزيع محتوى المحل</h3><div className="sub">منتجات ومنشورات وعروض بالنسب</div>
          <Donut rows={ov.byType || []} label={(r) => r.lbl} value={(r) => r.c} /></div>
        <div className="panel"><h3>أنواع التفاعل</h3><div className="sub">كيف يتفاعل الزبائن مع المحل</div>
          <Donut rows={ov.interactionsByKind || []} label={(r) => r.lbl} value={(r) => r.c} /></div>
        <div className="panel"><h3>المنتجات حسب القسم — دائري</h3><div className="sub">حصة كل قسم من المنتجات</div>
          <Donut rows={ov.byCategory} label={(r) => r.name} value={(r) => r.c} /></div>
        <div className="panel"><h3>المتابعون حسب المنطقة — دائري</h3><div className="sub">توزيع الزبائن على المناطق</div>
          <Donut rows={ov.regions} label={(r) => r.region} value={(r) => r.c} /></div>
      </div>

      <div className="panel"><h3>أوقات الذروة</h3>
        <div className="sub">التفاعل حسب الساعة (بتوقيت صنعاء){peak && peak.c > 0 ? ` — الذروة الساعة ${peak.h}:00` : ''}</div>
        <Bars rows={hours} label={(r) => (r.h % 3 === 0 ? r.h : '')} value={(r) => r.c} alt /></div>

      <div className="panel"><h3>التحليلات المترابطة — سجل التفاعلات</h3>
        <div className="sub">كل تفاعل: من قام به، ومتى، وعلى ماذا، ومن أي منطقة</div>
        <div className="chips">{filters.map((f) => (
          <button key={f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>{f}</button>))}
        </div>
        {feed.length === 0 && <div className="empty">لا تفاعلات بعد</div>}
        {feed.map((f, i) => (
          <div className="feed-item" key={i}>
            <b>{f.name || 'زائر'}</b>
            <span className="tag">{f.action}</span>
            {f.target_type && <span>على «{titleOf(data, f.target_type, f.target_id)}»</span>}
            {f.region && <span style={{ color: 'var(--muted)' }}><Ic n="pin" s={12} /> {f.region}</span>}
            <span className="when">{timeAgo(f.created_at)}</span>
          </div>
        ))}
      </div>

      <div className="panel"><h3>التعليقات المرتبطة</h3><div className="sub">كل تعليق بصاحبه ومنطقته وعلى ماذا</div>
        {(ov.commentsLinked || []).length === 0 && <div className="empty">لا تعليقات بعد</div>}
        {(ov.commentsLinked || []).map((c) => (
          <div className="feed-item" key={c.id}>
            <b>{c.name}</b><span>على «{titleOf(data, c.target_type, c.target_id)}»:</span>
            <span>{c.body}</span>{c.hidden && <span className="tag">مخفي</span>}
            {c.region && <span style={{ color: 'var(--muted)' }}><Ic n="pin" s={12} /> {c.region}</span>}
            <span className="when">{timeAgo(c.created_at)}</span>
          </div>
        ))}
      </div>

      <div className="panel"><h3>الإعجابات بالتفصيل</h3><div className="sub">من أعجب بماذا ومتى</div>
        {ov.likesDetail.length === 0 && <div className="empty">لا إعجابات بعد</div>}
        {ov.likesDetail.map((l, i) => (
          <div className="feed-item" key={i}><b>{l.name}</b><span><Ic n="heart" s={13} fill="var(--red)" /> «{titleOf(data, l.target_type, l.target_id)}»</span>
            {l.region && <span style={{ color: 'var(--muted)' }}><Ic n="pin" s={12} /> {l.region}</span>}
            <span className="when">{timeAgo(l.created_at)}</span></div>
        ))}
      </div>
    </div>
  );
}

function ImageField({ label, value, onChange, video }) {
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    setBusy(true);
    try { onChange(await uploadFile(f), f.type.startsWith('video') ? 'video' : 'image'); }
    catch (err) { alert(err.message); }
    setBusy(false);
  };
  return (
    <div>
      <label>{label}</label>
      {value && (video && /\.(mp4|webm)/.test(value)
        ? <video src={value} style={{ width: 140, borderRadius: 12 }} controls />
        : <img src={value} alt="" style={{ width: 120, height: 90, objectFit: 'cover', borderRadius: 12 }} />)}
      <input type="file" accept={video ? 'image/*,video/*' : 'image/*'} onChange={pick} disabled={busy} />
      {busy && <span style={{ fontSize: 13 }}>جارٍ الرفع…</span>}
      {value && <span className="link" onClick={() => onChange('', 'image')}>إزالة</span>}
    </div>
  );
}

function MultiImageField({ value, onChange }) {
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const files = [...e.target.files]; if (!files.length) return;
    setBusy(true);
    try {
      const urls = [];
      for (const f of files) urls.push(await uploadFile(f));
      onChange([...(value || []), ...urls]);
    } catch (err) { alert(err.message); }
    setBusy(false);
  };
  return (
    <div>
      <label>صور المنتج (يمكن اختيار عدة صور)</label>
      <div className="thumbs">
        {(value || []).map((u, i) => (
          <span key={i} className="thumb-item">
            <img src={u} alt="" />
            <button type="button" aria-label="حذف الصورة"
              onClick={() => onChange(value.filter((_, j) => j !== i))}><Ic n="close" s={12} /></button>
          </span>
        ))}
      </div>
      <input type="file" accept="image/*" multiple onChange={pick} disabled={busy} />
      {busy && <span style={{ fontSize: 13 }}>جارٍ الرفع…</span>}
    </div>
  );
}

export default function Admin({ ctx }) {
  const { data, refresh, toast, go } = ctx;
  const [tab, setTab] = useState('داش بورد');
  const [all, setAll] = useState(null);
  const [users, setUsers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [form, setForm] = useState(null); // {kind, ...fields}
  const [settings, setSettings] = useState(data.settings);
  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', role: 'user' });
  const [modComments, setModComments] = useState([]);
  const [galleryForm, setGalleryForm] = useState({ imageUrl: '', caption: '' });
  useEffect(() => { if (tab === 'التعليقات') api('adminComments').then((r) => setModComments(r.comments)).catch(() => {}); }, [tab]);

  const load = () => {
    api('adminAll').then(setAll).catch(() => {});
    api('adminUsers').then((r) => setUsers(r.users)).catch(() => {});
    api('adminOrders').then((r) => setOrders(r.orders)).catch(() => {});
  };
  useEffect(load, []);
  const done = (msg) => { toast(msg); setForm(null); load(); refresh(); };
  const act = async (action, payload, msg) => {
    try { await api(action, payload); done(msg); } catch (e) { toast(e.message); }
  };

  const tabs = ['داش بورد', 'المنتجات', 'المنشورات', 'الأقسام', 'العروض', 'إعلانات فيديو', 'صور المحل', 'التعليقات', 'المستخدمون', 'الطلبات', 'بيانات المحل'];
  const catOptions = data.categories;

  const saveForm = async () => {
    const f = form;
    if (f.kind === 'product') await act('adminSaveProduct', f, 'تم حفظ المنتج ✓');
    if (f.kind === 'post') await act('adminSavePost', f, 'تم حفظ المنشور ✓');
    if (f.kind === 'offer') await act('adminSaveOffer', f, 'تم حفظ العرض ✓');
    if (f.kind === 'category') await act('adminSaveCategory', f, 'تم حفظ القسم ✓');
    if (f.kind === 'videoAd') await act('adminSaveVideoAd', f, 'تم حفظ الإعلان ✓');
  };

  return (
    <div className="wrap page">
      <h1><Ic n="shield" s={23} /> الإدارة</h1>
      <div className="admin-tabs">
        {tabs.map((t) => <button key={t} className={`chip ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>{t}</button>)}
      </div>

      {tab === 'داش بورد' && <Dashboard data={data} setTab={setTab} />}

      {tab === 'المنتجات' && (
        <div>
          <button className="btn" onClick={() => setForm({ kind: 'product', title: '', description: '', price: '', showPrice: false, imageUrl: '', categoryId: catOptions[0]?.id })}><Ic n="plus" s={16} /> منتج جديد</button>
          {(all?.products || []).map((p) => (
            <div className="feed-item" key={p.id}>
              {p.image_url && <img src={p.image_url} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 10 }} />}
              <span><b>{p.title}</b> {p.hidden && <span className="tag">مخفي</span>} {p.featured && <span className="tag">مميز</span>}
                <br /><small style={{ color: 'var(--muted)' }}>{p.show_price && p.price ? fmtPrice(p.price) : 'السعر عند التواصل'}</small></span>
              <span className="when rowbtns">
                <button className="btn sm ghost" onClick={() => setForm({ kind: 'product', id: p.id, title: p.title, description: p.description, price: p.price || '', showPrice: p.show_price, imageUrl: p.image_url, images: p.images || [], categoryId: p.category_id, featured: p.featured, hidden: p.hidden })}>تعديل</button>
                <button className="btn sm danger" onClick={() => confirm('حذف المنتج؟') && act('adminDeleteProduct', { id: p.id }, 'تم الحذف')}>حذف</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'المنشورات' && (
        <div>
          <button className="btn" onClick={() => setForm({ kind: 'post', title: '', body: '', mediaUrl: '', mediaType: 'image', price: '', showPrice: false, categoryId: '' })}><Ic n="plus" s={16} /> منشور جديد</button>
          {(all?.posts || []).map((p) => (
            <div className="feed-item" key={p.id}>
              <span><Ic n={p.media_type === 'video' ? 'film' : 'image'} s={16} />  <b>{p.title || 'منشور'}</b> {p.pinned && <span className="tag">مثبت</span>} {p.hidden && <span className="tag">مخفي</span>}
                <br /><small style={{ color: 'var(--muted)' }}>{timeAgo(p.created_at)}</small></span>
              <span className="when rowbtns">
                <button className="btn sm ghost" onClick={() => setForm({ kind: 'post', id: p.id, title: p.title, body: p.body, mediaUrl: p.media_url, mediaType: p.media_type, price: p.price || '', showPrice: p.show_price, categoryId: p.category_id || '', pinned: p.pinned, hidden: p.hidden })}>تعديل</button>
                <button className="btn sm danger" onClick={() => confirm('حذف المنشور؟') && act('adminDeletePost', { id: p.id }, 'تم الحذف')}>حذف</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'الأقسام' && (
        <div>
          <button className="btn" onClick={() => setForm({ kind: 'category', name: '', imageUrl: '' })}><Ic n="plus" s={16} /> قسم جديد</button>
          {data.categories.map((c) => (
            <div className="feed-item" key={c.id}>
              {c.image_url && <img src={c.image_url} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 10 }} />}
              <b>{c.name}</b>
              <span className="when rowbtns">
                <button className="btn sm ghost" onClick={() => setForm({ kind: 'category', id: c.id, name: c.name, imageUrl: c.image_url })}>تعديل</button>
                <button className="btn sm danger" onClick={() => confirm('حذف القسم؟') && act('adminDeleteCategory', { id: c.id }, 'تم الحذف')}>حذف</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'العروض' && (
        <div>
          <button className="btn" onClick={() => setForm({ kind: 'offer', title: '', body: '', imageUrl: '', mediaType: 'image', endsAt: '' })}><Ic n="plus" s={16} /> عرض جديد</button>
          {(all?.offers || []).map((o) => (
            <div className="feed-item" key={o.id}><span><Ic n="tag" s={15} /> <b>{o.title}</b> {o.hidden && <span className="tag">مخفي</span>}</span>
              <span className="when rowbtns">
                <button className="btn sm ghost" onClick={() => setForm({ kind: 'offer', id: o.id, title: o.title, body: o.body, imageUrl: o.image_url, mediaType: o.media_type, endsAt: o.ends_at ? o.ends_at.slice(0, 16) : '', hidden: o.hidden })}>تعديل</button>
                <button className="btn sm danger" onClick={() => confirm('حذف العرض؟') && act('adminDeleteOffer', { id: o.id }, 'تم الحذف')}>حذف</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'إعلانات فيديو' && (
        <div>
          <button className="btn" onClick={() => setForm({ kind: 'videoAd', title: '', mediaUrl: '', active: true })}>
            <Ic n="plus" s={16} /> إعلان فيديو جديد</button>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>يظهر للزبائن عند فتح الموقع بصوت مكتوم، ويمكنهم إغلاقه أو اختيار «لا تُظهر اليوم».</p>
          {(all?.videoAds || []).map((a) => (
            <div className="feed-item" key={a.id}>
              <span><Ic n="film" s={16} /> <b>{a.title || 'إعلان'}</b> {a.active ? <span className="tag">مفعّل</span> : <span className="tag">موقوف</span>}</span>
              <span className="when rowbtns">
                <button className="btn sm ghost" onClick={() => setForm({ kind: 'videoAd', id: a.id, title: a.title, mediaUrl: a.media_url, active: a.active })}>تعديل</button>
                <button className="btn sm danger" onClick={() => confirm('حذف الإعلان؟') && act('adminDeleteVideoAd', { id: a.id }, 'تم الحذف')}>حذف</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'صور المحل' && (
        <div className="panel"><h3>صور جولة المحل</h3>
          <div className="sub">تظهر في صفحة «جولة المحل»</div>
          <ImageField label="صورة جديدة" value={galleryForm.imageUrl}
            onChange={(url) => setGalleryForm({ ...galleryForm, imageUrl: url })} />
          <label>وصف الصورة (اختياري)</label>
          <input value={galleryForm.caption} onChange={(e) => setGalleryForm({ ...galleryForm, caption: e.target.value })} />
          <button className="btn sm" style={{ marginTop: 10 }} onClick={async () => {
            await act('adminSaveGallery', galleryForm, 'تمت إضافة الصورة');
            setGalleryForm({ imageUrl: '', caption: '' });
          }}>إضافة للصور</button>
          <div className="thumbs" style={{ marginTop: 14 }}>
            {(all?.gallery || []).map((g) => (
              <span key={g.id} className="thumb-item"><img src={g.image_url} alt={g.caption || ''} />
                <button type="button" aria-label="حذف" onClick={() => confirm('حذف الصورة؟') && act('adminDeleteGallery', { id: g.id }, 'تم الحذف')}>
                  <Ic n="close" s={12} /></button></span>
            ))}
          </div>
        </div>
      )}

      {tab === 'التعليقات' && (
        <div>
          {modComments.length === 0 && <div className="empty">لا تعليقات بعد</div>}
          {modComments.map((c) => (
            <div className="feed-item" key={c.id}>
              <span><b>{c.user_name}</b> على «{titleOf(data, c.target_type, c.target_id)}»: {c.body}
                {c.hidden && <span className="tag">مخفي</span>}
                <br /><small style={{ color: 'var(--muted)' }}>{timeAgo(c.created_at)}</small></span>
              <span className="when rowbtns">
                <button className="btn sm ghost" onClick={async () => {
                  await act('adminHideComment', { id: c.id }, c.hidden ? 'تم الإظهار' : 'تم الإخفاء');
                  api('adminComments').then((r) => setModComments(r.comments)).catch(() => {});
                }}>{c.hidden ? 'إظهار' : 'إخفاء'}</button>
                <button className="btn sm danger" onClick={async () => {
                  if (!confirm('حذف التعليق نهائيًا؟')) return;
                  await api('deleteComment', { id: c.id }).catch(() => {});
                  toast('تم حذف التعليق'); load(); refresh();
                  api('adminComments').then((r) => setModComments(r.comments)).catch(() => {});
                }}>حذف</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'المستخدمون' && (
        <div>
          <div className="panel"><h3>إنشاء حساب جديد</h3>
            <div className="grid2">
              <div><label>الاسم</label><input value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} /></div>
              <div><label>البريد</label><input dir="ltr" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} /></div>
              <div><label>كلمة المرور</label><input value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} /></div>
              <div><label>الدور</label><select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}>
                <option value="user">مستخدم</option><option value="admin">مدير</option></select></div>
            </div>
            <button className="btn sm" style={{ marginTop: 10 }} onClick={() => act('adminCreateUser', newUser, 'تم إنشاء الحساب ✓')}>إنشاء</button>
          </div>
          <div style={{ overflowX: 'auto' }}><table>
            <thead><tr><th>المستخدم</th><th>المنطقة</th><th>الدور</th><th>تفاعلات</th><th>إجراءات</th></tr></thead>
            <tbody>{users.map((u) => (
              <tr key={u.id}>
                <td><b>{u.name}</b><br /><small dir="ltr">{u.email}</small>{u.banned && <> <span className="tag">محظور</span></>}</td>
                <td>{u.region || '—'}</td><td>{u.role === 'admin' ? 'مدير' : 'مستخدم'}</td><td>{u.interactions}</td>
                <td><div className="rowbtns">
                  {u.role !== 'admin'
                    ? <button className="btn sm ghost" onClick={() => act('adminUserAction', { id: u.id, op: 'promote' }, 'صار مديرًا')}>ترقية لمدير</button>
                    : <button className="btn sm ghost" onClick={() => act('adminUserAction', { id: u.id, op: 'demote' }, 'تم التنزيل')}>تنزيل</button>}
                  <button className="btn sm ghost" onClick={() => act('adminUserAction', { id: u.id, op: 'ban' }, u.banned ? 'تم فك الحظر' : 'تم الحظر')}>{u.banned ? 'فك الحظر' : 'حظر'}</button>
                  <button className="btn sm danger" onClick={() => confirm('حذف المستخدم نهائيًا؟') && act('adminUserAction', { id: u.id, op: 'delete' }, 'تم الحذف')}>حذف</button>
                </div></td>
              </tr>))}
            </tbody></table></div>
        </div>
      )}

      {tab === 'الطلبات' && (
        <div>
          {orders.length === 0 && <div className="empty">لا طلبات بعد</div>}
          {orders.map((o) => (
            <div className="panel" key={o.id}>
              <b>#{o.id} — {o.kind}</b> <span className="tag">{o.status}</span>
              <div style={{ fontSize: 13.5, marginTop: 4 }}>
                {o.name} {o.phone && <>· <span dir="ltr">{o.phone}</span></>} {o.region && <>· {o.region}</>}
                <br />{o.details}
                <br /><small style={{ color: 'var(--muted)' }}>{timeAgo(o.created_at)}</small>
              </div>
              <div className="rowbtns" style={{ marginTop: 8 }}>
                {['جديد', 'قيد المعالجة', 'تم التواصل', 'مكتمل', 'ملغي'].map((s) => (
                  <button key={s} className={`chip ${o.status === s ? 'on' : ''}`}
                    onClick={() => act('adminOrderStatus', { id: o.id, status: s }, 'تم تحديث الحالة')}>{s}</button>
                ))}
                {o.phone && <a className="btn sm wa" target="_blank" rel="noreferrer"
                  href={`https://wa.me/${o.phone.replace(/\D/g, '').replace(/^0/, '967')}`}>واتساب العميل</a>}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'بيانات المحل' && (
        <div className="panel"><h3>بيانات المحل</h3>
          {[['store_name', 'اسم المحل'], ['slogan', 'الشعار'], ['address', 'العنوان'], ['phone', 'رقم الاتصال'],
            ['whatsapp', 'واتساب (بصيغة دولية بدون +)'], ['facebook', 'رابط فيسبوك'], ['lat', 'خط العرض'], ['lng', 'خط الطول'],
            ['hours', 'ساعات العمل (افصل الأسطر بـ |)']].map(([k, l]) => (
            <div key={k}><label>{l}</label>
              <input value={settings[k] || ''} onChange={(e) => setSettings({ ...settings, [k]: e.target.value })} /></div>
          ))}
          <label>موقع المحل على الخريطة (اضغط على الخريطة لتحريك الدبوس)</label>
          <div className="map-pick" onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const lat0 = Number(settings.lat || 15.347926), lng0 = Number(settings.lng || 44.181286);
            const dx = (e.clientX - r.left) / r.width - 0.5;
            const dy = (e.clientY - r.top) / r.height - 0.5;
            setSettings({ ...settings,
              lat: (lat0 - dy * 0.012).toFixed(6), lng: (lng0 + dx * 0.02).toFixed(6) });
          }}>
            <iframe title="اختيار موقع المحل" loading="lazy" style={{ pointerEvents: 'none' }}
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(settings.lng || 44.181286) - 0.01}%2C${Number(settings.lat || 15.347926) - 0.006}%2C${Number(settings.lng || 44.181286) + 0.01}%2C${Number(settings.lat || 15.347926) + 0.006}&layer=mapnik&marker=${settings.lat || 15.347926}%2C${settings.lng || 44.181286}`} />
          </div>
          <div className="ok">رابط الموقع لتسجيل جوجل (Authorized JavaScript origin):
            <b dir="ltr"> {typeof window !== 'undefined' ? window.location.origin : ''}</b></div>
          <button className="btn" style={{ marginTop: 14 }}
            onClick={() => act('adminSettings', { settings }, 'تم حفظ بيانات المحل ✓')}>حفظ</button>
        </div>
      )}

      {form && (
        <div className="overlay" onClick={() => setForm(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <button className="x" onClick={() => setForm(null)} aria-label="إغلاق"><Ic n="close" s={15} /></button>
            <h3>{form.id ? 'تعديل' : 'جديد'} — {{ product: 'منتج', post: 'منشور', offer: 'عرض', category: 'قسم', videoAd: 'إعلان فيديو' }[form.kind]}</h3>
            {form.kind === 'category' && (<>
              <label>اسم القسم</label>
              <input list="cat-names" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: مجالس عربية" />
              <datalist id="cat-names">{data.categories.map((c) => <option key={c.id} value={c.name} />)}</datalist>
              <ImageField label="صورة القسم" value={form.imageUrl} onChange={(url) => setForm({ ...form, imageUrl: url })} />
            </>)}
            {form.kind === 'videoAd' && (<>
              <label>عنوان الإعلان</label>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <ImageField label="فيديو الإعلان" video value={form.mediaUrl}
                onChange={(url) => setForm({ ...form, mediaUrl: url })} />
              <div className="rowbtns" style={{ marginTop: 10 }}>
                <button className={`chip ${form.active ? 'on' : ''}`}
                  onClick={() => setForm({ ...form, active: !form.active })}>مفعّل</button>
              </div>
            </>)}
            {form.kind !== 'category' && form.kind !== 'videoAd' && (<>
              <label>العنوان</label>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <label>{form.kind === 'product' ? 'الوصف' : 'النص'}</label>
              <textarea rows={3} value={form.kind === 'product' ? form.description : form.body}
                onChange={(e) => setForm({ ...form, [form.kind === 'product' ? 'description' : 'body']: e.target.value })} />
            </>)}
            {(form.kind === 'product' || form.kind === 'post') && (<>
              <label>القسم</label>
              <select value={form.categoryId || ''} onChange={(e) => setForm({ ...form, categoryId: e.target.value ? Number(e.target.value) : '' })}>
                <option value="">بدون قسم</option>
                {catOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <div className="grid2">
                <div><label>السعر (اختياري)</label>
                  <input type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="اتركه فارغًا: السعر عند التواصل" /></div>
                <div><label>إظهار السعر للزوار</label>
                  <select value={form.showPrice ? '1' : '0'} onChange={(e) => setForm({ ...form, showPrice: e.target.value === '1' })}>
                    <option value="0">لا — السعر عند التواصل</option><option value="1">نعم — إظهار السعر</option>
                  </select></div>
              </div>
            </>)}
            {form.kind === 'product' && (
              <MultiImageField value={form.images?.length ? form.images : (form.imageUrl ? [form.imageUrl] : [])}
                onChange={(imgs) => setForm({ ...form, images: imgs, imageUrl: imgs[0] || '' })} />)}
            {form.kind === 'post' && (
              <ImageField label="صورة أو فيديو المنشور" video value={form.mediaUrl}
                onChange={(url, type) => setForm({ ...form, mediaUrl: url, mediaType: type })} />)}
            {form.kind === 'offer' && (<>
              <ImageField label="صورة أو فيديو العرض" video value={form.imageUrl}
                onChange={(url, type) => setForm({ ...form, imageUrl: url, mediaType: type })} />
              <label>ينتهي في (اختياري)</label>
              <input type="datetime-local" value={form.endsAt || ''} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
            </>)}
            <div className="rowbtns" style={{ marginTop: 12 }}>
              {form.kind === 'product' && <button className={`chip ${form.featured ? 'on' : ''}`} onClick={() => setForm({ ...form, featured: !form.featured })}><Ic n="star" s={13} /> مميز</button>}
              {form.kind === 'post' && <button className={`chip ${form.pinned ? 'on' : ''}`} onClick={() => setForm({ ...form, pinned: !form.pinned })}><Ic n="pin2" s={13} /> تثبيت</button>}
              <button className={`chip ${form.hidden ? 'on' : ''}`} onClick={() => setForm({ ...form, hidden: !form.hidden })}><Ic n="eyeOff" s={13} /> إخفاء</button>
            </div>
            <button className="btn" style={{ width: '100%', marginTop: 16 }} onClick={saveForm}>حفظ ونشر</button>
          </div>
        </div>
      )}
      <button className="btn ghost" style={{ marginTop: 18 }} onClick={() => go('home')}>← العودة للموقع</button>
    </div>
  );
}
