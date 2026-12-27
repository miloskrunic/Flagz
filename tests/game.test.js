import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, submitAnswer, skipFlag, nextFlag, tickGame, finishGame } from '../src/lib/game.js';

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

test('unlimited practice never exhausts and skipping is not a correct answer', () => {
  let game = createGame(deck, { livesPerFlag: 0 }, 0);
  for (const code of ['fr', 'de', 'us', 'gb']) game = submitAnswer(game, code, 1);
  assert.equal(game.attemptsLeft, null);
  assert.equal(game.phase, 'playing');
  assert.equal(game.remainingSeconds, null);
  const skipped = skipFlag(game, 2);
  assert.equal(skipped.results[0].status, 'skipped');
  assert.equal(skipped.results[0].attempts, 4);
  assert.equal(skipped.score, 0);
  assert.equal(skipped.guesses, 4);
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
