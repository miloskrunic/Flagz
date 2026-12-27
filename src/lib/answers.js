const cyrillic = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dj', е: 'e', ж: 'z',
  з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n',
  њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u',
  ф: 'f', х: 'h', ц: 'c', ч: 'c', џ: 'dz', ш: 's',
};

/** Compare names without case, accents, punctuation, or Serbian script differences. */
export function normalizeAnswer(value) {
  return String(value ?? '').trim().toLowerCase()
    .replace(/[а-яђјљњћџ]/g, (letter) => cyrillic[letter] ?? letter)
    .replace(/đ/g, 'dj').replace(/&/g, 'and').normalize('NFKD')
    .replace(/\p{M}/gu, '').replace(/[^a-z0-9]/g, '');
}

function namesOf(country) {
  return [country.name, ...(country.aliases ?? [])].filter(Boolean);
}

/** Ambiguous aliases deliberately match neither country. */
export function findExactCountry(input, countries) {
  const answer = normalizeAnswer(input);
  if (!answer) return null;
  let match = null;
  for (const country of countries) {
    if (!namesOf(country).some((name) => normalizeAnswer(name) === answer)) continue;
    if (match && match.code !== country.code) return null;
    match = country;
  }
  return match;
}

// Optimal-string-alignment distance also handles a pair of transposed letters.
function editDistance(left, right) {
  const rows = Array.from({ length: left.length + 1 }, (_, index) => {
    const row = new Uint16Array(right.length + 1);
    row[0] = index;
    return row;
  });
  for (let column = 0; column <= right.length; column += 1) rows[0][column] = column;
  for (let row = 1; row <= left.length; row += 1) {
    for (let column = 1; column <= right.length; column += 1) {
      rows[row][column] = Math.min(rows[row - 1][column] + 1, rows[row][column - 1] + 1,
        rows[row - 1][column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1));
      if (row > 1 && column > 1 && left[row - 1] === right[column - 2]
        && left[row - 2] === right[column - 1]) {
        rows[row][column] = Math.min(rows[row][column], rows[row - 2][column - 2] + 1);
      }
    }
  }
  return rows[left.length][right.length];
}

function matchScore(input, label) {
  const name = normalizeAnswer(label);
  if (!name) return Infinity;
  if (input === name) return 0;
  if (name.startsWith(input)) return 0.12 + (1 - input.length / name.length) * 0.22;
  const words = label.split(/[\s-]+/).map(normalizeAnswer);
  if (words.some((word) => word.length >= input.length && word.startsWith(input))) {
    return 0.3 + (1 - input.length / name.length) * 0.12;
  }
  const length = Math.max(input.length, name.length);
  const allowance = input.length <= 4 ? 1 : Math.min(4, Math.floor(length * 0.34));
  if (Math.abs(input.length - name.length) > allowance) return Infinity;
  const distance = editDistance(input, name);
  return distance <= allowance ? 0.2 + distance / length : Infinity;
}

/** Suggestions depend only on typed text and the complete country dictionary. */
export function suggestCountries(input, countries, limit = 3) {
  const normalized = normalizeAnswer(input);
  if (normalized.length < 3 || !Number.isFinite(limit) || limit <= 0) return [];
  return countries.map((country) => ({ country, label: country.name,
    score: Math.min(...namesOf(country).map((name) => matchScore(normalized, name))),
  }))
    .filter((entry) => Number.isFinite(entry.score))
    .sort((left, right) => left.score - right.score || left.country.name.localeCompare(right.country.name))
    .slice(0, Math.floor(limit));
}
