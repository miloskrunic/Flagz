import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { countries } from '../src/data/countries.js';
import { findExactCountry, normalizeAnswer, suggestCountries } from '../src/lib/answers.js';

const flagsDirectory = new URL('../public/flags/', import.meta.url);

test('quiz contains 197 distinct countries, including the four additions to the UN member set', () => {
  assert.equal(countries.length, 197);
  assert.equal(new Set(countries.map(({ code }) => code)).size, 197);
  for (const country of countries) {
    // XK is the deliberately used, non-ISO Kosovo code; all filenames use two letters.
    assert.match(country.code, /^[a-z]{2}$/, country.name);
    assert.ok(country.name.trim(), country.code);
    assert.ok(Array.isArray(country.aliases), country.name);
  }
  const codes = new Set(countries.map(({ code }) => code));
  for (const code of ['va', 'ps', 'xk', 'tw']) assert.ok(codes.has(code), code);
  for (const code of ['eh', 'hk', 'pr', 'gb-sct']) assert.ok(!codes.has(code), code);
});

test('every country has a standalone local SVG and no extra flags enter the shipped set', () => {
  const expected = countries.map(({ code }) => `${code}.svg`).sort();
  const actual = readdirSync(flagsDirectory).filter((name) => name.endsWith('.svg')).sort();
  assert.deepEqual(actual, expected);
  for (const filename of actual) {
    const svg = readFileSync(new URL(filename, flagsDirectory), 'utf8');
    assert.match(svg, /<svg\b/, filename);
    assert.doesNotMatch(svg, /<script\b|<foreignObject\b|\son\w+=|(?:href|src)=["']https?:/i,
      `${filename} must remain self-contained and passive`);
  }
});

test('square flags and Nepal retain their natural aspect ratios', () => {
  const ratio = (code) => {
    const svg = readFileSync(new URL(`${code}.svg`, flagsDirectory), 'utf8');
    const viewBox = svg.match(/viewBox=["']([^"']+)["']/)?.[1].split(/[\s,]+/).map(Number);
    assert.equal(viewBox?.length, 4, `${code}: a scalable natural viewBox is required`);
    assert.ok(viewBox[2] > 0 && viewBox[3] > 0, code);
    return viewBox[2] / viewBox[3];
  };
  assert.equal(ratio('ch'), 1, 'Switzerland is square');
  assert.equal(ratio('va'), 1, 'Vatican City is square');
  assert.ok(ratio('np') < 1, 'Nepal must retain its tall double-pennant canvas');
});

test('every canonical name and alias resolves back to its own country', () => {
  for (const country of countries) {
    for (const name of [country.name, ...country.aliases]) {
      assert.ok(normalizeAnswer(name), `${country.code}: empty normalized name`);
      assert.equal(findExactCountry(name, countries)?.code, country.code,
        `${name} must resolve to ${country.code}; check normalized alias collisions`);
    }
  }
});

test('common, former, abbreviated, and Serbian country names are accepted in the real dictionary', () => {
  for (const [code, names] of [
    ['mm', ['Myanmar', 'Burma', 'Mijanmar', 'Мијанмар']],
    ['cz', ['Czechia', 'Czech Republic', 'Czech', 'Češka', 'Чешка']],
    ['ci', ["Côte d'Ivoire", 'Cote d Ivoire', 'Ivory Coast', 'Obala Slonovače']],
    ['cv', ['Cabo Verde', 'Cape Verde']],
    ['sz', ['Eswatini', 'Swaziland']],
    ['tl', ['Timor-Leste', 'East Timor']],
    ['tr', ['Turkey', 'Türkiye', 'Turkiye']],
    ['us', ['United States', 'United States of America', 'USA', 'U.S.A.']],
    ['gb', ['United Kingdom', 'UK', 'Great Britain']],
    ['ae', ['United Arab Emirates', 'U.A.E.']],
    ['cd', ['DRC', 'DR Congo', 'Congo-Kinshasa', 'Zaire']],
    ['cg', ['Republic of Congo', 'Congo-Brazzaville']],
    ['st', ['São Tomé & Príncipe', 'Sao Tome and Principe']],
    ['rs', ['Serbia', 'Srbija', 'Србија']],
  ]) {
    for (const name of names) assert.equal(findExactCountry(name, countries)?.code, code, name);
  }
});

test('ambiguous Congo remains unresolved and suggests both countries', () => {
  assert.equal(findExactCountry('Congo', countries), null);
  const suggestions = suggestCountries('Congo', countries).map(({ country }) => country.code);
  assert.ok(suggestions.includes('cd'), 'DR Congo should be offered');
  assert.ok(suggestions.includes('cg'), 'Republic of the Congo should be offered');
});

test('the requested difficult spellings rank the intended country first in all 197 countries', () => {
  for (const [input, code] of [
    ['kyrgisztan', 'kg'],
    ['kyrgyztan', 'kg'],
    ['czech', 'cz'],
    ['tajikistan', 'tj'],
    ['taijkistan', 'tj'],
    ['liechtenstein', 'li'],
    ['lichtenstein', 'li'],
  ]) assert.equal(suggestCountries(input, countries)[0]?.country.code, code, input);
  assert.equal(findExactCountry('kyrgisztan', countries), null, 'a suggestion is not a submitted guess');
});
