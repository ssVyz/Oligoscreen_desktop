// IUPAC-aware exact sequence search on template

import { reverseComplement } from './format.ts';

/** Maps each IUPAC ambiguity code to the standard bases it represents */
const IUPAC_BASES: Record<string, string> = {
  A: 'A', C: 'C', G: 'G', T: 'T',
  R: 'AG', Y: 'CT', S: 'GC', W: 'AT', K: 'GT', M: 'AC',
  B: 'CGT', D: 'AGT', H: 'ACT', V: 'ACG',
  N: 'ACGT',
};

export interface SearchMatch {
  start: number;      // 0-indexed inclusive
  end: number;        // 0-indexed exclusive
  direction: 'sense' | 'antisense';
}

/** Check if a single query character (possibly ambiguous) matches a template base */
function charMatches(queryChar: string, templateBase: string): boolean {
  const bases = IUPAC_BASES[queryChar];
  if (!bases) return false;
  return bases.includes(templateBase);
}

/** Search for exact occurrences of a query in the template, allowing IUPAC ambiguity in the query.
 *  Searches both sense and antisense orientations. */
export function searchTemplate(template: string, rawQuery: string): SearchMatch[] {
  const query = rawQuery.replace(/\s/g, '').toUpperCase();
  if (query.length === 0 || query.length > template.length) return [];

  // Validate that all query characters are valid IUPAC codes
  for (const c of query) {
    if (!IUPAC_BASES[c]) return [];
  }

  const matches: SearchMatch[] = [];

  // Search sense orientation
  findMatches(template, query, 'sense', matches);

  // Search antisense orientation (reverse complement of query)
  const rcQuery = reverseComplement(query);
  // Avoid duplicate matches if query is a palindrome (equals its own reverse complement)
  if (rcQuery !== query) {
    findMatches(template, rcQuery, 'antisense', matches);
  }

  // Sort by position
  matches.sort((a, b) => a.start - b.start || a.direction.localeCompare(b.direction));
  return matches;
}

function findMatches(
  template: string,
  query: string,
  direction: 'sense' | 'antisense',
  out: SearchMatch[],
): void {
  const tLen = template.length;
  const qLen = query.length;
  for (let i = 0; i <= tLen - qLen; i++) {
    let match = true;
    for (let j = 0; j < qLen; j++) {
      if (!charMatches(query[j], template[i + j])) {
        match = false;
        break;
      }
    }
    if (match) {
      out.push({ start: i, end: i + qLen, direction });
    }
  }
}
