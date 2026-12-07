import React, { useEffect, useRef, useState } from 'react';
import { Polyline } from './react-native-maps';

function parseCoord(pt) {
  if (!pt || typeof pt !== 'object') return null;
  const lat = Number(pt.latitude ?? pt.lat);
  const lng = Number(pt.longitude ?? pt.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    return null;
  }
  return { latitude: lat, longitude: lng };
}

function pointKey(pt) {
  if (!pt) return '';
  if (typeof pt === 'string') return pt.trim();
  const parsed = parseCoord(pt);
  return parsed ? `${parsed.latitude.toFixed(6)},${parsed.longitude.toFixed(6)}` : '';
}

function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * sinLon * sinLon;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function totalDistanceKm(points) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += haversineKm(points[i - 1], points[i]);
  }
  return total;
}

async function geocodeString(query, signal) {
  const clean = typeof query === 'string' ? query.trim() : '';
  if (!clean) return null;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(clean)}`,
      { signal }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) return null;
    return parseCoord({ latitude: data[0].lat, longitude: data[0].lon });
  } catch {
    return null;
  }
}

async function resolvePoint(pt, signal) {
  const parsed = parseCoord(pt);
  if (parsed) return parsed;
  if (typeof pt === 'string') return geocodeString(pt, signal);
  return null;
}

export default function MapViewDirections({
  origin,
  destination,
  waypoints,
  strokeWidth = 4,
  strokeColor = '#7F00FF',
  onStart,
  onReady,
  onError,
}) {
  const [routeCoords, setRouteCoords] = useState([]);
  const callbacksRef = useRef({ onStart, onReady, onError });
  callbacksRef.current = { onStart, onReady, onError };

  const originKey = pointKey(origin);
  const destKey = pointKey(destination);
  const waypointsKey = Array.isArray(waypoints) ? waypoints.map(pointKey).filter(Boolean).join('|') : '';

  useEffect(() => {
    if (!originKey || !destKey) {
      setRouteCoords([]);
      return undefined;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    let cancelled = false;

    const loadRoute = async () => {
      try {
        const [origPt, destPt, wpPts] = await Promise.all([
          resolvePoint(origin, controller.signal),
          resolvePoint(destination, controller.signal),
          Array.isArray(waypoints) && waypoints.length > 0
            ? Promise.all(waypoints.map((wp) => resolvePoint(wp, controller.signal)))
            : Promise.resolve([]),
        ]);

        if (cancelled) return;
        if (!origPt || !destPt) {
          setRouteCoords([]);
          return;
        }

        const pts = [origPt, ...wpPts.filter(Boolean), destPt];
        callbacksRef.current.onStart?.({ origin: origPt, destination: destPt });

        const coordsParam = pts.map((p) => `${p.longitude},${p.latitude}`).join(';');
        const url = `https://router.project-osrm.org/route/v1/driving/${coordsParam}?overview=full&geometries=geojson`;

        const res = await fetch(url, { signal: controller.signal });
        if (res.ok) {
          const data = await res.json();
          const route = data?.routes?.[0];
          const rawCoords = route?.geometry?.coordinates;
          if (Array.isArray(rawCoords) && rawCoords.length >= 2) {
            const mapped = rawCoords.map(([lng, lat]) => ({
              latitude: lat,
              longitude: lng,
            }));
            if (cancelled) return;
            setRouteCoords(mapped);
            callbacksRef.current.onReady?.({
              coordinates: mapped,
              distance: Number(route.distance || 0) / 1000,
              duration: Number(route.duration || 0) / 60,
            });
            return;
          }
        }

        // Fallback to straight-line + Haversine if OSRM unavailable
        if (cancelled) return;
        const distKm = totalDistanceKm(pts);
        const durMin = (distKm / 35) * 60;
        setRouteCoords(pts);
        callbacksRef.current.onReady?.({
          coordinates: pts,
          distance: distKm,
          duration: durMin,
        });
      } catch (err) {
        if (cancelled) return;
        const origPt = parseCoord(origin);
        const destPt = parseCoord(destination);
        const wpPts = Array.isArray(waypoints) ? waypoints.map(parseCoord).filter(Boolean) : [];
        if (origPt && destPt) {
          const pts = [origPt, ...wpPts, destPt];
          const distKm = totalDistanceKm(pts);
          const durMin = (distKm / 35) * 60;
          setRouteCoords(pts);
          callbacksRef.current.onReady?.({
            coordinates: pts,
            distance: distKm,
            duration: durMin,
          });
        } else {
          setRouteCoords([]);
          callbacksRef.current.onError?.(err?.message || 'Unable to resolve route');
        }
      } finally {
        clearTimeout(timeoutId);
      }
    };

    loadRoute();

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [originKey, destKey, waypointsKey]);

  if (!Array.isArray(routeCoords) || routeCoords.length < 2) {
    return null;
  }

  return (
    <Polyline
      coordinates={routeCoords}
      strokeColor={strokeColor || '#7F00FF'}
      strokeWidth={strokeWidth || 4}
    />
  );
}
