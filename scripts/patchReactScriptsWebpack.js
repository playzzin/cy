const webpackConfigPath = require.resolve('react-scripts/config/webpack.config');
const webpackDevServerConfigPath = require.resolve('react-scripts/config/webpackDevServer.config');
const path = require('node:path');
const { configureBuildCache, workspaceCache } = require('./build-performance.cjs');

const REACT_DATEPICKER_WARNING = /Critical dependency: the request of a dependency is an expression/;
const REACT_DATEPICKER_MODULE = /[\\/]react-datepicker[\\/]dist[\\/]index(?:\.es)?\.js$/;
const FORK_TS_CHECKER_PLUGIN = 'ForkTsCheckerWebpackPlugin';
const DEFAULT_TYPE_CHECKER_MEMORY_MB = 4096;

function configureReadableType(rules) {
  for (const rule of rules || []) {
    configureReadableType(rule.oneOf);
    configureReadableType(rule.rules);
    for (const loader of Array.isArray(rule.use) ? rule.use : []) {
      const plugins = loader?.options?.postcssOptions?.plugins;
      if (Array.isArray(plugins)) {
        plugins.push(require.resolve('./postcss-readable-type'));
      }
    }
  }
}

function isTruthyEnvironmentValue(value) {
  return /^(?:1|true|yes|on)$/i.test(String(value || '').trim());
}

function getTypeCheckerMemoryLimit() {
  const configured = Number(process.env.FORK_TS_CHECKER_MEMORY_MB);
  if (!Number.isFinite(configured) || configured < 1024) {
    return DEFAULT_TYPE_CHECKER_MEMORY_MB;
  }

  return Math.floor(configured);
}

function configureTypeChecker(config, verifiedTypecheck = false) {
  if (!Array.isArray(config.plugins)) return;

  const isTypeChecker = (plugin) => (
    plugin?.constructor?.name === FORK_TS_CHECKER_PLUGIN
  );

  if (verifiedTypecheck || isTruthyEnvironmentValue(process.env.DISABLE_FORK_TS_CHECKER)) {
    config.plugins = config.plugins.filter((plugin) => !isTypeChecker(plugin));
    return;
  }

  const memoryLimit = getTypeCheckerMemoryLimit();
  config.plugins.forEach((plugin) => {
    if (!isTypeChecker(plugin) || !plugin.options?.typescript) return;
    plugin.options.typescript.memoryLimit = memoryLimit;
  });
}

function getModuleResource(warning) {
  if (!warning || typeof warning !== 'object' || !warning.module) {
    return '';
  }

  return typeof warning.module.resource === 'string' ? warning.module.resource : '';
}

function shouldIgnoreReactDatepickerWarning(warning) {
  const message = warning instanceof Error
    ? warning.message
    : typeof warning?.message === 'string'
      ? warning.message
      : String(warning ?? '');

  return REACT_DATEPICKER_WARNING.test(message) && REACT_DATEPICKER_MODULE.test(getModuleResource(warning));
}

function patchReactScriptsWebpack({ verifiedTypecheck = false, timings = false } = {}) {
  const createWebpackConfig = require(webpackConfigPath);

  require.cache[webpackConfigPath].exports = (webpackEnv) => {
    const config = createWebpackConfig(webpackEnv);
    const ignoreWarnings = Array.isArray(config.ignoreWarnings) ? [...config.ignoreWarnings] : [];

    ignoreWarnings.push((warning) => shouldIgnoreReactDatepickerWarning(warning));
    config.ignoreWarnings = ignoreWarnings;
    configureBuildCache(config, webpackEnv);
    configureTypeChecker(config, webpackEnv === 'production' && verifiedTypecheck);
    configureReadableType(config.module?.rules);
    // The browser loads both modules directly. Babel's absolute runtime
    // helper imports are not valid URLs in these standalone assets.
    for (const rule of config.module?.rules || []) {
      if (rule.oneOf) rule.oneOf.unshift({
        test: [
          /[\\/]pdfjs-dist[\\/]legacy[\\/]build[\\/]pdf\.worker(?:\.min)?\.mjs$/,
          /[\\/]@vladmandic[\\/]face-api[\\/]dist[\\/]face-api\.esm\.js$/,
        ],
        type: 'asset/resource',
        generator: { filename: 'static/media/[name].[contenthash:8][ext]' },
      });
    }
    if (webpackEnv === 'production' && timings) {
      const { BuildTimingPlugin } = require('./build-timing.cjs');
      config.plugins.push(new BuildTimingPlugin({
        outputPath: path.join(workspaceCache(config.context), 'build-timing.json'),
      }));
    }
    if (config.cache && typeof config.cache === 'object') {
      config.cache.version = `${config.cache.version || ''}|readable-type-v1`;
      config.cache.buildDependencies = {
        ...config.cache.buildDependencies,
        readableType: [__filename, require.resolve('./postcss-readable-type')],
      };
    }

    return config;
  };
}

function patchReactScriptsWebpackDevServer(cloudIdentity, live = false) {
  const createDevServerConfig = require(webpackDevServerConfigPath);

  require.cache[webpackDevServerConfigPath].exports = (...args) => {
    const config = createDevServerConfig(...args);
    const beforeSetup = config.onBeforeSetupMiddleware;
    const afterSetup = config.onAfterSetupMiddleware;
    const existingSetup = config.setupMiddlewares;

    if (!beforeSetup && !afterSetup && !cloudIdentity && !live) {
      return config;
    }

    delete config.onBeforeSetupMiddleware;
    delete config.onAfterSetupMiddleware;

    config.setupMiddlewares = (middlewares, devServer) => {
      if (live) {
        // Production Firebase Auth has registered localhost as the local sign-in domain.
        devServer.app.get('*', (request, response, next) => {
          if (request.hostname !== '127.0.0.1') return next();
          response.set('Cache-Control', 'no-store').redirect(302, 'http://localhost:3000' + request.originalUrl);
        });
      }
      if (cloudIdentity) {
        devServer.app.get('/__cy_dev/status', (_request, response) => {
          devServer.middleware.waitUntilValid(stats => {
            const compiled = !stats.hasErrors();
            response.set('Cache-Control', 'no-store').status(compiled ? 200 : 503).json({ ...cloudIdentity, compiled });
          });
        });
      }
      if (typeof beforeSetup === 'function') {
        beforeSetup(devServer);
      }

      const nextMiddlewares = typeof existingSetup === 'function'
        ? existingSetup(middlewares, devServer)
        : middlewares;

      if (typeof afterSetup === 'function') {
        afterSetup(devServer);
      }

      return nextMiddlewares;
    };

    return config;
  };
}

module.exports = {
  patchReactScriptsWebpack,
  patchReactScriptsWebpackDevServer,
};
