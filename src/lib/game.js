const defaultSettings = { mode: 'practice', livesPerFlag: 3, durationSeconds: 900 };

function secondsLeft(game, now) {
  return game.deadline === null ? null : Math.max(0, Math.ceil((game.deadline - now) / 1000));
}

function resultFor(game, status) {
  const countryCode = game.deck[game.index]?.code;
  return { countryCode, status, attempts: game.guessedCodes.length,
    wrongGuesses: game.guessedCodes.filter((code) => code !== countryCode) };
}

export function createGame(deck, settings = {}, now = Date.now()) {
  const resolvedSettings = { ...defaultSettings, ...settings };
  resolvedSettings.mode = resolvedSettings.mode === 'timed' ? 'timed' : 'practice';
  if (!Number.isInteger(resolvedSettings.livesPerFlag) || resolvedSettings.livesPerFlag < 0) {
    throw new RangeError('livesPerFlag must be a nonnegative integer.');
  }
  if (!Number.isFinite(resolvedSettings.durationSeconds) || resolvedSettings.durationSeconds <= 0) {
    throw new RangeError('durationSeconds must be positive.');
  }
  return {
    deck: [...deck], settings: resolvedSettings, index: 0, phase: deck.length ? 'playing' : 'finished',
    score: 0, guesses: 0, mistakes: 0,
    attemptsLeft: resolvedSettings.livesPerFlag === 0 ? null : resolvedSettings.livesPerFlag,
    guessedCodes: [], results: [], feedback: null, startedAt: now,
    deadline: resolvedSettings.mode === 'timed' ? now + resolvedSettings.durationSeconds * 1000 : null,
    remainingSeconds: resolvedSettings.mode === 'timed' ? Math.ceil(resolvedSettings.durationSeconds) : null,
    finishedAt: deck.length ? null : now, finishReason: deck.length ? null : 'completed',
  };
}

/** Finish records every unresolved flag, preserving the attempts on the current flag. */
export function finishGame(game, reason = 'stopped', now = Date.now()) {
  if (game.phase === 'finished') return { ...game };
  const results = [...game.results];
  const recorded = new Set(results.map((result) => result.countryCode));
  for (let index = game.index; index < game.deck.length; index += 1) {
    const countryCode = game.deck[index].code;
    if (recorded.has(countryCode)) continue;
    const isCurrent = index === game.index && game.phase === 'playing';
    results.push(isCurrent ? resultFor(game, reason === 'timeout' ? 'timeout' : 'unattempted')
      : { countryCode, status: 'unattempted', attempts: 0, wrongGuesses: [] });
  }
  const allResolved = game.results.length === game.deck.length;
  return { ...game, phase: 'finished', results, remainingSeconds: secondsLeft(game, now),
    finishedAt: now, finishReason: allResolved ? 'completed' : reason };
}

export function tickGame(game, now = Date.now()) {
  if (game.phase === 'finished') return { ...game };
  if (game.deadline !== null && now >= game.deadline) return finishGame(game, 'timeout', now);
  return { ...game, remainingSeconds: secondsLeft(game, now) };
}

export function submitAnswer(game, countryCode, now = Date.now()) {
  const updated = tickGame(game, now);
  const answerCode = String(countryCode ?? '').trim().toLowerCase();
  if (updated.phase !== 'playing' || !/^[a-z]{2}$/.test(answerCode)) return updated;
  const currentCode = updated.deck[updated.index].code;
  if (updated.guessedCodes.includes(answerCode)) {
    return { ...updated, feedback: { kind: 'duplicate', countryCode: currentCode, answerCode } };
  }
  const correct = answerCode === currentCode;
  const guessedCodes = [...updated.guessedCodes, answerCode];
  const attemptsLeft = correct || updated.attemptsLeft === null ? updated.attemptsLeft : updated.attemptsLeft - 1;
  const exhausted = !correct && attemptsLeft === 0;
  const answered = { ...updated, phase: correct || exhausted ? 'feedback' : 'playing',
    score: updated.score + Number(correct), guesses: updated.guesses + 1,
    mistakes: updated.mistakes + Number(!correct), attemptsLeft, guessedCodes,
    feedback: { kind: correct ? 'correct' : exhausted ? 'exhausted' : 'wrong',
      countryCode: currentCode, answerCode } };
  return correct || exhausted
    ? { ...answered, results: [...updated.results, resultFor(answered, correct ? 'correct' : 'exhausted')] }
    : answered;
}

export function skipFlag(game, now = Date.now()) {
  const updated = tickGame(game, now);
  if (updated.phase !== 'playing') return updated;
  return { ...updated, phase: 'feedback', results: [...updated.results, resultFor(updated, 'skipped')],
    feedback: { kind: 'skipped', countryCode: updated.deck[updated.index].code, answerCode: null } };
}

export function nextFlag(game, now = Date.now()) {
  const updated = tickGame(game, now);
  if (updated.phase !== 'feedback') return updated;
  if (updated.index + 1 >= updated.deck.length) return finishGame(updated, 'completed', now);
  return { ...updated, index: updated.index + 1, phase: 'playing',
    attemptsLeft: updated.settings.livesPerFlag === 0 ? null : updated.settings.livesPerFlag,
    guessedCodes: [], feedback: null };
}
