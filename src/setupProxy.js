// The full ERP developer shell can open the same read-only desk in a drawer.
// No forwarding of requests, bearer tokens, user records or API keys.
module.exports = function setupProxy(app) {
  if (process.env.NODE_ENV !== 'development' || process.env.REACT_APP_LIVE_DEVELOPMENT !== 'true' ||
      process.env.REACT_APP_DEPLOYMENT_ENV !== 'production' || process.env.REACT_APP_FIREBASE_PROJECT_ID !== 'cyee-9c1e4') return;
  const { embeddedDesk } = require('../ops/live-agent/server.cjs');
  app.use('/__cy-read-desk', embeddedDesk(process.env));
};
