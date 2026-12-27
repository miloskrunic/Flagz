import test from 'node:test';
import assert from 'node:assert/strict';
import { countries } from '../src/data/countries.js';
import { createGame, finishGame, nextFlag, submitAnswer } from '../src/lib/game.js';
import { groupResults, renderResultGroups } from '../src/lib/results.js';

const smallDeck = [
  { code: 'rs', name: 'Serbia' },
  { code: 'jp', name: 'Japan' },
  { code: 'fr', name: 'France' },
  { code: 'de', name: 'Germany' },
  { code: 'it', name: 'Italy' },
];
const flagUrl = (code) => `./flags/${code}.svg`;

test('results list every non-correct flag before correct flags, sorted within each group', () => {
  const results = [
    { countryCode: 'rs', status: 'correct' },
    { countryCode: 'jp', status: 'skipped' },
    { countryCode: 'fr', status: 'exhausted' },
    { countryCode: 'de', status: 'timeout' },
    { countryCode: 'it', status: 'unattempted' },
  ];
  const grouped = groupResults(results, smallDeck);
  assert.deepEqual(grouped.missed.map(({ country }) => country.name), ['France', 'Germany', 'Italy', 'Japan']);
  assert.deepEqual(grouped.correct.map(({ country }) => country.name), ['Serbia']);

  const html = renderResultGroups(results, smallDeck, flagUrl);
  assert(html.indexOf('result-section-missed') < html.indexOf('result-section-correct'));
  assert(html.indexOf('data-country="jp"') < html.indexOf('data-country="rs"'));
  assert.equal((html.match(/<figure /g) || []).length, 5);
  for (const status of ['Out of lives', 'Skipped', 'Time ran out', 'Not answered', 'Correct']) {
    assert(html.includes(status));
  }
  assert(!html.includes('<details'));
});

test('giving up includes all 197 flags, including the current and unseen flags', () => {
  let game = createGame(countries, {}, 0);
  game = submitAnswer(game, countries[0].code, 1);
  game = nextFlag(game, 2);
  game = finishGame(game, 'stopped', 3);
  const grouped = groupResults(game.results, countries);
  assert.equal(grouped.correct.length, 1);
  assert.equal(grouped.missed.length, 196);
  assert.equal(grouped.missed.filter(({ result }) => result.status === 'unattempted').length, 196);
  const html = renderResultGroups(game.results, countries, flagUrl);
  assert.equal((html.match(/<figure /g) || []).length, 197);
});

test('empty groups remain visible with helpful text for no-correct and perfect rounds', () => {
  const allMissed = renderResultGroups([{ countryCode: 'rs', status: 'unattempted' }], smallDeck, flagUrl);
  assert(allMissed.includes('Flags you got right'));
  assert(allMissed.includes('No correct flags this time.'));
  const perfect = renderResultGroups([{ countryCode: 'rs', status: 'correct' }], smallDeck, flagUrl);
  assert(perfect.includes('Flags to revisit'));
  assert(perfect.includes('No flags to revisit in this round.'));
  assert.equal((renderResultGroups([], smallDeck, flagUrl).match(/class="result-empty"/g) || []).length, 2);
});

test('duplicate results show a country once with its latest status and ignore unknown codes', () => {
  const results = [
    { countryCode: 'rs', status: 'unattempted' },
    { countryCode: 'rs', status: 'correct' },
    { countryCode: 'zz', status: 'correct' },
  ];
  const grouped = groupResults(results, smallDeck);
  assert.equal(grouped.correct.length, 1);
  assert.equal(grouped.missed.length, 0);
  assert.equal((renderResultGroups(results, smallDeck, flagUrl).match(/<figure /g) || []).length, 1);
});

test('country names, codes and image URLs are escaped in text and attributes', () => {
  const code = 'x"';
  const unsafeCountries = [{ code, name: '<img src=x onerror="alert(1)"> & \'place\'' }];
  const html = renderResultGroups([{ countryCode: code, status: 'skipped' }], unsafeCountries,
    () => './flag.svg" onerror="alert(1)');
  assert(html.includes('&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;place&#39;'));
  assert(html.includes('data-country="x&quot;"'));
  assert(html.includes('src="./flag.svg&quot; onerror=&quot;alert(1)"'));
  assert(!html.includes('src="./flag.svg" onerror="'));
  assert(!html.includes('<img src=x'));
});
