import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const createPinIcon = () =>
  new L.DivIcon({
    className: 'nhiquela-picker-pin',
    html: `<div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <div style="width:22px;height:22px;border-radius:50% 50% 50% 0;background:#7F00FF;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
        <div style="width:6px;height:6px;border-radius:50%;background:#fff;transform:rotate(45deg);"></div>
      </div>
    </div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 24],
  });

export default function LeafletLocationPicker({ value, onChange, height = '240px' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const lat = Number(value?.lat ?? value?.latitude ?? -25.9692);
  const lng = Number(value?.lng ?? value?.longitude ?? 32.5732);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const safeLat = Number.isFinite(lat) && lat !== 0 ? lat : -25.9692;
    const safeLng = Number.isFinite(lng) && lng !== 0 ? lng : 32.5732;

    const map = L.map(containerRef.current, {
      center: [safeLat, safeLng],
      zoom: 14,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([safeLat, safeLng], {
      draggable: true,
      icon: createPinIcon(),
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onChangeRef.current?.({ lat: pos.lat, lng: pos.lng });
    });

    map.on('click', (e) => {
      marker.setLatLng(e.latlng);
      onChangeRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    mapRef.current = map;
    markerRef.current = marker;

    const t = setTimeout(() => {
      try {
        map.invalidateSize();
      } catch (_) {}
    }, 150);

    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return;
    const cur = markerRef.current.getLatLng();
    if (Math.abs(cur.lat - lat) > 0.0001 || Math.abs(cur.lng - lng) > 0.0001) {
      markerRef.current.setLatLng([lat, lng]);
      mapRef.current.setView([lat, lng], Math.max(mapRef.current.getZoom(), 14), { animate: true });
    }
  }, [lat, lng]);

  return (
    <div style={{ borderRadius: '14px', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
      <div ref={containerRef} style={{ width: '100%', height }} />
    </div>
  );
}
