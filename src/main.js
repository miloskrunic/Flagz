import { countries } from './data/countries.js';
import { findExactCountry, normalizeAnswer, suggestCountries } from './lib/answers.js';
import { createGame, submitAnswer, skipFlag, nextFlag, previousFlag, tickGame, finishGame } from './lib/game.js';
import { renderResultGroups } from './lib/results.js';
import { installGameViewport } from './lib/viewport.js';

const $ = (selector) => document.querySelector(selector);
const byCode = new Map(countries.map((country) => [country.code, country]));
const input = $('#country-input');
const settingsForm = $('#settings-form');
const suggestionsBox = $('#suggestions');
const flagImage = $('#flag-image');
const progress = $('.progress-track');
const feedback = $('#feedback');
const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const flagUrl = (code) => new URL(`../flags/${code}.svg`, import.meta.url).href;
// Both the source and built site keep src/ one level below the site root.
let game = null;
let suggestions = [];
let activeSuggestion = -1;
let lastDialogTrigger = null;
let lastRenderedIndex = null;
let suggestionDelay = null;
let suggestionQuery = '';
const draftAnswers = new Map();

function focusAnswer() {
  input.focus({ preventScroll: document.body.hasAttribute('data-compact-game') });
}

function applyTheme(theme, persist = false) {
  const dark = theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  $('meta[name="theme-color"]').content = dark ? '#11131c' : '#f6f7fb';
  $('#theme-toggle').setAttribute('aria-pressed', String(dark));
  $('#theme-toggle').title = `Switch to ${dark ? 'light' : 'dark'} mode`;
  $('.theme-icon').innerHTML = dark
    ? '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M20.8 13.2A9 9 0 0 1 10.8 3.1a9 9 0 1 0 10 10.1Z"/></svg>';
  if (persist) {
    try { localStorage.setItem('flagz-theme', dark ? 'dark' : 'light'); } catch { /* Theme remains usable without storage. */ }
  }
}

function readSettings() {
  const values = new FormData(settingsForm);
  return { mode: values.get('mode'), livesPerFlag: Number(values.get('lives')), durationSeconds: Number(values.get('duration')) };
}

function restoreSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem('flagz-settings') || 'null');
    if (!saved) return;
    if (['practice', 'timed'].includes(saved.mode)) settingsForm.elements.mode.value = saved.mode;
    if ([0, 1, 2, 3, 5].includes(saved.livesPerFlag)) settingsForm.elements.lives.value = String(saved.livesPerFlag);
    if ([300, 600, 900, 1200, 1800].includes(saved.durationSeconds)) settingsForm.elements.duration.value = String(saved.durationSeconds);
  } catch { /* Storage is optional; the game also works in private browsing. */ }
}

function updateSettings() {
  const settings = readSettings();
  $('#duration-field').hidden = settings.mode !== 'timed';
  const descriptions = { 0: 'No limit. Explore until it clicks.', 1: 'One guess. Make it count.', 2: 'Two guesses. Trust your instincts.', 3: 'Three guesses. Then a fresh start.', 5: 'Five guesses. A little room to explore.' };
  $('#lives-note').textContent = descriptions[settings.livesPerFlag];
  if (!game) renderStats();
  const inRound = game && game.phase !== 'finished';
  $('#settings-footnote').textContent = inRound ? 'Changes apply when you start a new round.' : 'Shuffled flags. A fresh challenge, every time.';
  $('#settings-footnote').classList.toggle('pending', Boolean(inRound));
  try { localStorage.setItem('flagz-settings', JSON.stringify(settings)); } catch { /* Optional preferences. */ }
}

function shuffle(deck) {
  const shuffled = [...deck];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const random = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[random]] = [shuffled[random], shuffled[index]];
  }
  return shuffled;
}

