const { expo } = require('../app.json');
const manifest = require('../package.json');
const lock = require('../package-lock.json');

const version = expo.version;
const androidBuild = expo.android?.versionCode;
const iosBuild = expo.ios?.buildNumber;

if (
  typeof version !== 'string' ||
  !/^\d+\.\d+\.\d+$/.test(version) ||
  manifest.version !== version ||
  lock.version !== version ||
  lock.packages?.['']?.version !== version ||
  !Number.isSafeInteger(androidBuild) ||
  androidBuild < 1 ||
  String(androidBuild) !== iosBuild
) {
  console.error('App, package and lockfile versions or native build numbers do not match.');
  process.exit(1);
}

console.log(`DhanDiary ${version} (build ${androidBuild}) verified.`);
