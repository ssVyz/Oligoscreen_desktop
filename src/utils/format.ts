// Sequence formatting utilities

const COMPLEMENT: Record<string, string> = {
  A: 'T', T: 'A', C: 'G', G: 'C',
  R: 'Y', Y: 'R', S: 'S', W: 'W',
  K: 'M', M: 'K', B: 'V', V: 'B',
  D: 'H', H: 'D', N: 'N',
};

export function reverseComplement(seq: string): string {
  return seq
    .split('')
    .reverse()
    .map((c) => COMPLEMENT[c] ?? c)
    .join('');
}

export function formatWithCodonSpacing(seq: string): string {
  const parts: string[] = [];
  for (let i = 0; i < seq.length; i += 3) {
    parts.push(seq.slice(i, i + 3));
  }
  return parts.join(' ');
}

export function formatSequenceDisplay(
  seq: string,
  showReverseComplement: boolean,
  showCodonSpacing: boolean,
): string {
  let s = showReverseComplement ? reverseComplement(seq) : seq;
  if (showCodonSpacing) s = formatWithCodonSpacing(s);
  return s;
}
