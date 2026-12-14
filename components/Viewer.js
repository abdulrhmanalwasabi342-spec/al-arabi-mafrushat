'use client';
import { useEffect, useRef, useState } from 'react';
import { api, fmtPrice, waMessage, itemLink, Sheet, Comments } from './ui';
import { Ic } from './icons';

export default function Viewer({ ctx, items, start, onClose }) {
  const { data, refresh, toast } = ctx;
  const [idx, setIdx] = useState(start);
  const [imgIdx, setImgIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [progress, setProgress] = useState(0);
  const [zoom, setZoom] = useState(1);
  const touch = useRef(null);
  const videoRef = useRef(null);
  const item = items[idx];

  useEffect(() => { setImgIdx(0); setZoom(1); setProgress(0); }, [idx]);
  useEffect(() => {
    if (!item) return;
    api('markSeen', { targetType: item.type, targetId: item.id }).then(refresh).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);
  useEffect(() => {
    const v = videoRef.current;
    if (v) { v.muted = muted; v.play().catch(() => { v.muted = true; setMuted(true); v.play().catch(() => {}); }); }
  }, [idx, muted]);

  if (!item) return null;
  const images = item.images?.length ? item.images : [item.media_url || item.image_url || '/logo.jpg'];
  const isVideo = item.media_type === 'video';
  const key = `${item.type}:${item.id}`;
  const liked = data.mine.reactions.includes(key);
  const faved = data.mine.favorites.includes(key);
  const likeCount = data.counts[`reactions:${key}`] || 0;
  const commentCount = data.comments.filter((c) => c.target_type === item.type && c.target_id === item.id).length;

  const toggle = async (action) => {
    try { await api(action, { targetType: item.type, targetId: item.id }); refresh(); }
    catch (e) { toast(e.message); }
  };
  const share = async () => {
    const url = itemLink(item.type, item.id);
    api('activity', { name: 'مشاركة', targetType: item.type, targetId: item.id }).catch(() => {});
    if (navigator.share) { try { await navigator.share({ title: item.title, url }); return; } catch {} }
    try { await navigator.clipboard.writeText(url); toast('تم نسخ الرابط'); } catch { toast(url); }
  };
  const pinch = useRef(null);
  const onTouchStart = (e) => {
    if (e.touches.length === 2 && !isVideo) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      pinch.current = { d, zoom };
      return;
    }
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchMove = (e) => {
    if (pinch.current && e.touches.length === 2) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      setZoom(Math.min(4, Math.max(1, pinch.current.zoom * (d / pinch.current.d))));
    }
  };
  const onTouchEnd = (e) => {
    if (!touch.current || zoom > 1) return;
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    if (Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx)) {
      if (dy < 0 && idx < items.length - 1) setIdx(idx + 1);
      if (dy > 0 && idx > 0) setIdx(idx - 1);
    } else if (Math.abs(dx) > 50 && images.length > 1) {
      // RTL: swipe left = next image
      if (dx < 0) setImgIdx(Math.min(images.length - 1, imgIdx + 1));
      else setImgIdx(Math.max(0, imgIdx - 1));
    }
    touch.current = null;
  };

  return (
    <div className="viewer" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={(e) => { pinch.current = null; onTouchEnd(e); }}>
      <div className="media" onDoubleClick={() => !isVideo && setZoom(zoom > 1 ? 1 : 2)}>
        {isVideo ? (
          <video key={item.id} ref={videoRef} className="fill" src={item.media_url} autoPlay loop playsInline
            muted={muted}
            onTimeUpdate={(e) => setProgress(e.target.duration ? e.target.currentTime / e.target.duration : 0)}
            onClick={(e) => (e.target.paused ? e.target.play() : e.target.pause())} />
        ) : (
          <img src={images[imgIdx]} alt={item.title} draggable={false}
            style={{ transform: `scale(${zoom})`, transition: 'transform .25s' }} />
        )}
      </div>
      <button className="vclose" onClick={onClose} aria-label="إغلاق"><Ic n="close" s={16} /></button>
      {isVideo && (
        <button className="vmute" onClick={() => setMuted(!muted)} aria-label="الصوت"><Ic n={muted ? 'mute' : 'volume'} s={17} /></button>
      )}
      {images.length > 1 && !isVideo && (
        <div className="dots">{images.map((_, i) => <i key={i} className={i === imgIdx ? 'on' : ''} />)}</div>
      )}
      <div className="rail">
        <button className={liked ? 'on' : ''} onClick={() => toggle('toggleReaction')} aria-label="إعجاب">
          <Ic n="heart" s={29} fill={liked ? 'var(--red)' : 'none'} sw={1.6} /><small>{likeCount}</small>
        </button>
        <button onClick={() => setCommentsOpen(true)} aria-label="التعليقات"><Ic n="comment" s={28} sw={1.6} /><small>{commentCount}</small></button>
        <button className={`fav ${faved ? 'on' : ''}`} onClick={() => toggle('toggleFavorite')} aria-label="حفظ">
          <Ic n="bookmark" s={27} fill={faved ? 'var(--brass2)' : 'none'} sw={1.6} /><small>حفظ</small>
        </button>
        <button onClick={share} aria-label="مشاركة"><Ic n="share" s={27} sw={1.6} /><small>مشاركة</small></button>
        <a className="wa" style={{ fontSize: 27, display: 'flex', flexDirection: 'column', alignItems: 'center', color: '#2BE07A' }}
          href={waMessage(data.settings, { title: item.title, type: item.type, id: item.id, price: item.price, showPrice: item.show_price })}
          target="_blank" rel="noreferrer"
          onClick={() => api('activity', { name: 'تواصل واتساب', targetType: item.type, targetId: item.id }).catch(() => {})}>
          <Ic n="whatsapp" s={29} /><small style={{ fontSize: 11.5 }}>واتساب</small>
        </a>
      </div>
      <div className="cap">
        <div className="store">
          <img src="/logo.jpg" alt="" /> {data.settings.store_name}
          <span className="follow-badge">تتابع المحل ✓</span>
        </div>
        <h3>{item.title}</h3>
        {item.show_price && item.price
          ? <div className="price">{fmtPrice(item.price)}</div>
          : <div style={{ fontSize: 13, opacity: .9 }}>السعر عند التواصل</div>}
        {item.body && <p>{item.body}</p>}
        {item.description && <p>{item.description}</p>}
      </div>
      {isVideo && <div className="progress"><i style={{ width: `${progress * 100}%` }} /></div>}
      {commentsOpen && (
        <Sheet title="التعليقات والتقييم" onClose={() => setCommentsOpen(false)}>
          <Comments ctx={ctx} type={item.type} id={item.id} />
        </Sheet>
      )}
    </div>
  );
}
