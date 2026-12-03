const firebase = {
  apps: [],
  app: () => ({ name: '[DEFAULT]', options: {} }),
  initializeApp: () => ({ name: '[DEFAULT]', options: {} }),
};

export default firebase;
export const getApp = firebase.app;
export const initializeApp = firebase.initializeApp;
