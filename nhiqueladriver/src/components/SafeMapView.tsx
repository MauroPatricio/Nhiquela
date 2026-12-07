// src/components/SafeMapView.tsx
// On Web (PWA), delegates to the Leaflet-backed react-native-maps adapter.
// On native Expo Go fallback, renders a clean placeholder without crashing.
import React, { forwardRef } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

let WebMaps: any = null;
let WebDirections: any = null;
if (Platform.OS === 'web') {
  try {
    WebMaps = require('react-native-maps');
  } catch {
    WebMaps = null;
  }
  try {
    WebDirections = require('react-native-maps-directions');
  } catch {
    WebDirections = null;
  }
}

export const isMapAvailable = Platform.OS === 'web' && Boolean(WebMaps);

export const SafeMapView = forwardRef(({ children, style, ...props }: any, ref: any) => {
  if (Platform.OS === 'web' && WebMaps) {
    const WebMapComponent = WebMaps.default || WebMaps.MapView || WebMaps;
    return (
      <WebMapComponent ref={ref} style={style} {...props}>
        {children}
      </WebMapComponent>
    );
  }

  return (
    <View style={[styles.fallback, style]}>
      <Ionicons name="map-outline" size={48} color="#9333EA" />
      <Text style={styles.fallbackTitle}>Mapa</Text>
      <Text style={styles.fallbackText}>
        Funcionalidade de mapa disponível na versão final (APK/IPA).
      </Text>
      {children}
    </View>
  );
});

export function SafeMarker(props: any) {
  if (Platform.OS === 'web' && WebMaps?.Marker) {
    const WebMarker = WebMaps.Marker;
    return <WebMarker {...props} />;
  }
  return null;
}

export function SafeMapViewDirections(props: any) {
  if (Platform.OS === 'web' && WebDirections) {
    const WebDirectionsComp = WebDirections.default || WebDirections;
    return <WebDirectionsComp {...props} />;
  }
  return null;
}

export function SafeCamera(props: any) {
  return null;
}

export function SafeUrlTile(props: any) {
  if (Platform.OS === 'web' && WebMaps?.UrlTile) {
    const WebUrlTile = WebMaps.UrlTile;
    return <WebUrlTile {...props} />;
  }
  return null;
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F3F0FF',
    borderRadius: 16,
    padding: 24,
  },
  fallbackTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginTop: 12,
  },
  fallbackText: {
    fontSize: 13,
    color: '#666',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
});

export default SafeMapView;
