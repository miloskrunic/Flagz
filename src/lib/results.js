const statusLabels = {
  correct: 'Correct',
  exhausted: 'Out of lives',
  skipped: 'Skipped',
  timeout: 'Time ran out',
  unattempted: 'Not answered',
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

/** One review entry per country, with the latest record as the authoritative result. */
export function groupResults(results = [], countries = []) {
  const countryByCode = new Map(countries.map((country) => [country.code, country]));
  const uniqueResults = new Map();
  for (const result of results) {
    const country = countryByCode.get(result?.countryCode);
    if (country) uniqueResults.set(country.code, { country, result });
  }

  const entries = [...uniqueResults.values()].sort((left, right) =>
    left.country.name.localeCompare(right.country.name, 'en'));
  return {
    missed: entries.filter(({ result }) => result.status !== 'correct'),
    correct: entries.filter(({ result }) => result.status === 'correct'),
  };
}

/** Render all missed flags first and all correct flags below, without collapsed sections. */
export function renderResultGroups(results, countries, flagUrl) {
  const groups = groupResults(results, countries);

  function renderSection(kind, title, emptyMessage) {
    const entries = groups[kind];
    const cards = entries.map(({ country, result }) => `
      <figure class="result-flag-card" data-country="${escapeHtml(country.code)}">
        <div class="result-flag-image">
          <img src="${escapeHtml(flagUrl(country.code))}" alt="Flag of ${escapeHtml(country.name)}" loading="lazy" />
        </div>
        <figcaption>
          <strong>${escapeHtml(country.name)}</strong>
          <span class="result-status">${statusLabels[result.status] || statusLabels.unattempted}</span>
        </figcaption>
      </figure>`).join('');

    return `
      <section class="result-section result-section-${kind}" aria-labelledby="${kind}-flags-title">
        <div class="result-section-heading">
          <h3 id="${kind}-flags-title">${title}</h3>
          <span aria-label="${entries.length} ${entries.length === 1 ? 'flag' : 'flags'}">${entries.length}</span>
        </div>
        ${entries.length ? `<div class="result-flags">${cards}</div>` : `<p class="result-empty">${emptyMessage}</p>`}
      </section>`;
  }

  return renderSection('missed', 'Flags to revisit', 'No flags to revisit in this round.')
    + renderSection('correct', 'Flags you got right', 'No correct flags this time. Try another round.');
}