function startRound(deck = countries, overrides = {}) {
  closeSuggestions();
  setRoundNotice('');
  draftAnswers.clear();
  game = createGame(shuffle(deck), { ...readSettings(), ...overrides });
  lastRenderedIndex = null;
  input.value = '';
  $('#preview-badge').hidden = true;
  $('#play-area').hidden = false;
  $('#results-area').hidden = true;
  $('.settings-card').classList.add('in-round');
  $('.main-shell').classList.add('has-round');
  document.body.dataset.screen = 'playing';
  $('#start-button span').textContent = 'Start new round';
  $('#end-button').hidden = false;
  $('#round-badge').innerHTML = `<span aria-hidden="true">✦</span> ${overrides.mode === 'practice' ? 'ANOTHER CHANCE' : game.settings.mode === 'timed' ? 'AGAINST THE CLOCK' : 'WORLD FLAGS'}`;
  updateSettings();
  renderGame();
  window.scrollTo({ top: 0, behavior: 'instant' });
  focusAnswer();
}

function renderLives() {
  const limit = game ? game.settings.livesPerFlag : readSettings().livesPerFlag;
  const left = game ? game.attemptsLeft : limit;
  const target = $('#lives-display');
  target.setAttribute('aria-label', limit === 0 ? 'Unlimited attempts' : `${left} ${left === 1 ? 'attempt' : 'attempts'} remaining for this flag`);
  target.innerHTML = limit === 0 ? '<span class="lives-unlimited" aria-hidden="true">∞</span>' : Array.from({ length: limit }, (_, index) => `<svg class="heart ${index >= left ? 'lost' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.4 5.4 0 0 0-7.6 0L12 5.8l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6L12 21l8.8-8.8a5.4 5.4 0 0 0 0-7.6Z"/></svg>`).join('');
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function renderStats() {
  const settings = game?.settings || readSettings();
  const total = game?.deck.length || countries.length;
  $('#score-stat').innerHTML = `${game?.score || 0} <small>/ ${total}</small>`;
  $('#lives-stat').innerHTML = settings.livesPerFlag === 0 ? '∞ <small>attempts</small>' : `${settings.livesPerFlag} <small>${settings.livesPerFlag === 1 ? 'attempt' : 'attempts'}</small>`;
  $('#time-label').textContent = settings.mode === 'timed' ? 'TIME LEFT' : 'NO RUSH';
  $('#time-stat').innerHTML = settings.mode === 'timed' ? formatTime(game?.remainingSeconds ?? settings.durationSeconds) : 'Practice <small>mode</small>';
  $('#time-stat').classList.toggle('urgent', settings.mode === 'timed' && game?.remainingSeconds <= 60);
  $('#round-timer').hidden = !game || settings.mode !== 'timed';
  $('#round-timer').textContent = formatTime(game?.remainingSeconds ?? settings.durationSeconds);
  $('#round-timer').classList.toggle('urgent', settings.mode === 'timed' && game?.remainingSeconds <= 60);
  $('#round-timer').setAttribute('aria-label', `Time left: ${formatTime(game?.remainingSeconds ?? settings.durationSeconds)}`);
  $('#active-score').hidden = !game;
  $('#active-score').textContent = `${game?.score || 0} correct`;
  const deferredCount = game?.deferredCodes.length || 0;
  $('#deferred-count').hidden = deferredCount === 0;
  $('#deferred-count').textContent = `${deferredCount} saved`;
  $('#deferred-count').title = 'Skipped flags return at the end of this round.';
  $('#deferred-count').setAttribute('aria-label', `${deferredCount} flags saved for later`);
  $('#deck-count').textContent = total;
  if (!game) renderLives();
}

function renderGame() {
  renderStats();
  document.body.dataset.answerState = game.phase;
  if (game.phase === 'finished') {
    showResults();
    return;
  }
  const current = game.deck[game.index];
  const showingAnswer = game.phase === 'feedback';
  const hasForwardHistory = game.historyIndex < game.history.length - 1;
  $('#flag-counter').textContent = `Flag ${game.index + 1} of ${game.deck.length}`;
  progress.setAttribute('aria-valuemax', game.deck.length);
  progress.setAttribute('aria-valuenow', game.results.length);
  $('#progress-fill').style.width = `${game.results.length / game.deck.length * 100}%`;
  input.disabled = showingAnswer;
  input.placeholder = 'Type the country name…';
  $('#guess-button').disabled = showingAnswer;
  $('#previous-button').disabled = game.historyIndex <= 0;
  $('#forward-button').hidden = !hasForwardHistory || showingAnswer;
  $('#skip-button').disabled = showingAnswer || game.pendingQueue.length <= 1;
  $('#skip-button').title = game.pendingQueue.length <= 1 ? 'This is the last unanswered flag. Answer it or give up.' : 'Save this flag for the end without losing a life.';
  $('#next-row').hidden = !showingAnswer;
  $('#question-title').textContent = showingAnswer ? current.name : 'Whose flag is this?';
  $('#next-button').innerHTML = `${hasForwardHistory ? 'Forward' : game.pendingQueue.length ? 'Next flag' : 'See results'} <kbd>↵</kbd>`;
  if (lastRenderedIndex !== game.index) {
    flagImage.src = flagUrl(current.code);
    flagImage.alt = 'A mystery national flag. Identify the country.';
    lastRenderedIndex = game.index;
    const card = $('#game');
    card.classList.remove('flag-changed');
    requestAnimationFrame(() => card.classList.add('flag-changed'));
    const next = game.deck[game.index + 1];
    if (next) { const image = new Image(); image.src = flagUrl(next.code); }
  }
  if (showingAnswer) flagImage.alt = `Flag of ${current.name}`;
  renderLives();
  renderFeedback();
}

function setRoundNotice(message) {
  $('#round-notice').textContent = message;
  $('#round-notice').hidden = !message;
}

function saveAnswerDraft() {
  if (game?.phase === 'playing') draftAnswers.set(game.deck[game.index].code, input.value);
}

function restoreAnswerDraft() {
  input.value = game?.phase === 'playing' ? (draftAnswers.get(game.deck[game.index].code) || '') : '';
}

function navigateHistory(direction) {
  if (!game || game.phase === 'finished') return;
  saveAnswerDraft();
  closeSuggestions();
  setRoundNotice('');
  game = direction === 'previous' ? previousFlag(game) : nextFlag(game);
  restoreAnswerDraft();
  renderGame();
  if (game.phase === 'playing') focusAnswer();
  else if (game.phase === 'feedback') $('#next-button').focus();
}

function renderFeedback() {
  feedback.className = 'feedback';
  const message = game.feedback;
  if (!message) { feedback.textContent = ''; return; }
  const country = byCode.get(message.countryCode);
  const guessed = byCode.get(message.answerCode);
  if (message.kind === 'wrong') {
    feedback.classList.add('wrong');
    feedback.innerHTML = `<strong>Not ${escape(guessed.name)}.</strong> ${game.attemptsLeft === null ? 'Take another look.' : `${game.attemptsLeft} ${game.attemptsLeft === 1 ? 'life' : 'lives'} left. You’ve got this.`}`;
  } else if (message.kind === 'duplicate') {
    feedback.innerHTML = `You already tried <strong>${escape(guessed.name)}</strong>. No extra life used.`;
  } else {
    const correct = message.kind === 'correct';
    feedback.classList.add(correct ? 'correct' : 'wrong');
    feedback.innerHTML = correct ? `<strong>That’s right! ${escape(country.name)}.</strong> Nicely spotted.` : `<strong>${message.kind === 'skipped' ? 'One for next time.' : 'Out of lives for this flag.'}</strong> This is ${escape(country.name)}.`;
    const alias = country.aliases.find((name) => !/[\u0400-\u04ff]/.test(name) && normalizeAnswer(name) !== normalizeAnswer(country.name));
    if (alias) feedback.innerHTML += `<span class="alias-line">Also accepted: ${escape(alias)}</span>`;
  }
}

function confirmGuess(event) {
  event.preventDefault();
  if (!game || game.phase !== 'playing') return;
  game = tickGame(game);
  if (game.phase === 'finished') { closeSuggestions(); renderGame(); return; }
  if (activeSuggestion >= 0 && !suggestionsBox.hidden) { selectSuggestion(activeSuggestion); return; }
  const typed = input.value.trim();
  if (!typed) { focusAnswer(); return; }
  const country = findExactCountry(typed, countries);
  if (!country) {
    focusAnswer();
    updateSuggestions();
    feedback.className = 'feedback';
    feedback.textContent = suggestions.length ? 'Choose a suggested spelling, then confirm your guess. No life used yet.' : 'We couldn’t find that country. Try another spelling or a common alternate name. No life used.';
    return;
  }
  closeSuggestions();
  setRoundNotice('');
  draftAnswers.delete(game.deck[game.index].code);
  game = submitAnswer(game, country.code);
  if (game.feedback?.kind === 'correct') {
    $('#answer-announcement').textContent = `${country.name}, correct.`;
    game = nextFlag(game);
    restoreAnswerDraft();
  } else if (game.phase === 'playing') input.value = '';
  else input.value = country.name;
  renderGame();
  if (game.phase === 'feedback') $('#next-button').focus({ preventScroll: true });
  else if (game.phase === 'playing') focusAnswer();
}

function closeSuggestions() {
  clearTimeout(suggestionDelay);
  suggestionsBox.hidden = true;
  suggestionsBox.innerHTML = '';
  suggestions = [];
  activeSuggestion = -1;
  suggestionQuery = '';
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}

function updateSuggestions() {
  if (!game || game.phase !== 'playing' || document.activeElement !== input) { closeSuggestions(); return; }
  suggestions = suggestCountries(input.value, countries, 3);
  suggestionQuery = input.value;
  activeSuggestion = -1;
  suggestionsBox.hidden = suggestions.length === 0;
  input.setAttribute('aria-expanded', String(suggestions.length > 0));
  input.removeAttribute('aria-activedescendant');
  suggestionsBox.innerHTML = suggestions.length ? `<div class="suggestion-heading" role="presentation">Did you mean… <small>Tab to fill the first result</small></div>${suggestions.map((suggestion, index) => `<div class="suggestion" id="suggestion-${index}" role="option" aria-selected="false" data-index="${index}"><span>${escape(suggestion.country.name)}</span><kbd>${index === 0 ? 'Tab' : 'select'}</kbd></div>`).join('')}` : '';
}

function selectSuggestion(index) {
  const suggestion = suggestions[index];
  if (!suggestion) return;
  input.value = suggestion.country.name;
  closeSuggestions();
  focusAnswer();
  feedback.className = 'feedback';
  feedback.innerHTML = `<strong>${escape(suggestion.country.name)}</strong> selected. Press Enter or Guess to confirm.`;
}

function openDialog(dialog, trigger) {
  closeSuggestions();
  lastDialogTrigger = trigger;
  dialog.showModal();
}

function renderNames() {
  const query = normalizeAnswer($('#names-search').value);
  const matches = countries.filter((country) => [country.name, ...country.aliases].some((name) => normalizeAnswer(name).includes(query)));
  $('#names-list').innerHTML = matches.length ? matches.map((country) => {
    const aliases = [...new Set(country.aliases.filter((alias) => alias.toLowerCase() !== country.name.toLowerCase()))];
    return `<div class="name-entry"><strong>${escape(country.name)}</strong><span>${aliases.length ? aliases.map(escape).join(' · ') : 'Canonical name accepted'}</span></div>`;
  }).join('') : '<p class="empty-search">No matching names. Try a shorter search.</p>';
}

function showResults() {
  closeSuggestions();
  setRoundNotice('');
  document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
  $('#play-area').hidden = true;
  $('#results-area').hidden = false;
  $('#end-button').hidden = true;
  document.body.dataset.screen = 'results';
  $('.settings-card').classList.remove('in-round');
  $('#start-button span').textContent = 'Play a fresh round';
  $('#flag-counter').textContent = game.finishReason === 'timeout' ? 'Time’s up' : 'Round finished';
  progress.setAttribute('aria-valuenow', game.deck.length);
  $('#progress-fill').style.width = '100%';
  const missed = game.results.filter((result) => result.status !== 'correct');
  const elapsedSeconds = Math.floor((game.finishedAt - game.startedAt) / 1000);
  const title = game.score === game.deck.length ? 'You know your world.' : game.finishReason === 'timeout' ? 'Time flies around the world.' : 'A little more worldly.';
  const subtitle = game.finishReason === 'stopped' ? 'Round ended. Pick up the flags you missed, or take another trip.' : missed.length ? 'Every flag is a little more familiar now. Give the tricky ones another go.' : 'Every country, every flag. That was a trip worth taking.';
  $('#results-area').innerHTML = `
    <div class="result-icon" aria-hidden="true">${game.score === game.deck.length ? '✦' : '◎'}</div>
    <h2 id="results-title" tabindex="-1">${title}</h2>
    <p class="results-subtitle">${subtitle}</p>
    <div class="results-numbers">
      <div><strong>${game.score}<small>/${game.deck.length}</small></strong><span>Correct</span></div>
      <div><strong>${missed.length}</strong><span>To revisit</span></div>
      <div><strong>${formatTime(elapsedSeconds)}</strong><span>Time spent</span></div>
    </div>
    <div class="results-actions">
      ${missed.length ? '<button type="button" class="button-primary" id="retry-button">Practice missed flags</button>' : ''}
      <button type="button" class="${missed.length ? 'button-secondary' : 'button-primary'}" id="play-again-button">Play all 197 again</button>
      <button type="button" class="button-secondary" id="configure-button">Change rules</button>
    </div>
    ${renderResultGroups(game.results, countries, flagUrl)}`;
  $('#retry-button')?.addEventListener('click', () => startRound(missed.map((result) => byCode.get(result.countryCode)), { mode: 'practice' }));
  $('#play-again-button').addEventListener('click', () => startRound());
  $('#configure-button').addEventListener('click', showSetup);
  $('#results-title').focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: 'instant' });
  updateSettings();
}

