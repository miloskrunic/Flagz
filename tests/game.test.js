import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, submitAnswer, skipFlag, nextFlag, previousFlag, tickGame, finishGame } from '../src/lib/game.js';

const deck = [{ code: 'rs', name: 'Serbia' }, { code: 'jp', name: 'Japan' }];

test('wrong confirmed answers spend a life; duplicates and empty answers spend none', () => {
  const initial = createGame(deck, { livesPerFlag: 2 }, 0);
  const wrong = submitAnswer(initial, 'fr', 1);
  assert.equal(wrong.attemptsLeft, 1);
  assert.equal(wrong.mistakes, 1);
  assert.equal(wrong.phase, 'playing');
  assert.equal(initial.attemptsLeft, 2);
  assert.deepEqual(initial.guessedCodes, []);
  const duplicate = submitAnswer(wrong, 'fr', 2);
  assert.equal(duplicate.feedback.kind, 'duplicate');
  assert.equal(duplicate.attemptsLeft, 1);
  assert.equal(duplicate.guesses, 1);
  assert.equal(submitAnswer(duplicate, '', 3).guesses, 1);
  assert.equal(submitAnswer(duplicate, 'unknown', 3).guesses, 1);
});

test('exhaustion locks the flag and lives reset only on the next flag', () => {
  let game = createGame(deck, { livesPerFlag: 1 }, 0);
  game = submitAnswer(game, 'fr', 1);
  assert.equal(game.phase, 'feedback');
  assert.equal(game.attemptsLeft, 0);
  assert.equal(game.results[0].status, 'exhausted');
  assert.equal(submitAnswer(game, 'rs', 2).score, 0);
  game = nextFlag(game, 3);
  assert.equal(game.index, 1);
  assert.equal(game.attemptsLeft, 1);
  assert.deepEqual(game.guessedCodes, []);
  game = submitAnswer(game, 'jp', 4);
  assert.equal(game.score, 1);
  assert.equal(game.phase, 'feedback');
  game = nextFlag(game, 5);
  assert.equal(game.phase, 'finished');
  assert.equal(game.finishReason, 'completed');
  assert.deepEqual(game.results.map((result) => result.status), ['exhausted', 'correct']);
});

test('unlimited practice preserves guesses while skipping defers without resolving a flag', () => {
  let game = createGame(deck, { livesPerFlag: 0 }, 0);
  for (const code of ['fr', 'de', 'us', 'gb']) game = submitAnswer(game, code, 1);
  assert.equal(game.attemptsLeft, null);
  assert.equal(game.phase, 'playing');
  assert.equal(game.remainingSeconds, null);
  const skipped = skipFlag(game, 2);
  assert.equal(skipped.phase, 'playing');
  assert.equal(skipped.index, 1);
  assert.equal(skipped.results.length, 0);
  assert.deepEqual(skipped.pendingQueue, ['jp', 'rs']);
  assert.equal(skipped.flagStates.rs.guessedCodes.length, 4);
  assert.equal(skipped.score, 0);
  assert.equal(skipped.guesses, 4);
});

const fourFlags = [...deck, { code: 'fr', name: 'France' }, { code: 'de', name: 'Germany' }];
const solve = (game, now = 1) => nextFlag(submitAnswer(game, game.deck[game.index].code, now), now + 1);

test('multiple skipped flags return after untouched flags, retaining lives and guesses', () => {
  const initial = createGame(fourFlags, { livesPerFlag: 2 }, 0);
  let game = submitAnswer(initial, 'us', 1);
  game = skipFlag(game, 2);
  assert.equal(game.deck[game.index].code, 'jp');
  assert.equal(game.feedback, null);
  game = skipFlag(game, 3);
  assert.deepEqual(game.pendingQueue, ['fr', 'de', 'rs', 'jp']);
  assert.deepEqual(game.deferredCodes, ['rs', 'jp']);
  assert.equal(game.score, 0);
  game = solve(game, 4);
  assert.equal(game.deck[game.index].code, 'de');
  game = solve(game, 6);
  assert.equal(game.deck[game.index].code, 'rs');
  assert.equal(game.attemptsLeft, 1);
  assert.deepEqual(game.guessedCodes, ['us']);
  game = solve(game, 8);
  assert.equal(game.deck[game.index].code, 'jp');
  game = solve(game, 10);
  assert.equal(game.phase, 'finished');
  assert.equal(game.score, 4);
  assert.equal(new Set(game.results.map(result => result.countryCode)).size, 4);
  assert.deepEqual(game.deferredCodes, []);
  assert.deepEqual(initial.pendingQueue, ['rs', 'jp', 'fr', 'de']);
  assert.deepEqual(initial.flagStates.rs.guessedCodes, []);
});

test('history preserves attempts, duplicates, and read-only resolved flags', () => {
  let game = solve(createGame(fourFlags, { livesPerFlag: 3 }, 0));
  game = previousFlag(game, 3);
  assert.equal(game.phase, 'feedback');
  assert.equal(game.deck[game.index].code, 'rs');
  assert.equal(submitAnswer(game, 'rs', 4).score, 1);
  assert.equal(submitAnswer(game, 'fr', 4).results.length, 1);
  game = nextFlag(game, 5);
  game = submitAnswer(game, 'us', 6);
  game = skipFlag(game, 7);
  game = previousFlag(game, 8);
  assert.equal(game.deck[game.index].code, 'jp');
  assert.equal(game.attemptsLeft, 2);
  const guesses = game.guesses;
  game = submitAnswer(game, 'us', 9);
  assert.equal(game.attemptsLeft, 2);
  assert.equal(game.guesses, guesses);
  game = nextFlag(game, 10);
  assert.equal(game.deck[game.index].code, 'fr');
  assert.equal(game.attemptsLeft, 3);
});

