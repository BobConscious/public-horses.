import { seedDemo } from '../server/demo.js';
import { createApp } from '../server/index.js';
import { createStore } from '../server/store.js';

export function createVercelDemoHandler(env = process.env) {
  const deploymentHost = env.VERCEL_URL;
  const productionDemo = env.VERCEL_ENV === 'production' && env.PH_VERCEL_DEMO === '1';
  if (!deploymentHost || (env.VERCEL_ENV !== 'preview' && !productionDemo)) {
    return (_req, res) => {
      res.statusCode = 404;
      res.end();
    };
  }

  const store = createStore(':memory:');
  seedDemo(store);
  const deploymentApp = createApp({ store, demo: true, origin: `https://${deploymentHost}`, production: true });
  const productionHost = env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!productionDemo || !productionHost || productionHost === deploymentHost) return deploymentApp;

  const productionApp = createApp({ store, demo: true, origin: `https://${productionHost}`, production: true });
  return (req, res) => {
    const app = req.headers.host?.toLowerCase() === productionHost ? productionApp : deploymentApp;
    return app(req, res);
  };
}

export default createVercelDemoHandler();
