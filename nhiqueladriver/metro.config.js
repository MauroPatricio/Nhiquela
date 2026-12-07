if (!Array.prototype.toReversed) { Array.prototype.toReversed = function() { return this.slice().reverse(); }; }
if (typeof URL.canParse !== 'function') {
  URL.canParse = function(url, base) {
    try {
      new URL(url, base);
      return true;
    } catch {
      return false;
    }
  };
}
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

/**
 * MOCKS para módulos nativos não compilados no dev client.
 */
const MOCKS = {
  '@sayem314/react-native-keep-awake': path.resolve(__dirname, 'mocks', 'keep-awake.js'),
  'react-native-sound': path.resolve(__dirname, 'mocks', 'sound.js'),
  'react-native-encrypted-storage': path.resolve(__dirname, 'mocks', 'encrypted-storage.js'),
  'react-native-webrtc': path.resolve(__dirname, 'mocks', 'webrtc.js'),
};

const WEB_MOCKS = {
  'react-native-maps': path.resolve(__dirname, 'mocks', 'web', 'react-native-maps.js'),
  'react-native-maps-directions': path.resolve(__dirname, 'mocks', 'web', 'react-native-maps-directions.js'),
  '@react-native-community/datetimepicker': path.resolve(__dirname, 'mocks', 'web', 'datetimepicker.js'),
  'react-native-pager-view': path.resolve(__dirname, 'mocks', 'web', 'pager-view.js'),
  '@react-native-firebase/app': path.resolve(__dirname, 'mocks', 'web', 'firebase-app.js'),
  'react-native-permissions': path.resolve(__dirname, 'mocks', 'web', 'permissions.js'),
  '@react-native-community/geolocation': path.resolve(__dirname, 'mocks', 'web', 'geolocation.js'),
  'expo-notifications': path.resolve(__dirname, 'mocks', 'web', 'expo-notifications.js'),
};

config.resolver.assetExts.push('ogg');

config.resolver.resolveRequest = function (context, moduleName, platform) {
  if (platform === 'web' && WEB_MOCKS[moduleName]) {
    return { filePath: WEB_MOCKS[moduleName], type: 'sourceFile' };
  }
  if (MOCKS[moduleName]) {
    return { filePath: MOCKS[moduleName], type: 'sourceFile' };
  }
  if (moduleName.endsWith('NativeKCKeepAwake')) {
    return { filePath: MOCKS['@sayem314/react-native-keep-awake'], type: 'sourceFile' };
  }
  return context.resolveRequest(context, moduleName, platform);
};

// Remover unstable_workerThreads para evitar warning de validação no EAS
if (config.watcher && config.watcher.unstable_workerThreads !== undefined) {
  delete config.watcher.unstable_workerThreads;
}

module.exports = config;
