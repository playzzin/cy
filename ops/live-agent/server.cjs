// A loopback-only static server. The browser contacts the authenticated ERP services directly.
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const webpack = require('webpack');
const { Volume, createFsFromVolume } = require('memfs');
const { readProductionSettings } = require('../../scripts/ci-hosting-web-config.cjs');

const route = '/reports/ai-workspace';
const root = path.resolve(__dirname, '../..');
const project = 'cyee-9c1e4';
const policy = [
  "default-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  "script-src 'self' https://apis.google.com", "font-src 'self'", "style-src 'self'", "img-src 'self' data:",
  'frame-src https://' + project + '.firebaseapp.com',
  // Firestore web SDK listeners only. No Write channel, Commit, Storage or arbitrary callables.
  'connect-src https://identitytoolkit.googleapis.com https://securetoken.googleapis.com' +
    ' https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel' +
    ' https://asia-northeast3-' + project + '.cloudfunctions.net/getTeamScopedData' +
    ' https://asia-northeast3-' + project + '.cloudfunctions.net/listGeminiUsageLogs' +
    ' https://asia-northeast3-' + project + '.cloudfunctions.net/geminiGateway',
].join('; ');

async function build(settings, embedded = false) {
  if (settings.REACT_APP_FIREBASE_PROJECT_ID !== project ||
      settings.REACT_APP_FIREBASE_AUTH_DOMAIN !== project + '.firebaseapp.com') throw Error('운영 프로젝트를 확인해 주세요.');
  const config = {
    projectId: project, authDomain: settings.REACT_APP_FIREBASE_AUTH_DOMAIN,
    apiKey: settings.REACT_APP_FIREBASE_API_KEY, appId: settings.REACT_APP_FIREBASE_APP_ID,
  };
  const output = createFsFromVolume(new Volume());
  const compiler = webpack({
    mode: 'production', context: root, devtool: false, cache: false, optimization: { minimize: false },
    entry: path.join(__dirname, 'main.jsx'), output: { path: __dirname, filename: 'app.js' },
    resolve: { extensions: ['.ts', '.js', '.jsx', '.mjs'] },
    plugins: [new webpack.DefinePlugin({ CY_READ_CONFIG: JSON.stringify(config),
      CY_DESK_FRAME: JSON.stringify(embedded),
      CY_REPORT_LOGO: JSON.stringify(fs.readFileSync(path.join(root,'public/assets/estimate/cheongyeon-logo.png')).toString('base64')) })],
    module: { rules: [{
      test: /\.(ts|jsx)$/, include: [__dirname, path.join(root, 'src')],
      loader: 'babel-loader', options: { babelrc: false, configFile: false, presets: [
        '@babel/preset-typescript', ['@babel/preset-react', { runtime: 'automatic' }],
      ] },
    }] },
  });
  compiler.outputFileSystem = output;
  await new Promise((resolve, reject) => compiler.run((err, stats) => {
    compiler.close(() => {
      if (err) return reject(err);
      if (stats.hasErrors()) return reject(Error(stats.toString({ all: false, errors: true })));
      resolve();
    });
  }));
  return output.readFileSync(path.join(__dirname, 'app.js'));
}

function createServer(bundle, port = 3017) {
  if (![3017, 3000].includes(port)) throw Error('지원하지 않는 조회 서버 포트입니다.');
  const redirects = new Set(['/']);
  if (port === 3000) {
    redirects.add('/login');
    redirects.add(route + '/');
    redirects.add(route + '?hub=agent&flow=2');
  }
  const asset = file => fs.readFileSync(path.join(__dirname, file));
  const files = new Map([
    [route, ['text/html; charset=utf-8', asset('index.html')]],
    ['/app.js', ['text/javascript; charset=utf-8', bundle]],
    ['/view.css', ['text/css; charset=utf-8', asset('view.css')]],
    ['/logo.png', ['image/png', asset('../../public/assets/estimate/cheongyeon-logo.png')]],
    ['/font.woff2', ['font/woff2', asset('../../src/assets/fonts/pretendard/PretendardVariable.woff2')]],
  ]);
  return http.createServer((req, res) => {
    res.setHeader('Content-Security-Policy', policy);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (!['localhost:' + port, '127.0.0.1:' + port].includes(req.headers.host) ||
        (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)) return res.writeHead(403).end();
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
    if (redirects.has(req.url)) return res.writeHead(302, { Location: route }).end();
    const file = files.get(req.url);
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': file[0] });
    res.end(file[1]);
  });
}
async function main() {
  const port = process.argv.includes('--port=3000') ? 3000 : 3017;
  const server = createServer(await build(await readProductionSettings()), port);
  server.listen(port, '127.0.0.1', () => console.log('청연 ERP 조회 전용 http://localhost:' + port + route));
}
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
// Only the explicitly enabled live-development shell serves the same-origin
// frame. The standalone viewer still denies every ancestor and every write.
function embeddedDesk(settings) {
  let pending;
  const assets = new Map([
    ['/', ['text/html; charset=utf-8', 'index.html']],
    ['/app.js', ['text/javascript; charset=utf-8']],
    ['/view.css', ['text/css; charset=utf-8', 'view.css']],
    ['/font.woff2', ['font/woff2','../../src/assets/fonts/pretendard/PretendardVariable.woff2']],
    ['/logo.png', ['image/png','../../public/assets/estimate/cheongyeon-logo.png']],
  ]);
  return async (req,res) => {
    if(!/^(localhost|127\.0\.0\.1):\d{1,5}$/.test(req.headers.host||'')||
      !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||
      (req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return res.writeHead(403).end();
    if(req.method!=='GET'&&req.method!=='HEAD')return res.writeHead(405).end();
    const item=assets.get(req.url);
    if(!item)return res.writeHead(404).end();
    res.setHeader('Content-Security-Policy',policy.replace("frame-ancestors 'none'","frame-ancestors 'self'"));
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Permissions-Policy','microphone=(self), camera=(), geolocation=()');
    try{
      let value;
      if(!item[1])value=await (pending??=build(settings,true));
      else {
        value=fs.readFileSync(path.join(__dirname,item[1]));
        if(req.url==='/')value=value.toString().replace('"/app.js"','"./app.js"').replace('"/view.css"','"./view.css"');
        if(req.url==='/view.css')value=value.toString().replace('url(/font.woff2)','url(./font.woff2)');
      }
      res.writeHead(200,{'Content-Type':item[0]}).end(value);
    }catch{pending=null;res.writeHead(503).end();}
  };
}
module.exports = { build, createServer, embeddedDesk };
