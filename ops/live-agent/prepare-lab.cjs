// Adapt the existing local emulator host without editing its source or seeding any data.
const fs = require('node:fs');
const path = require('node:path');
function labHost(source) {
  const allowed = "['http://localhost:3000','http://127.0.0.1:3000']";
  if (source.split(allowed).length !== 2 || !source.includes("app.listen(5001,'127.0.0.1'") ||
      !source.includes("projectId='cy-erp-staging-9c1e4'") || !source.includes('verifyIdToken') ||
      !source.includes("FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080'") || !source.includes("FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099'"))
    throw Error('기존 가상 API 구성과 달라 복사하지 않았습니다.');
  return source.replace(allowed, "['http://localhost:3018','http://127.0.0.1:3018']");
}
if (require.main === module) {
  const folder = path.resolve(process.argv[2], '.firebase');
  const output = path.join(folder, 'api-3018.cjs');
  const content = labHost(fs.readFileSync(path.join(folder, 'api.cjs'), 'utf8'));
  if (!fs.existsSync(output)) fs.writeFileSync(output, content, { flag: 'wx' });
  else if (fs.readFileSync(output, 'utf8') !== content) throw Error('다른 API 사본이 있어 덮어쓰지 않았습니다.');
  console.log(output);
}
module.exports = { labHost };
