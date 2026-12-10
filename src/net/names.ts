export const NAME_MAX = 12;

/** Strips what a name must not carry: control and invisible characters, and a leading sign that a sheet would read as a formula. */
export function cleanName(raw: string): string {
  const flat = raw.replace(/[\p{C}\s]+/gu, ' ').trim().replace(/^[=+\-@\s]+/, '');
  return Array.from(flat).slice(0, NAME_MAX).join('').trim();
}

/** Two names that differ only in case or in full-width forms are the same name. */
export const nameKey = (name: string): string => name.normalize('NFKC').toLowerCase();