function showSetup() {
  closeSuggestions();
  setRoundNotice('');
  draftAnswers.clear();
  game = null;
  lastRenderedIndex = null;
  document.body.dataset.screen = 'setup';
  $('.main-shell').classList.remove('has-round');
  $('.settings-card').classList.remove('in-round');
  $('#preview-badge').hidden = false;
  $('#play-area').hidden = false;
  $('#results-area').hidden = true;
  $('#results-area').innerHTML = '';
  $('#end-button').hidden = true;
  $('#start-button span').textContent = 'Let’s play';
  $('#flag-counter').textContent = 'Ready when you are';
  $('#round-badge').innerHTML = '<span aria-hidden="true">✦</span> WORLD FLAGS';
  progress.setAttribute('aria-valuemax', countries.length);
  progress.setAttribute('aria-valuenow', '0');
  $('#progress-fill').style.width = '0%';
  flagImage.src = flagUrl('jp');
  flagImage.alt = 'A mystery national flag. Identify the country.';
  input.value = '';
  input.disabled = true;
  input.placeholder = 'Choose your rules, then let’s play';
  $('#guess-button').disabled = true;
  $('#skip-button').disabled = true;
  $('#previous-button').disabled = true;
  $('#forward-button').hidden = true;
  $('#question-title').textContent = 'Whose flag is this?';
  $('#next-row').hidden = true;
  feedback.textContent = '';
  $('#answer-announcement').textContent = '';
  updateSettings();
  $('#start-button').focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: 'instant' });
}

