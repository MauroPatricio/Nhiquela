const Geolocation = {
  getCurrentPosition: (success, error, options) => {
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(success, error, options);
    } else if (typeof error === 'function') {
      error({ code: 2, message: 'Geolocalização indisponível no navegador.' });
    }
  },
  watchPosition: (success, error, options) => {
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      return navigator.geolocation.watchPosition(success, error, options);
    }
    return 0;
  },
  clearWatch: (watchId) => {
    if (typeof navigator !== 'undefined' && navigator.geolocation && watchId) {
      navigator.geolocation.clearWatch(watchId);
    }
  },
  setRNConfiguration: () => {},
  requestAuthorization: () => {},
};

export default Geolocation;
