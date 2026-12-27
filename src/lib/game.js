const defaultSettings = { mode: 'practice', livesPerFlag: 3, durationSeconds: 900 };

function secondsLeft(game, now) {
  return game.deadline === null ? null : Math.max(0, Math.ceil((game.deadline - now) / 1000));
}

function resultFor(game, code, status) {
  const state = game.flagStates[code];
  return {
    countryCode: code, status, attempts: state.guessedCodes.length,
    wrongGuesses: state.guessedCodes.filter((guess) => guess !== code),
  };
}

function selectFlag(game, code, history = game.history, historyIndex = game.historyIndex) {
  const state = game.flagStates[code];
  return {
    ...game, index: game.deck.findIndex((country) => country.code === code),
    history, historyIndex, phase: state.status === 'pending' ? 'playing' : 'feedback',
    attemptsLeft: state.attemptsLeft, guessedCodes: [...state.guessedCodes], feedback: state.feedback,
  };
}

function updateCurrentFlag(game, patch) {
  const code = game.deck[game.index].code;
  const flagStates = { ...game.flagStates, [code]: { ...game.flagStates[code], ...patch } };
  return selectFlag({ ...game, flagStates }, code);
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
  const attemptsLeft = resolvedSettings.livesPerFlag === 0 ? null : resolvedSettings.livesPerFlag;
  return {
    deck: [...deck], settings: resolvedSettings, index: 0, phase: deck.length ? 'playing' : 'finished',
    score: 0, guesses: 0, mistakes: 0, attemptsLeft, guessedCodes: [], results: [], feedback: null,
    flagStates: Object.fromEntries(deck.map(({ code }) => [code, {
      status: 'pending', attemptsLeft, guessedCodes: [], feedback: null,
    }])),
    pendingQueue: deck.map(({ code }) => code), deferredCodes: [],
    history: deck.length ? [deck[0].code] : [], historyIndex: deck.length ? 0 : -1,
    startedAt: now, deadline: resolvedSettings.mode === 'timed' ? now + resolvedSettings.durationSeconds * 1000 : null,
    remainingSeconds: resolvedSettings.mode === 'timed' ? Math.ceil(resolvedSettings.durationSeconds) : null,
    finishedAt: deck.length ? null : now, finishReason: deck.length ? null : 'completed',
  };
}

/** Finish every unresolved flag, including deferred flags and flags ahead of history. */
export function finishGame(game, reason = 'stopped', now = Date.now()) {
  if (game.phase === 'finished') return { ...game };
  const results = [...game.results];
  const recorded = new Set(results.map((result) => result.countryCode));
  const currentCode = game.deck[game.index]?.code;
  for (const { code } of game.deck) {
    if (recorded.has(code)) continue;
    const status = reason === 'timeout' && game.phase === 'playing' && code === currentCode
      ? 'timeout' : game.deferredCodes.includes(code) ? 'skipped' : 'unattempted';
    results.push(resultFor(game, code, status));
  }
  return {
    ...game, phase: 'finished', results, remainingSeconds: secondsLeft(game, now),
    finishedAt: now, finishReason: game.pendingQueue.length === 0 ? 'completed' : reason,
  };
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
    return updateCurrentFlag(updated, {
      feedback: { kind: 'duplicate', countryCode: currentCode, answerCode },
    });
  }
  const correct = answerCode === currentCode;
  const guessedCodes = [...updated.guessedCodes, answerCode];
  const attemptsLeft = correct || updated.attemptsLeft === null ? updated.attemptsLeft : updated.attemptsLeft - 1;
  const exhausted = !correct && attemptsLeft === 0;
  const answered = updateCurrentFlag({
    ...updated, score: updated.score + Number(correct), guesses: updated.guesses + 1,
    mistakes: updated.mistakes + Number(!correct),
  }, {
    status: correct ? 'correct' : exhausted ? 'exhausted' : 'pending',
    attemptsLeft, guessedCodes,
    feedback: { kind: correct ? 'correct' : exhausted ? 'exhausted' : 'wrong', countryCode: currentCode, answerCode },
  });
  if (!correct && !exhausted) return answered;
  return {
    ...answered,
    results: [...updated.results, resultFor(answered, currentCode, correct ? 'correct' : 'exhausted')],
    pendingQueue: updated.pendingQueue.filter((code) => code !== currentCode),
    deferredCodes: updated.deferredCodes.filter((code) => code !== currentCode),
  };
}

/** A skip is a deferral, not an answer. Preserve lives and append it to the queue. */
export function skipFlag(game, now = Date.now()) {
  const updated = tickGame(game, now);
  if (updated.phase !== 'playing' || updated.pendingQueue.length <= 1) return updated;
  const currentCode = updated.deck[updated.index].code;
  const pendingQueue = [...updated.pendingQueue.filter((code) => code !== currentCode), currentCode];
  const deferredCodes = updated.deferredCodes.includes(currentCode)
    ? updated.deferredCodes : [...updated.deferredCodes, currentCode];
  const nextCode = pendingQueue[0];
  const history = [...updated.history.slice(0, updated.historyIndex + 1), nextCode];
  return selectFlag({ ...updated, pendingQueue, deferredCodes }, nextCode, history, history.length - 1);
}

export function previousFlag(game, now = Date.now()) {
  const updated = tickGame(game, now);
  if (updated.phase === 'finished' || updated.historyIndex <= 0) return updated;
  const historyIndex = updated.historyIndex - 1;
  return selectFlag(updated, updated.history[historyIndex], updated.history, historyIndex);
}

/** Forward follows visited history first, then advances through unresolved flags. */
export function nextFlag(game, now = Date.now()) {
  const updated = tickGame(game, now);
  if (updated.phase === 'finished') return updated;
  if (updated.pendingQueue.length === 0) return finishGame(updated, 'completed', now);
  if (updated.historyIndex < updated.history.length - 1) {
    const historyIndex = updated.historyIndex + 1;
    return selectFlag(updated, updated.history[historyIndex], updated.history, historyIndex);
  }
  if (updated.phase !== 'feedback') return updated;
  const nextCode = updated.pendingQueue[0];
  const history = [...updated.history, nextCode];
  return selectFlag(updated, nextCode, history, history.length - 1);
}