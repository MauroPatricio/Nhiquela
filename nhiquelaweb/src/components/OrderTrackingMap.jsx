import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import io from 'socket.io-client';
import api, { SOCKET_URL } from '../api';

const makePin = (color, label) =>
  new L.DivIcon({
    className: 'nhiquela-tracking-pin',
    html: `<div style="display:flex;flex-direction:column;align-items:center;">
      <div style="background:${color};color:#fff;font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.3);white-space:nowrap;">${label}</div>
    </div>`,
    iconSize: [80, 26],
    iconAnchor: [40, 13],
  });

export default function OrderTrackingMap({ order, height = '240px' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const driverMarkerRef = useRef(null);
  const [driverCoords, setDriverCoords] = useState(null);

  const originLat = Number(order?.originDetails?.lat || 0);
  const originLng = Number(order?.originDetails?.lng || 0);
  const destLat = Number(order?.destinationDetails?.lat || order?.deliveryAddress?.lat || 0);
  const destLng = Number(order?.destinationDetails?.lng || order?.deliveryAddress?.lng || 0);

  useEffect(() => {
    if (!order?._id) return;
    let active = true;

    const loadInitial = async () => {
      try {
        const res = await api.get(`/tracking/${order._id}`);
        const d = res.data?.driverLocation || res.data?.currentLocation || res.data;
        const lat = Number(d?.latitude ?? d?.lat);
        const lng = Number(d?.longitude ?? d?.lng);
        if (active && Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
          setDriverCoords({ lat, lng });
        }
      } catch (_) {}
    };
    loadInitial();

    const socket = io(SOCKET_URL);
    socket.emit('join_order', order._id);
    const onLoc = (payload) => {
      const lat = Number(payload?.latitude ?? payload?.lat);
      const lng = Number(payload?.longitude ?? payload?.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
        setDriverCoords({ lat, lng });
      }
    };
    socket.on('driverLocation', onLoc);
    socket.on('driver_location_update', onLoc);

    return () => {
      active = false;
      socket.off('driverLocation', onLoc);
      socket.off('driver_location_update', onLoc);
      socket.disconnect();
    };
  }, [order?._id]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const centerLat = destLat || originLat || -25.9692;
    const centerLng = destLng || originLng || 32.5732;

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLng],
      zoom: 13,
      attributionControl: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);

    const bounds = [];
    if (originLat && originLng) {
      L.marker([originLat, originLng], { icon: makePin('#10b981', 'Origem') }).addTo(map);
      bounds.push([originLat, originLng]);
    }
    if (destLat && destLng) {
      L.marker([destLat, destLng], { icon: makePin('#7F00FF', 'Destino') }).addTo(map);
      bounds.push([destLat, destLng]);
    }
    if (bounds.length === 2) {
      L.polyline(bounds, { color: '#7F00FF', weight: 3, dashArray: '6 6' }).addTo(map);
      map.fitBounds(L.latLngBounds(bounds), { padding: [35, 35], maxZoom: 15 });
    }

    mapRef.current = map;
    const t = setTimeout(() => {
      try {
        map.invalidateSize();
      } catch (_) {}
    }, 150);

    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
      driverMarkerRef.current = null;
    };
  }, [order?._id]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !driverCoords) return;
    if (!driverMarkerRef.current) {
      driverMarkerRef.current = L.marker([driverCoords.lat, driverCoords.lng], {
        icon: makePin('#0284c7', 'Motorista'),
      }).addTo(map);
    } else {
      driverMarkerRef.current.setLatLng([driverCoords.lat, driverCoords.lng]);
    }
  }, [driverCoords]);

  return (
    <div style={{ borderRadius: '14px', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
      <div ref={containerRef} style={{ width: '100%', height }} />
    </div>
  );
}
