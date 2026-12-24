import { TOKEN_TERMS, type TokenTerm } from "contract";

const LABELS = { 30: "30 días", 60: "60 días", 90: "90 días", 365: "1 año", null: "Nunca" };

/** Un `select` solo guarda texto: el plazo va y viene como texto. */
export const formatTerm = (term: TokenTerm): string => String(term);
export const parseTerm = (value: string): TokenTerm =>
  TOKEN_TERMS.find((term) => formatTerm(term) === value) ?? null;

export const DEFAULT_TERM = formatTerm(90);
export const TERM_OPTIONS = TOKEN_TERMS.map((term) => ({
  value: formatTerm(term),
  label: LABELS[`${term}`],
}));
