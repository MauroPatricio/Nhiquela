import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  forwardRef,
  useImperativeHandle,
} from 'react';
import { View, StyleSheet } from 'react-native';
import * as LeafletNS from 'leaflet';

const L = LeafletNS.default || LeafletNS;

export const PROVIDER_GOOGLE = 'google';
export const PROVIDER_DEFAULT = null;

const OSM_LIGHT_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const CARTO_VOYAGER_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
const CARTO_DARK_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';

const MapContext = createContext(null);

function ensureLeafletCss(onCssLoaded) {
  if (typeof document === 'undefined') return;

  let link = document.getElementById('leaflet-css');
  if (!link) {
    link = document.createElement('link');
    link.id = 'leaflet-css';
    link.rel = 'stylesheet';
    link.href = '/leaflet.css';
    document.head.appendChild(link);
  }
  if (onCssLoaded && !link.dataset.nhqBound) {
    link.dataset.nhqBound = '1';
    link.addEventListener('load', () => {
      try {
        onCssLoaded();
      } catch (_) {}
    });
  }

  if (!document.getElementById('nhiquela-leaflet-fixes')) {
    const style = document.createElement('style');
    style.id = 'nhiquela-leaflet-fixes';
    style.textContent = `
      .leaflet-container {
        width: 100% !important;
        height: 100% !important;
        font-family: inherit;
        z-index: 0;
        background: #e2e8f0;
        touch-action: none;
      }
      .nhiquela-div-marker {
        background: transparent !important;
        border: none !important;
      }
    `;
    document.head.appendChild(style);
  }
}

function deltaToZoom(delta) {
  const d = Number(delta);
  if (!Number.isFinite(d) || d <= 0) return 14;
  return Math.max(3, Math.min(18, Math.round(Math.log2(360 / Math.max(d, 0.0005)))));
}

function zoomToDelta(zoom) {
  return 360 / Math.pow(2, zoom || 14);
}

