'use client';
import { useEffect, useRef, useState } from 'react';
import { Ic } from './icons';

export async function api(action, payload = {}) {
  const r = await fetch('/api', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'حدث خطأ، حاول مرة أخرى');
  return data;
}

export const fmtPrice = (p) => Number(p).toLocaleString('ar-YE') + ' ريال';
export function timeAgo(d) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 3600) return 'قبل ' + Math.max(1, Math.floor(s / 60)) + ' دقيقة';
  if (s < 86400) return 'قبل ' + Math.floor(s / 3600) + ' ساعة';
  if (s < 86400 * 30) return 'قبل ' + Math.floor(s / 86400) + ' يوم';
  return new Date(d).toLocaleDateString('ar-YE');
}
export const itemLink = (type, id) =>
  (typeof window !== 'undefined' ? window.location.origin : '') + `/?${type}=${id}`;

export function waMessage(settings, { title, type, id, price, showPrice, extra }) {
  const lines = [
    `*${settings.store_name || 'العربي للمفروشات'}*`,
    'السلام عليكم، أستفسر عن:',
    `📌 *${title}*`,
  ];
  if (showPrice && price) lines.push(`💰 السعر: ${fmtPrice(price)}`);
  if (extra) lines.push(extra);
  if (type && id) lines.push(`🔗 رابط ${type === 'product' ? 'المنتج' : type === 'post' ? 'المنشور' : 'العرض'}: ${itemLink(type, id)}`);
  lines.push('———————————');
  lines.push(`📍 ${settings.address || ''}`);
  lines.push(`واتساب: +${settings.whatsapp || '967778090949'} ✦ اتصال: ${settings.phone || '773656408'}`);
  return `https://wa.me/${settings.whatsapp || '967778090949'}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export async function uploadFile(file) {
  let blob = file, mime = file.type;
  if (mime.startsWith('image/') && mime !== 'image/gif') {
    blob = await compressImage(file).catch(() => file);
    mime = 'image/jpeg';
  }
  const data = await new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1]);
    fr.onerror = rej;
    fr.readAsDataURL(blob);
  });
  const r = await api('upload', { mime, data });
  return r.url;
}
function compressImage(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => (b ? res(b) : rej(new Error('compress'))), 'image/jpeg', 0.82);
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

export function useToast() {
  const [msg, setMsg] = useState('');
  const t = useRef();
  const show = (m) => { setMsg(m); clearTimeout(t.current); t.current = setTimeout(() => setMsg(''), 2600); };
  return [msg, show];
}

export function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <button className="x" onClick={onClose} aria-label="إغلاق"><Ic n="close" s={15} /></button>
        {title && <h3>{title}</h3>}
        {children}
      </div>
    </div>
  );
}

export function Comments({ ctx, type, id }) {
  const { data, refresh, toast } = ctx;
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const myRating = data.mine.ratings[`${type}:${id}`];
  const list = data.comments.filter((c) => c.target_type === type && c.target_id === id);
  const roots = list.filter((c) => !c.parent_id);
  const replies = (pid) => list.filter((c) => c.parent_id === pid);

  const rate = async (stars) => {
    try { await api('rate', { targetType: type, targetId: id, stars }); toast('تم حفظ تقييمك'); refresh(); }
    catch (e) { toast(e.message); }
  };
  const send = async () => {
    if (!text.trim()) return;
    try {
      await api('comment', { targetType: type, targetId: id, body: text, parentId: replyTo });
      setText(''); setReplyTo(null); refresh();
    } catch (e) { toast(e.message); }
  };
  const del = async (cid) => { await api('deleteComment', { id: cid }).catch(() => {}); refresh(); };
  const Row = ({ c, reply }) => (
    <div className={`comment ${reply ? 'reply' : ''}`}>
      <div className="ava">{(c.user_name || '؟')[0]}</div>
      <div style={{ flex: 1 }}>
        <b>{c.user_name}</b> <span className="when">{timeAgo(c.created_at)}</span>
        <p>{c.body}</p>
        <span className="link" onClick={() => setReplyTo(c.id)}>رد</span>
        {(data.user?.role === 'admin' || data.user?.id === c.user_id) &&
          <> · <span className="link" style={{ color: '#B3122B' }} onClick={() => del(c.id)}>حذف</span></>}
      </div>
    </div>
  );
  return (
    <div>
      {myRating
        ? <div style={{ textAlign: 'center', padding: '4px 0' }}><span className="rate-chip">تقييمك: {'★'.repeat(myRating)}</span></div>
        : (
          <div>
            <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>قيّم بالنجوم</div>
            <div className="stars">
              {[1, 2, 3, 4, 5].map((s) => (
                <button key={s} onClick={() => rate(s)} aria-label={`${s} نجوم`}>★</button>
              ))}
            </div>
          </div>
        )}
      {roots.length === 0 && <div className="empty"><span className="big"><Ic n="comment" s={38} /></span>لا تعليقات بعد — كن أول من يعلّق</div>}
      {roots.map((c) => (
        <div key={c.id}><Row c={c} />{replies(c.id).map((r) => <Row key={r.id} c={r} reply />)}</div>
      ))}
      {replyTo && <div style={{ fontSize: 13, marginTop: 8 }}>ترد على تعليق… <span className="link" onClick={() => setReplyTo(null)}>إلغاء</span></div>}
      <div className="cinput">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب تعليقك…"
          onKeyDown={(e) => e.key === 'Enter' && send()} />
        <button className="btn sm" onClick={send}>نشر</button>
      </div>
    </div>
  );
}

// Luxury order-card PNG (canvas) + share sheet
export async function shareOrderCard(settings, { id, kindLabel, name, phone, details, link }) {
  const W = 900, H = 1150;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const grad = x.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#3B2416'); grad.addColorStop(1, '#2A190E');
  x.fillStyle = grad; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#D9B36A'; x.lineWidth = 4; x.strokeRect(28, 28, W - 56, H - 56);
  x.strokeStyle = 'rgba(217,179,106,.45)'; x.lineWidth = 1.5; x.strokeRect(42, 42, W - 84, H - 84);
  x.textAlign = 'center'; x.direction = 'rtl';
  try {
    const img = new Image(); img.src = '/logo.jpg';
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
    x.save(); x.beginPath(); x.arc(W / 2, 190, 92, 0, Math.PI * 2); x.clip();
    x.drawImage(img, W / 2 - 92, 98, 184, 184); x.restore();
    x.strokeStyle = '#D9B36A'; x.lineWidth = 5;
    x.beginPath(); x.arc(W / 2, 190, 92, 0, Math.PI * 2); x.stroke();
  } catch {}
  x.fillStyle = '#D9B36A'; x.font = 'bold 54px Tahoma, Arial';
  x.fillText(settings.store_name || 'العربي للمفروشات', W / 2, 360);
  x.fillStyle = '#F7EBD7'; x.font = '30px Tahoma, Arial';
  x.fillText(settings.slogan || 'فخامة وجودة بأسعار جملة الجملة', W / 2, 408);
  x.strokeStyle = '#B98A3E'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(180, 445); x.lineTo(W - 180, 445); x.stroke();
  x.fillStyle = '#FFFDF8'; x.font = 'bold 42px Tahoma, Arial';
  x.fillText(`${kindLabel || 'طلب'} رقم #${id}`, W / 2, 520);
  x.font = '32px Tahoma, Arial'; x.fillStyle = '#F1E6D2';
  let y = 590;
  const wrap = (text, max = 34) => {
    const words = String(text || '').split(/\s+/); const lines = []; let cur = '';
    for (const w of words) { if ((cur + ' ' + w).trim().length > max) { lines.push(cur.trim()); cur = w; } else cur += ' ' + w; }
    if (cur.trim()) lines.push(cur.trim()); return lines;
  };
  for (const line of [name && `الاسم: ${name}`, phone && `الهاتف: ${phone}`, ...wrap(details || '')].filter(Boolean)) {
    x.fillText(line, W / 2, y); y += 52;
  }
  if (link) { x.font = '24px Tahoma, Arial'; x.fillStyle = '#D9B36A'; x.fillText(link, W / 2, y + 8); y += 52; }
  x.strokeStyle = '#B98A3E'; x.beginPath(); x.moveTo(180, H - 190); x.lineTo(W - 180, H - 190); x.stroke();
  x.fillStyle = '#F7EBD7'; x.font = '27px Tahoma, Arial';
  for (const line of wrap(settings.address || '', 42)) { x.fillText(line, W / 2, H - 140); }
  x.fillText(`واتساب: +${settings.whatsapp || '967778090949'}  ✦  اتصال: ${settings.phone || '773656408'}`, W / 2, H - 88);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  const file = new File([blob], `طلب-${id}.png`, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: `${settings.store_name} — طلب #${id}` });
    return 'shared';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  return 'downloaded';
}
