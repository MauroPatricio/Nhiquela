import { Platform } from 'react-native';
import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../api/apiConfig';

export const BACKGROUND_LOCATION_TASK = 'BACKGROUND_LOCATION_TASK';
let webWatchId: number | null = null;

async function sendLocationUpdate(latitude: number, longitude: number) {
  try {
    const userInfoStr = await AsyncStorage.getItem('@app:user');
    if (!userInfoStr) return;
    const userInfo = JSON.parse(userInfoStr);
    if (!userInfo || !userInfo.token) return;

    const orderIdStr = await AsyncStorage.getItem('currentOrderId');
    const orderId = orderIdStr ? JSON.parse(orderIdStr) : null;

    await api.post(
      '/tracking/update',
      {
        orderId,
        latitude,
        longitude,
      },
      {
        headers: { Authorization: `Bearer ${userInfo.token}` },
      }
    );
  } catch (err) {
    console.error('❌ Failed to update location:', err);
  }
}

if (Platform.OS !== 'web') {
  TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
    if (error) {
      console.error('❌ Background Location Task Error:', error);
      return;
    }
    if (data) {
      const { locations } = data as any;
      const loc = locations?.[0];

      if (loc) {
        await sendLocationUpdate(loc.coords.latitude, loc.coords.longitude);
        console.log('✅ Background location sent to server:', loc.coords.latitude, loc.coords.longitude);
      }
    }
  });
}

export const startBackgroundLocationUpdates = async () => {
  if (Platform.OS === 'web') {
    try {
      if (typeof navigator !== 'undefined' && navigator.geolocation && webWatchId === null) {
        webWatchId = navigator.geolocation.watchPosition(
          (pos) => {
            sendLocationUpdate(pos.coords.latitude, pos.coords.longitude);
          },
          (err) => {
            console.warn('[PWA] Geolocation watch error:', err?.message || err);
          },
          { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
        );
      }
    } catch (error) {
      console.warn('[PWA] Falha ao iniciar localização web:', error);
    }
    return;
  }

  try {
    const { status: foregroundStatus } = await Location.requestForegroundPermissionsAsync();
    if (foregroundStatus !== 'granted') {
      console.warn('Foreground location permission denied.');
      return;
    }

    const { status: backgroundStatus } = await Location.requestBackgroundPermissionsAsync();
    if (backgroundStatus !== 'granted') {
      console.warn('Background location permission denied.');
      return;
    }

    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_LOCATION_TASK);
    if (!isRegistered) {
      await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: 10000,
        distanceInterval: 10, // meters
        deferredUpdatesInterval: 10000,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: "Nhiquela Driver",
          notificationBody: "Compartilhando localização em segundo plano",
          notificationColor: "#9333EA",
        }
      });
      console.log('✅ Background location task registered.');
    }
  } catch (error) {
    console.error('❌ Error starting background location:', error);
  }
};

export const stopBackgroundLocationUpdates = async () => {
  if (Platform.OS === 'web') {
    try {
      if (typeof navigator !== 'undefined' && navigator.geolocation && webWatchId !== null) {
        navigator.geolocation.clearWatch(webWatchId);
        webWatchId = null;
      }
    } catch (error) {
      console.warn('[PWA] Falha ao parar localização web:', error);
    }
    return;
  }

  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_LOCATION_TASK);
    if (isRegistered) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
      console.log('🛑 Background location task stopped.');
    }
  } catch (error) {
    console.error('❌ Error stopping background location:', error);
  }
};
