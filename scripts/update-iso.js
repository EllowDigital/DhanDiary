// Manual dataset refresh. Review the generated diff before releasing any change of scale.
const fs = require('node:fs');
const path = require('node:path');
const sources = {
  iso4217:
    'https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml',
  regions: 'https://unpkg.com/i18n-iso-countries@7.14.0/langs/en.json',
  cldr: 'https://unpkg.com/cldr-core@49.0.0/supplemental/currencyData.json',
};
async function read(url) {
  const result = await fetch(url);
  if (!result.ok) throw new Error('Reference data unavailable');
  return result.text();
}
async function generate() {
  const [xml, names, mappings] = await Promise.all(Object.values(sources).map(read));
  const published = xml.match(/Pblshd="([0-9-]+)"/)?.[1];
  const codes = new Map();
  for (const [row] of xml.matchAll(/<CcyNtry>[\s\S]*?<\/CcyNtry>/g)) {
    const code = row.match(/<Ccy>([A-Z]{3})<\/Ccy>/)?.[1];
    if (!code) continue;
    const name = row.match(/<CcyNm[^>]*>([^<]+)<\/CcyNm>/)?.[1]?.replaceAll('&amp;', '&');
    const digits = row.match(/<CcyMnrUnts>([^<]+)<\/CcyMnrUnts>/)?.[1];
    if (!name || !/^(?:[0-4]|N.A.)$/.test(digits)) throw new Error('Unexpected ISO record ' + code);
    codes.set(code, { code, name, scale: digits === 'N.A.' ? null : Number(digits) });
  }
  const regions = JSON.parse(mappings).supplemental.currencyData.region;
  const countries = Object.entries(JSON.parse(names).countries)
    .filter(([code]) => code !== 'XK')
    .map(([code, label]) => {
      const name = Array.isArray(label) ? label[0] : label;
      const currency =
        (regions[code] || [])
          .flatMap((item) => Object.entries(item))
          .find(
            ([key, activity]) =>
              codes.get(key)?.scale != null &&
              activity._tender !== 'false' &&
              (!activity._from || activity._from <= published) &&
              (!activity._to || activity._to >= published)
          )?.[0] ?? null;
      return { code, name, currency };
    });
  const currencies = [...codes.values()].sort((a, b) => a.code.localeCompare(b.code));
  if (!published || countries.length !== 249 || currencies.length < 160)
    throw new Error('Incomplete datasets');
  fs.writeFileSync(
    path.resolve(__dirname, '../src/constants/iso.json'),
    JSON.stringify({ published, sources, currencies, countries }, null, 2) + '\n'
  );
  console.log(
    published,
    countries.length,
    currencies.length,
    currencies.filter((r) => r.scale !== null).length,
    countries.filter((r) => !r.currency).map((r) => r.code)
  );
}
generate().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