function toLatLngPair(coord) {
  if (!coord) return null;
  const lat = Number(coord.latitude ?? coord.lat);
  const lng = Number(coord.longitude ?? coord.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
  return [lat, lng];
}

function createPinIcon(color = '#7F00FF', rotation = 0) {
  const safeColor = color || '#7F00FF';
  const safeRot = Number.isFinite(Number(rotation)) ? Number(rotation) : 0;
  return L.divIcon({
    className: 'nhiquela-div-marker',
    html: `<div style="transform: rotate(${safeRot}deg); width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;">
      <div style="width: 20px; height: 20px; border-radius: 50% 50% 50% 0; background: ${safeColor}; transform: rotate(-45deg); border: 2.5px solid #ffffff; box-shadow: 0 3px 8px rgba(15, 23, 42, 0.4); display: flex; align-items: center; justify-content: center;">
        <div style="width: 6px; height: 6px; border-radius: 50%; background: #ffffff; transform: rotate(45deg);"></div>
      </div>
    </div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 24],
    popupAnchor: [0, -24],
  });
}

const MapView = forwardRef(
  (
    {
      region,
      initialRegion,
      style,
      children,
      customMapStyle,
      onPress,
      onLongPress,
      onRegionChangeComplete,
      scrollEnabled = true,
      zoomEnabled = true,
      showsUserLocation = false,
    },
    ref
  ) => {
    const containerRef = useRef(null);
    const mapInstanceRef = useRef(null);
    const tileLayerRef = useRef(null);
    const userDotRef = useRef(null);
    const userHaloRef = useRef(null);
    const callbacksRef = useRef({ onPress, onLongPress, onRegionChangeComplete });
    callbacksRef.current = { onPress, onLongPress, onRegionChangeComplete };

    const [mapInstance, setMapInstance] = useState(null);

    const startTarget = region || initialRegion || {
      latitude: -25.9692,
      longitude: 32.5732,
      latitudeDelta: 0.05,
      longitudeDelta: 0.05,
    };

    useEffect(() => {
      const el = containerRef.current;
      if (!el || mapInstanceRef.current) return;

      ensureLeafletCss(() => {
        try {
          mapInstanceRef.current?.invalidateSize();
        } catch (_) {}
      });

      const initLat = Number(startTarget.latitude ?? -25.9692);
      const initLng = Number(startTarget.longitude ?? 32.5732);
      const initZoom = deltaToZoom(startTarget.latitudeDelta ?? startTarget.longitudeDelta ?? 0.05);

      const map = L.map(el, {
        center: [
          Number.isFinite(initLat) ? initLat : -25.9692,
          Number.isFinite(initLng) ? initLng : 32.5732,
        ],
        zoom: initZoom,
        zoomControl: true,
        attributionControl: false,
        dragging: scrollEnabled !== false,
        scrollWheelZoom: zoomEnabled !== false,
        touchZoom: zoomEnabled !== false,
      });

      const isDark = Array.isArray(customMapStyle) && customMapStyle.length > 0;
      let tileUrl = isDark ? CARTO_DARK_URL : OSM_LIGHT_URL;
      let tileErrors = 0;
      let switchedToFallback = false;

      const tileLayer = L.tileLayer(tileUrl, { maxZoom: 19 }).addTo(map);
      tileLayer.on('tileerror', () => {
        tileErrors += 1;
        if (!switchedToFallback && !isDark && tileErrors >= 3) {
          switchedToFallback = true;
          try {
            tileLayer.setUrl(CARTO_VOYAGER_URL);
          } catch (_) {}
        }
      });
      tileLayerRef.current = tileLayer;

      map.on('click', (e) => {
        callbacksRef.current.onPress?.({
          nativeEvent: {
            coordinate: {
              latitude: e.latlng.lat,
              longitude: e.latlng.lng,
            },
          },
        });
      });

      map.on('contextmenu', (e) => {
        callbacksRef.current.onLongPress?.({
          nativeEvent: {
            coordinate: {
              latitude: e.latlng.lat,
              longitude: e.latlng.lng,
            },
          },
        });
      });

      map.on('moveend', () => {
        const center = map.getCenter();
        const delta = zoomToDelta(map.getZoom());
        callbacksRef.current.onRegionChangeComplete?.({
          latitude: center.lat,
          longitude: center.lng,
          latitudeDelta: delta,
          longitudeDelta: delta,
        });
      });

      mapInstanceRef.current = map;
      setMapInstance(map);

      const invalidate = () => {
        try {
          map.invalidateSize();
        } catch (_) {}
      };
      const t1 = setTimeout(invalidate, 150);
      const t2 = setTimeout(invalidate, 600);

      let observer = null;
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(invalidate);
        observer.observe(el);
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('resize', invalidate);
      }

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        if (observer) observer.disconnect();
        if (typeof window !== 'undefined') {
          window.removeEventListener('resize', invalidate);
        }
        try {
          map.remove();
        } catch (_) {}
        mapInstanceRef.current = null;
        tileLayerRef.current = null;
        userDotRef.current = null;
        userHaloRef.current = null;
        setMapInstance(null);
      };
    }, []);

    // Switch tiles when dark/light customMapStyle changes
    useEffect(() => {
      const map = mapInstanceRef.current;
      if (!map || !tileLayerRef.current) return;
      const isDark = Array.isArray(customMapStyle) && customMapStyle.length > 0;
      const nextUrl = isDark ? CARTO_DARK_URL : OSM_LIGHT_URL;
      if (tileLayerRef.current._url !== nextUrl) {
        tileLayerRef.current.setUrl(nextUrl);
      }
    }, [customMapStyle]);

    // Show blue GPS dot when showsUserLocation is enabled
    useEffect(() => {
      const map = mapInstanceRef.current;
      if (!map || !showsUserLocation || typeof navigator === 'undefined' || !navigator.geolocation) {
        if (userDotRef.current) {
          userDotRef.current.remove();
          userDotRef.current = null;
        }
        if (userHaloRef.current) {
          userHaloRef.current.remove();
          userHaloRef.current = null;
        }
        return;
      }

      let cancelled = false;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled || !mapInstanceRef.current) return;
          const pair = [pos.coords.latitude, pos.coords.longitude];
          if (userHaloRef.current) userHaloRef.current.remove();
          if (userDotRef.current) userDotRef.current.remove();

          userHaloRef.current = L.circle(pair, {
            radius: Math.min(Math.max(pos.coords.accuracy || 40, 25), 250),
            color: '#2563EB',
            fillColor: '#3B82F6',
            fillOpacity: 0.16,
            weight: 1,
          }).addTo(mapInstanceRef.current);

          userDotRef.current = L.circleMarker(pair, {
            radius: 7,
            color: '#FFFFFF',
            weight: 2.5,
            fillColor: '#2563EB',
            fillOpacity: 1,
          }).addTo(mapInstanceRef.current);
        },
        () => {},
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );

      return () => {
        cancelled = true;
      };
    }, [mapInstance, showsUserLocation]);

    // Sync controlled `region` changes
    useEffect(() => {
      const map = mapInstanceRef.current;
      if (!map || !region) return;
      const lat = Number(region.latitude);
      const lng = Number(region.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const cur = map.getCenter();
      if (Math.abs(cur.lat - lat) > 0.0001 || Math.abs(cur.lng - lng) > 0.0001) {
        const nextZoom = region.latitudeDelta ? deltaToZoom(region.latitudeDelta) : map.getZoom();
        map.setView([lat, lng], nextZoom, { animate: true });
      }
    }, [region?.latitude, region?.longitude, region?.latitudeDelta]);

    useImperativeHandle(ref, () => ({
      animateToRegion: (r, duration = 500) => {
        const map = mapInstanceRef.current;
        if (!map || !r) return;
        const lat = Number(r.latitude);
        const lng = Number(r.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const zoom = r.latitudeDelta ? deltaToZoom(r.latitudeDelta) : map.getZoom();
        map.flyTo([lat, lng], zoom, { duration: Math.max(0.15, (duration || 500) / 1000) });
      },
      animateCamera: (cam, opts = {}) => {
        const map = mapInstanceRef.current;
        if (!map || !cam?.center) return;
        const lat = Number(cam.center.latitude);
        const lng = Number(cam.center.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const zoom = Number.isFinite(Number(cam.zoom)) ? Number(cam.zoom) : map.getZoom();
        map.flyTo([lat, lng], zoom, { duration: Math.max(0.15, (opts?.duration || 500) / 1000) });
      },
      fitToCoordinates: (coords = [], opts = {}) => {
        const map = mapInstanceRef.current;
        if (!map || !Array.isArray(coords) || coords.length === 0) return;
        const pairs = coords.map(toLatLngPair).filter(Boolean);
        if (pairs.length === 0) return;
        if (pairs.length === 1) {
          map.flyTo(pairs[0], 15, { duration: 0.4 });
          return;
        }
        const pad = opts?.edgePadding;
        const padding = pad
          ? [Math.min(pad.top || 40, 80), Math.min(pad.left || 40, 80)]
          : [40, 40];
        map.fitBounds(L.latLngBounds(pairs), { padding, maxZoom: 16 });
      },
      getCamera: async () => {
        const map = mapInstanceRef.current;
        if (!map) return { center: { latitude: -25.9692, longitude: 32.5732 }, zoom: 14 };
        const c = map.getCenter();
        return {
          center: { latitude: c.lat, longitude: c.lng },
          zoom: map.getZoom(),
        };
      },
    }));

    return (
      <View style={[styles.container, style]}>
        <div
          ref={containerRef}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            width: '100%',
            height: '100%',
          }}
        />
        <MapContext.Provider value={mapInstance}>{children}</MapContext.Provider>
      </View>
    );
  }
);

export function Marker({
  coordinate,
  title,
  description,
  pinColor,
  rotation,
  draggable,
  onDragEnd,
  onPress,
}) {
  const map = useContext(MapContext);
  const markerRef = useRef(null);
  const callbacksRef = useRef({ onDragEnd, onPress });
  callbacksRef.current = { onDragEnd, onPress };

  const pair = toLatLngPair(coordinate);
  const lat = pair ? pair[0] : null;
  const lng = pair ? pair[1] : null;
  const hasCoord = lat !== null && lng !== null;

  useEffect(() => {
    if (!map || !hasCoord) return;

    const marker = L.marker([lat, lng], {
      draggable: Boolean(draggable),
      icon: createPinIcon(pinColor, rotation),
    }).addTo(map);

    if (title || description) {
      const html = `${title ? `<strong>${title}</strong>` : ''}${description ? `<div style="font-size:12px;margin-top:2px;">${description}</div>` : ''}`;
      marker.bindPopup(html);
    }

    marker.on('click', (e) => {
      const pos = marker.getLatLng();
      callbacksRef.current.onPress?.({
        nativeEvent: { coordinate: { latitude: pos.lat, longitude: pos.lng } },
        stopPropagation: () => L.DomEvent.stopPropagation(e),
      });
    });

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      callbacksRef.current.onDragEnd?.({
        nativeEvent: { coordinate: { latitude: pos.lat, longitude: pos.lng } },
      });
    });

    markerRef.current = marker;
    return () => {
      marker.remove();
      markerRef.current = null;
    };
  }, [map, draggable, hasCoord]);

  useEffect(() => {
    if (!markerRef.current || lat === null || lng === null) return;
    markerRef.current.setLatLng([lat, lng]);
  }, [lat, lng]);

  useEffect(() => {
    if (!markerRef.current) return;
    markerRef.current.setIcon(createPinIcon(pinColor, rotation));
  }, [pinColor, rotation]);

  useEffect(() => {
    if (!markerRef.current) return;
    if (title || description) {
      const html = `${title ? `<strong>${title}</strong>` : ''}${description ? `<div style="font-size:12px;margin-top:2px;">${description}</div>` : ''}`;
      if (markerRef.current.getPopup()) {
        markerRef.current.setPopupContent(html);
      } else {
        markerRef.current.bindPopup(html);
      }
    }
  }, [title, description]);

  return null;
}

export function Polyline({ coordinates = [], strokeColor = '#7F00FF', strokeWidth = 4 }) {
  const map = useContext(MapContext);
  const polyRef = useRef(null);

  useEffect(() => {
    if (!map) return;
    const pairs = (Array.isArray(coordinates) ? coordinates : []).map(toLatLngPair).filter(Boolean);
    const poly = L.polyline(pairs, {
      color: strokeColor || '#7F00FF',
      weight: Number(strokeWidth) || 4,
      opacity: 0.9,
      lineJoin: 'round',
    }).addTo(map);
    polyRef.current = poly;
    return () => {
      poly.remove();
      polyRef.current = null;
    };
  }, [map]);

  useEffect(() => {
    if (!polyRef.current) return;
    const pairs = (Array.isArray(coordinates) ? coordinates : []).map(toLatLngPair).filter(Boolean);
    polyRef.current.setLatLngs(pairs);
    polyRef.current.setStyle({
      color: strokeColor || '#7F00FF',
      weight: Number(strokeWidth) || 4,
    });
  }, [coordinates, strokeColor, strokeWidth]);

  return null;
}

export function Circle({ center, radius = 100, strokeColor = '#7F00FF', fillColor = 'rgba(127,0,255,0.15)', strokeWidth = 2 }) {
  const map = useContext(MapContext);
  const circleRef = useRef(null);
  const pair = toLatLngPair(center);
  const lat = pair ? pair[0] : null;
  const lng = pair ? pair[1] : null;
  const hasCenter = lat !== null && lng !== null;

  useEffect(() => {
    if (!map || !hasCenter) return;
    const circle = L.circle([lat, lng], {
      radius: Number(radius) || 100,
      color: strokeColor,
      fillColor,
      fillOpacity: 0.25,
      weight: Number(strokeWidth) || 2,
    }).addTo(map);
    circleRef.current = circle;
    return () => {
      circle.remove();
      circleRef.current = null;
    };
  }, [map, hasCenter]);

  useEffect(() => {
    if (!circleRef.current || !hasCenter) return;
    circleRef.current.setLatLng([lat, lng]);
    circleRef.current.setRadius(Number(radius) || 100);
  }, [lat, lng, radius, hasCenter]);

  return null;
}

export function Polygon({ coordinates = [], strokeColor = '#7F00FF', fillColor = 'rgba(127,0,255,0.15)', strokeWidth = 2 }) {
  const map = useContext(MapContext);
  const polygonRef = useRef(null);

  useEffect(() => {
    if (!map) return;
    const pairs = (Array.isArray(coordinates) ? coordinates : []).map(toLatLngPair).filter(Boolean);
    const polygon = L.polygon(pairs, {
      color: strokeColor,
      fillColor,
      fillOpacity: 0.25,
      weight: Number(strokeWidth) || 2,
    }).addTo(map);
    polygonRef.current = polygon;
    return () => {
      polygon.remove();
      polygonRef.current = null;
    };
  }, [map]);

  useEffect(() => {
    if (!polygonRef.current) return;
    const pairs = (Array.isArray(coordinates) ? coordinates : []).map(toLatLngPair).filter(Boolean);
    polygonRef.current.setLatLngs(pairs);
  }, [coordinates]);

  return null;
}

export function UrlTile({ urlTemplate, maximumZ = 19 }) {
  const map = useContext(MapContext);

  useEffect(() => {
    if (!map || !urlTemplate) return;
    const layer = L.tileLayer(urlTemplate, { maxZoom: maximumZ }).addTo(map);
    return () => {
      layer.remove();
    };
  }, [map, urlTemplate, maximumZ]);

  return null;
}

export function Callout({ children }) {
  return <View>{children}</View>;
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
    minHeight: 220,
    width: '100%',
  },
});

export default MapView;