test('skip after going back creates a new branch without losing pending flags', () => {
  let game = skipFlag(createGame(fourFlags, {}, 0), 1);
  game = skipFlag(game, 2);
  game = previousFlag(game, 3);
  assert.equal(game.deck[game.index].code, 'jp');
  game = skipFlag(game, 4);
  assert.deepEqual(game.history, ['rs', 'jp', 'fr']);
  assert.equal(game.historyIndex, 2);
  assert.deepEqual(new Set(game.pendingQueue), new Set(fourFlags.map(country => country.code)));
  assert.equal(new Set(game.pendingQueue).size, game.pendingQueue.length);
  assert.equal(game.results.length, 0);
});

test('the last pending flag cannot be skipped or silently counted as missed', () => {
  const game = createGame(deck.slice(0, 1), {}, 0);
  const skipped = skipFlag(game, 1);
  assert.equal(skipped.phase, 'playing');
  assert.deepEqual(skipped.history, ['rs']);
  assert.deepEqual(skipped.deferredCodes, []);
  assert.equal(skipped.results.length, 0);
});

test('finishing from earlier history includes deferred and unseen flags exactly once', () => {
  let game = skipFlag(createGame(fourFlags, {}, 0), 1);
  game = skipFlag(game, 2);
  game = solve(game, 3);
  game = previousFlag(game, 5);
  const finished = finishGame(game, 'stopped', 6);
  assert.equal(finished.results.length, 4);
  const records = new Map(finished.results.map(result => [result.countryCode, result.status]));
  assert.equal(records.get('rs'), 'skipped');
  assert.equal(records.get('jp'), 'skipped');
  assert.equal(records.get('fr'), 'correct');
  assert.equal(records.get('de'), 'unattempted');
  assert.equal(finished.score, 1);
});

test('timer expiry from earlier history keeps previous guesses and never extends the deadline', () => {
  let game = createGame(fourFlags, { mode: 'timed', durationSeconds: 10 }, 0);
  game = submitAnswer(game, 'us', 1);
  game = skipFlag(game, 2);
  game = solve(game, 3);
  game = previousFlag(previousFlag(game, 5), 6);
  assert.equal(game.deck[game.index].code, 'rs');
  const finished = tickGame(game, 10000);
  assert.equal(finished.deadline, 10000);
  assert.equal(finished.finishReason, 'timeout');
  assert.equal(finished.results.length, 4);
  const record = finished.results.find(result => result.countryCode === 'rs');
  assert.equal(record.status, 'timeout');
  assert.equal(record.attempts, 1);
  assert.deepEqual(record.wrongGuesses, ['us']);
});

test('resolving the last pending flag from earlier history immediately completes the round', () => {
  let game = skipFlag(createGame(deck, {}, 0), 1);
  game = solve(game, 2);
  game = previousFlag(previousFlag(game, 4), 5);
  assert.equal(game.deck[game.index].code, 'rs');
  assert.equal(game.historyIndex, 0);
  game = solve(game, 6);
  assert.equal(game.phase, 'finished');
  assert.equal(game.finishReason, 'completed');
  assert.equal(game.score, 2);
  assert.equal(game.results.length, 2);
});

test('a real deadline prevents late answers and distinguishes unseen flags', () => {
  const initial = createGame(deck, { mode: 'timed', durationSeconds: 10 }, 1000);
  assert.equal(tickGame(initial, 5400).remainingSeconds, 6);
  const expired = submitAnswer(initial, 'rs', 11000);
  assert.equal(expired.phase, 'finished');
  assert.equal(expired.finishReason, 'timeout');
  assert.equal(expired.score, 0);
  assert.equal(expired.remainingSeconds, 0);
  assert.deepEqual(expired.results.map((result) => result.status), ['timeout', 'unattempted']);
});

test('the timer runs during feedback and does not duplicate a resolved flag', () => {
  const game = submitAnswer(createGame(deck, { mode: 'timed', durationSeconds: 10 }, 0), 'rs', 1);
  const expired = tickGame(game, 10001);
  assert.equal(expired.finishReason, 'timeout');
  assert.equal(expired.score, 1);
  assert.deepEqual(expired.results.map((result) => result.status), ['correct', 'unattempted']);
});

test('the final answer remains completed if its feedback reaches the deadline', () => {
  const game = submitAnswer(createGame(deck.slice(0, 1), { mode: 'timed', durationSeconds: 10 }, 0), 'rs', 9999);
  const finished = tickGame(game, 10000);
  assert.equal(finished.finishReason, 'completed');
  assert.equal(finished.score, 1);
  assert.equal(finished.results.length, 1);
});

test('manual finish preserves attempts and produces a clean retry deck', () => {
  const game = submitAnswer(createGame(deck, {}, 0), 'fr', 1);
  const finished = finishGame(game, 'stopped', 2);
  assert.equal(finished.phase, 'finished');
  assert.equal(finished.results.length, 2);
  assert.equal(finished.results[0].attempts, 1);
  assert.equal(finished.results[1].attempts, 0);
  assert.equal(finished.finishReason, 'stopped');
  const retry = createGame(deck.filter((country) => finished.results.some((result) => result.countryCode === country.code && result.status !== 'correct')), {}, 3);
  assert.equal(retry.score, 0);
  assert.equal(retry.results.length, 0);
  assert.equal(retry.deck.length, 2);
});

test('empty decks complete safely', () => {
  const game = createGame([], {}, 0);
  assert.equal(game.phase, 'finished');
  assert.equal(game.finishReason, 'completed');
  assert.equal(nextFlag(game, 1).phase, 'finished');
});
