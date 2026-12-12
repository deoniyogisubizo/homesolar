/**
 * Typo tolerance for search.
 *
 * The catalogue search (Atlas fuzzy + synonyms) already forgives small
 * misspellings, so this module only needs to step in when a term is genuinely
 * unknown to the catalogue: it then proposes the closest real terms, so the
 * smart search dialog can answer a dead-end query with "did you mean …?"
 * instead of "no products found".
 *
 * Everything here is pure: callers pass in a vocabulary (term -> how many
 * catalogue items carry it) built from the live catalogue.
 */

export type TermCorrection = {
  /** The misspelled term as typed. */
  from: string;
  /** The closest real catalogue term. */
  to: string;
  /** How many catalogue items carry the suggested term. */
  frequency: number;
  /** Edit distance between the two terms. */
  distance: number;
};

export type CorrectionResult = {
  /** The query with every correctable term replaced, or null when nothing to fix. */
  correctedQuery: string | null;
  corrections: TermCorrection[];
  /** Terms that are not in the catalogue and have no close match. */
  unknownTerms: string[];
};

/** Words shorter than this are ignored: too many spurious near-matches. */
const MIN_TERM_LENGTH = 3;

/** Longer words are allowed two edits, shorter ones only one. */
const TWO_EDIT_MIN_LENGTH = 7;

/** Damerau-Levenshtein distance (insert, delete, substitute, transpose). */
export function editDistance(a: string, b: string, maxDistance = Number.POSITIVE_INFINITY): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > maxDistance) return maxDistance + 1;

  const rows = a.length + 1;
  const columns = b.length + 1;
  const matrix: number[][] = Array.from({ length: rows }, () => new Array<number>(columns).fill(0));
  for (let i = 0; i < rows; i += 1) matrix[i][0] = i;
  for (let j = 0; j < columns; j += 1) matrix[0][j] = j;

  for (let i = 1; i < rows; i += 1) {
    let rowMin = Number.POSITIVE_INFINITY;
    for (let j = 1; j < columns; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(matrix[i - 1][j] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j - 1] + cost);
      // Transposition of two adjacent characters ("recisto" -> "resistor").
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, matrix[i - 2][j - 2] + 1);
      }
      matrix[i][j] = value;
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > maxDistance) return maxDistance + 1;
  }

  return matrix[rows - 1][columns - 1];
}

/** Splits a query into lowercase word tokens. */
export function tokenizeQuery(query: string): string[] {
  return (query.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((token) => token.length >= MIN_TERM_LENGTH);
}

/**
 * Closest catalogue term to a misspelled one. Ties break towards the more
 * common term, then the shorter one, then alphabetical order, so the result
 * is stable.
 */
export function correctTerm(term: string, vocabulary: Map<string, number>): TermCorrection | null {
  const normalized = term.toLowerCase();
  if (vocabulary.has(normalized)) return null;
  if (normalized.length < MIN_TERM_LENGTH) return null;

  const maxDistance = normalized.length >= TWO_EDIT_MIN_LENGTH ? 2 : 1;
  let best: TermCorrection | null = null;

  for (const [candidate, frequency] of vocabulary) {
    if (Math.abs(candidate.length - normalized.length) > maxDistance) continue;
    const distance = editDistance(normalized, candidate, maxDistance);
    if (distance === 0) continue;
    if (distance > maxDistance) continue;
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance &&
        (frequency > best.frequency ||
          (frequency === best.frequency && candidate.length < best.to.length) ||
          (frequency === best.frequency && candidate.length === best.to.length && candidate < best.to)))
    ) {
      best = { from: normalized, to: candidate, frequency, distance };
    }
  }

  return best;
}

/**
 * Corrects every term the catalogue does not recognise and reports what it
 * changed. The original query is preserved for terms that are known.
 */
export function suggestCorrections(query: string, vocabulary: Map<string, number>): CorrectionResult {
  const tokens = tokenizeQuery(query);
  const corrections: TermCorrection[] = [];
  const unknownTerms: string[] = [];
  const replacements = new Map<string, string>();

  for (const token of tokens) {
    const correction = correctTerm(token, vocabulary);
    if (correction) {
      corrections.push(correction);
      replacements.set(token, correction.to);
    } else if (!vocabulary.has(token)) {
      unknownTerms.push(token);
    }
  }

  corrections.sort((a, b) => b.frequency - a.frequency || a.distance - b.distance);

  if (replacements.size === 0) {
    return { correctedQuery: null, corrections, unknownTerms };
  }

  // Rewrite only the unknown tokens, keeping the rest of the query as typed.
  const correctedQuery = query
    .split(/(\s+)/)
    .map((part) => {
      const token = part.toLowerCase().replace(/[^a-z0-9]+/g, "");
      return replacements.has(token) ? part.replace(new RegExp(escapeRegExp(token), "i"), replacements.get(token)!) : part;
    })
    .join("");

  return { correctedQuery, corrections, unknownTerms };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}