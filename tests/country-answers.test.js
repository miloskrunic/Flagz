import test from 'node:test';
import assert from 'node:assert/strict';
import { countries } from '../src/data/countries.js';
import { findExactCountry, suggestCountries } from '../src/lib/answers.js';

test('the full 197-country dictionary recognizes every published name and alias unambiguously', () => {
  assert.equal(countries.length, 197);
  assert.equal(new Set(countries.map((country) => country.code)).size, 197);
  for (const country of countries) {
    for (const name of [country.name, ...country.aliases]) {
      assert.equal(findExactCountry(name, countries)?.code, country.code, `${country.name}: ${name}`);
    }
  }
});

test('common and former English country names are accepted against the real dictionary', () => {
  for (const [name, code] of [
    ['Burma', 'mm'], ['Myanmar', 'mm'], ['Czech', 'cz'], ['Czech Republic', 'cz'],
    ['Czechia', 'cz'], ['Turkey', 'tr'], ['Türkiye', 'tr'], ['Swaziland', 'sz'],
    ['Eswatini', 'sz'], ['East Timor', 'tl'], ['Timor Leste', 'tl'],
    ['Ivory Coast', 'ci'], ["Cote d'Ivoire", 'ci'], ['Србија', 'rs'],
  ]) assert.equal(findExactCountry(name, countries)?.code, code, name);
});

test('requested spelling help ranks the intended country first among all 197 countries', () => {
  for (const [input, code] of [
    ['kyrgisztan', 'kg'], ['kyrgyztan', 'kg'], ['taijkistan', 'tj'], ['lichtenstein', 'li'],
  ]) {
    assert.equal(findExactCountry(input, countries), null, input);
    assert.equal(suggestCountries(input, countries)[0]?.country.code, code, input);
  }
});
