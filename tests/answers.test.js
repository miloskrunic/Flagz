import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAnswer, findExactCountry, suggestCountries } from '../src/lib/answers.js';

const countries = [
  { code: 'kg', name: 'Kyrgyzstan', aliases: ['Kirgistan', 'Kirgizija'] },
  { code: 'tj', name: 'Tajikistan', aliases: ['Tadjikistan', 'Tadžikistan'] },
  { code: 'li', name: 'Liechtenstein', aliases: ['Lihtenštajn'] },
  { code: 'cz', name: 'Czechia', aliases: ['Czech Republic', 'Czech', 'Češka'] },
  { code: 'mm', name: 'Myanmar', aliases: ['Burma'] },
  { code: 'tr', name: 'Türkiye', aliases: ['Turkey', 'Turska'] },
  { code: 'ci', name: 'Côte d’Ivoire', aliases: ['Ivory Coast', 'Obala Slonovače'] },
  { code: 'st', name: 'São Tomé and Príncipe', aliases: [] },
  { code: 'cd', name: 'Democratic Republic of the Congo', aliases: ['DR Congo', 'Congo'] },
  { code: 'cg', name: 'Republic of the Congo', aliases: ['Congo-Brazzaville', 'Congo'] },
  { code: 'rs', name: 'Serbia', aliases: ['Srbija'] },
];

test('normalization handles accents, punctuation, case and Serbian Cyrillic', () => {
  assert.equal(normalizeAnswer('  CÔTE D’IVOIRE '), 'cotedivoire');
  assert.equal(normalizeAnswer('Србија'), 'srbija');
  assert.equal(normalizeAnswer('Таџикистан'), 'tadzikistan');
  assert.equal(normalizeAnswer('São Tomé & Príncipe'), 'saotomeandprincipe');
  assert.equal(normalizeAnswer(null), '');
});

test('full canonical names and accepted aliases match exactly; ambiguous aliases do not', () => {
  for (const [answer, code] of [
    ['BURMA', 'mm'], ['Czech', 'cz'], ['Czech Republic', 'cz'], ['Turkey', 'tr'],
    ['Turkiye', 'tr'], ['Ivory Coast', 'ci'], ['cote d ivoire', 'ci'], ['Србија', 'rs'],
  ]) assert.equal(findExactCountry(answer, countries)?.code, code, answer);
  assert.equal(findExactCountry('Congo', countries), null);
  assert.equal(findExactCountry('Congo Brazzaville', countries)?.code, 'cg');
  assert.equal(findExactCountry('Kyrgisztan', countries), null);
  assert.equal(findExactCountry('', countries), null);
});

test('difficult spelling produces suggestions without automatic acceptance', () => {
  for (const [answer, code] of [
    ['kyrgisztan', 'kg'], ['kyrgyztan', 'kg'], ['taijkistan', 'tj'],
    ['lichtenstein', 'li'], ['czech', 'cz'],
  ]) assert.equal(suggestCountries(answer, countries)[0]?.country.code, code, answer);
});

test('suggestions use the whole dictionary and reject short or unrelated input', () => {
  assert.deepEqual(suggestCountries('k', countries), []);
  assert.deepEqual(suggestCountries('qwertyasdf', countries), []);
  assert.equal(suggestCountries('czech', countries).filter((entry) => entry.country.code === 'cz').length, 1);
  assert.ok(suggestCountries('congo', countries).some((entry) => entry.country.code === 'cg'));
  assert.ok(suggestCountries('congo', countries).some((entry) => entry.country.code === 'cd'));
  assert.equal(suggestCountries('czech', countries, 1).length, 1);
});
