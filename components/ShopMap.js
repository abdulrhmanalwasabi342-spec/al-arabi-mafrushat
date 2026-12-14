'use client';
import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
const TOPO = 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png';

export default function ShopMap({ lat, lng, title, address, picker = false, onPick, height = 320 }) {
  const ref = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const la = Number(lat) || 15.347926;
  const ln = Number(lng) || 44.181286;

  useEffect(() => {
    let dead = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (dead || !ref.current || mapRef.current) return;
      const map = L.map(ref.current, { scrollWheelZoom: false }).setView([la, ln], 16);
      mapRef.current = map;
      let fell = false;
      const tiles = L.tileLayer(ESRI, {
        maxZoom: 19, attribution: 'Esri, HERE, Garmin, © OpenStreetMap',
      }).addTo(map);
      tiles.on('tileerror', () => {
        if (fell) return; fell = true;
        map.removeLayer(tiles);
        const topo = L.tileLayer(TOPO, { maxZoom: 17, attribution: '© OpenStreetMap, SRTM | OpenTopoMap' }).addTo(map);
        topo.on('tileerror', () => {
          if (fell !== true) return; fell = 'osm';
          map.removeLayer(topo);
          L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
            { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
        });
      });
      const icon = L.divIcon({
        className: 'shop-pin',
        html: '<span class="shop-pin-dot"></span>',
        iconSize: [30, 40], iconAnchor: [15, 38], popupAnchor: [0, -36],
      });
      const marker = L.marker([la, ln], { icon, draggable: picker }).addTo(map);
      markerRef.current = marker;
      if (!picker) {
        marker.bindPopup(`<div dir="rtl" style="text-align:center;font-family:inherit">
          <b style="color:#3B2416">${title || 'العربي للمفروشات'}</b><br/>
          <span style="color:#7A6450;font-size:12px">${address || ''}</span><br/>
          <a href="https://www.google.com/maps/dir/?api=1&destination=${la},${ln}"
             target="_blank" rel="noreferrer"
             style="color:#8F6827;font-weight:700">الاتجاهات إلى المحل</a></div>`).openPopup();
      } else {
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          onPick && onPick(p.lat.toFixed(6), p.lng.toFixed(6));
        });
        map.on('click', (e) => {
          marker.setLatLng(e.latlng);
          onPick && onPick(e.latlng.lat.toFixed(6), e.latlng.lng.toFixed(6));
        });
      }
      setTimeout(() => map.invalidateSize(), 200);
    })();
    return () => { dead = true; if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mapRef.current && markerRef.current) {
      markerRef.current.setLatLng([la, ln]);
      mapRef.current.setView([la, ln], mapRef.current.getZoom());
    }
  }, [la, ln]);

  return <div ref={ref} className="shop-map" style={{ height }} aria-label="خريطة المحل" />;
}