$('#answer-form').addEventListener('submit', confirmGuess);
settingsForm.addEventListener('change', updateSettings);
settingsForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (game && game.phase !== 'finished') openDialog($('#restart-dialog'), $('#start-button'));
  else startRound();
});
$('#confirm-restart').addEventListener('click', () => { $('#restart-dialog').close(); startRound(); });
$('#skip-button').addEventListener('click', () => {
  if (!game) return;
  saveAnswerDraft();
  closeSuggestions();
  const previousHistoryLength = game.history.length;
  const previousHistoryIndex = game.historyIndex;
  game = skipFlag(game);
  restoreAnswerDraft();
  renderGame();
  if (game.phase === 'playing') {
    if (game.history.length !== previousHistoryLength || game.historyIndex !== previousHistoryIndex) setRoundNotice('Flag saved for later. It will return at the end of the round.');
    focusAnswer();
  }
});
$('#previous-button').addEventListener('click', () => navigateHistory('previous'));
$('#forward-button').addEventListener('click', () => navigateHistory('forward'));
$('#next-button').addEventListener('click', () => navigateHistory('forward'));
$('#end-button').addEventListener('click', () => {
  if (!game) return;
  game = finishGame(tickGame(game));
  renderGame();
});
input.addEventListener('input', () => {
  saveAnswerDraft();
  clearTimeout(suggestionDelay);
  input.removeAttribute('aria-activedescendant');
  activeSuggestion = -1;
  suggestionDelay = setTimeout(updateSuggestions, 90);
});
input.addEventListener('focus', () => { if (input.value) updateSuggestions(); });
input.addEventListener('keydown', (event) => {
  if (event.key === 'Tab' && !event.shiftKey && game?.phase === 'playing') {
    // Resolve from current text even when Tab arrives before the input debounce.
    clearTimeout(suggestionDelay);
    suggestions = suggestCountries(input.value, countries, 3);
    if (suggestions.length && normalizeAnswer(input.value) !== normalizeAnswer(suggestions[0].country.name)) {
      event.preventDefault();
      selectSuggestion(0);
      return;
    }
    closeSuggestions();
  }
  if (event.key === 'Escape') { closeSuggestions(); return; }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (suggestionsBox.hidden || suggestionQuery !== input.value) {
      clearTimeout(suggestionDelay);
      updateSuggestions();
    }
    if (!suggestions.length) return;
    event.preventDefault();
    activeSuggestion = activeSuggestion === -1
      ? (event.key === 'ArrowDown' ? 0 : suggestions.length - 1)
      : (activeSuggestion + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length;
    suggestionsBox.querySelectorAll('[role="option"]').forEach((option, index) => option.setAttribute('aria-selected', String(index === activeSuggestion)));
    input.setAttribute('aria-activedescendant', `suggestion-${activeSuggestion}`);
  }
});
suggestionsBox.addEventListener('pointerdown', (event) => {
  const option = event.target.closest('[data-index]');
  if (option) { event.preventDefault(); selectSuggestion(Number(option.dataset.index)); }
});
document.addEventListener('pointerdown', (event) => { if (!$('#answer-form').contains(event.target)) closeSuggestions(); });
document.addEventListener('focusin', (event) => { if (!$('#answer-form').contains(event.target)) closeSuggestions(); });
$('#help-button').addEventListener('click', () => openDialog($('#help-dialog'), $('#help-button')));
$('#names-button').addEventListener('click', () => { renderNames(); openDialog($('#names-dialog'), $('#names-button')); });
$('#names-search').addEventListener('input', renderNames);
document.querySelectorAll('dialog').forEach((dialog) => {
  dialog.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('click', (event) => { if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close(); } });
  dialog.addEventListener('close', () => { if (game?.phase !== 'finished' && lastDialogTrigger?.isConnected) lastDialogTrigger.focus({ preventScroll: true }); });
});

setInterval(() => {
  if (!game || game.phase === 'finished' || game.settings.mode !== 'timed') return;
  const before = game.phase;
  game = tickGame(game);
  renderStats();
  if (before !== game.phase) renderGame();
}, 250);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && game && game.phase !== 'finished') {
    game = tickGame(game);
    if (game.phase === 'finished') renderGame();
    else renderStats();
  }
});

$('#theme-toggle').addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true));
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
  let saved;
  try { saved = localStorage.getItem('flagz-theme'); } catch { /* Fall back to the system preference. */ }
  if (!['light', 'dark'].includes(saved)) applyTheme(event.matches ? 'dark' : 'light');
});

installGameViewport();
applyTheme(document.documentElement.dataset.theme);
restoreSettings();
updateSettings();
renderStats();
