// A small BM25 keyword index (task brief A13): deterministic, offline, the same in the browser and
// in Node. Documentation indexes are built by the snapshot script; small callers can still build
// one in memory (the songs metadata does this once on first use).

export interface SearchField {
  text: string;
  /** Multiplies this field's term frequency (title and headings count more than body text). */
  weight: number;
}

export interface SearchDoc {
  id: string;
  fields: SearchField[];
  /** Exact names (a function and its synonyms): a query token equal to one ranks this doc first. */
  names?: string[];
}

export interface SerializedSearchIndex {
  version: 1;
  documents: {
    id: string;
    names?: string[];
    length: number;
    terms: [token: string, frequency: number][];
  }[];
  documentFrequencies: [token: string, documents: number][];
  averageLength: number;
}

const K1 = 1.2;
const B = 0.75;
/** The whole query is a function name (`jux`, `.lpf`): rank that function first. */
const EXACT_NAME_BOOST = 50;
/** One word of a longer query is a name: a nudge, so "lowpass filter" isn't hijacked by `filter`. */
const WORD_NAME_BOOST = 1;
/** A query word with no exact match also matches longer words it starts with, at this weight. */
const PREFIX_WEIGHT = 0.5;
const MIN_PREFIX = 4;

/**
 * Lowercase word tokens. camelCase words are split as well as kept whole
 * (`pickRestart` → pickrestart, pick, restart).
 */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  // Markdown emphasis splits words (`**l**ow-**p**ass`); hyphenated words also count joined
  // ("low-pass" → low, pass, lowpass), so "lowpass", "low pass" and "low-pass" all meet.
  const plain = text.replace(/\*+/g, '');
  for (const m of plain.matchAll(/[A-Za-z]+(?:-[A-Za-z]+)+/g))
    out.push(m[0].replace(/-/g, '').toLowerCase());
  for (const word of plain.match(/[A-Za-z0-9_$]+/g) ?? []) {
    const lower = word.toLowerCase();
    out.push(lower);
    const parts = word.split(/(?<=[a-z0-9])(?=[A-Z])|_/).filter(Boolean);
    if (parts.length > 1) for (const p of parts) out.push(p.toLowerCase());
  }
  return out;
}

/** Builds the JSON-safe form written by the documentation snapshot script. */
export function buildSearchIndex(docs: readonly SearchDoc[]): SerializedSearchIndex {
  const documentFrequencies = new Map<string, number>();
  const documents = docs.map((doc) => {
    const terms = new Map<string, number>();
    let length = 0;
    for (const field of doc.fields) {
      for (const token of tokenize(field.text)) {
        terms.set(token, (terms.get(token) ?? 0) + field.weight);
        length += field.weight;
      }
    }
    for (const token of terms.keys())
      documentFrequencies.set(token, (documentFrequencies.get(token) ?? 0) + 1);
    return {
      id: doc.id,
      ...(doc.names ? { names: doc.names } : {}),
      length,
      terms: [...terms].sort(([a], [b]) => a.localeCompare(b)),
    };
  });
  const averageLength =
    documents.reduce((total, document) => total + document.length, 0) /
    Math.max(documents.length, 1);
  return {
    version: 1,
    documents,
    documentFrequencies: [...documentFrequencies].sort(([a], [b]) => a.localeCompare(b)),
    averageLength,
  };
}

export class SearchIndex {
  private readonly docs: readonly { id: string; names?: string[] }[];
  private readonly tf: Map<string, number>[];
  private readonly lengths: number[];
  private readonly df: Map<string, number>;
  private readonly avgLength: number;

  constructor(input: readonly SearchDoc[] | SerializedSearchIndex) {
    const data: SerializedSearchIndex =
      'version' in input ? input : buildSearchIndex(input as readonly SearchDoc[]);
    if (data.version !== 1) throw new Error('unsupported search index version');
    this.docs = data.documents.map(({ id, names }) => ({ id, ...(names ? { names } : {}) }));
    this.tf = data.documents.map(({ terms }) => new Map(terms));
    this.lengths = data.documents.map(({ length }) => length);
    this.df = new Map(data.documentFrequencies);
    this.avgLength = data.averageLength;
  }

  /** Doc ids by descending score; docs that match no query token are left out. */
  search(query: string, limit: number): { id: string; score: number }[] {
    const tokens = [...new Set(tokenize(query))];
    if (!tokens.length) return [];
    const whole = query
      .trim()
      .replace(/^\.|\($|\(\)$/g, '')
      .toLowerCase();
    // Expand words that match nothing exactly to the indexed words they prefix ("markov" → markovchain).
    const terms: { token: string; weight: number }[] = [];
    for (const token of tokens) {
      if (this.df.has(token) || token.length < MIN_PREFIX) terms.push({ token, weight: 1 });
      else
        for (const known of this.df.keys())
          if (known.startsWith(token)) terms.push({ token: known, weight: PREFIX_WEIGHT });
    }
    const n = this.docs.length;
    const scored: { id: string; score: number }[] = [];
    this.docs.forEach((doc, i) => {
      const tf = this.tf[i]!;
      let score = 0;
      for (const { token, weight } of terms) {
        const f = tf.get(token);
        if (!f) continue;
        const df = this.df.get(token) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        score +=
          (weight * idf * f * (K1 + 1)) /
          (f + K1 * (1 - B + (B * this.lengths[i]!) / this.avgLength));
      }
      const names = doc.names?.map((name) => name.toLowerCase()) ?? [];
      if (names.includes(whole)) score += EXACT_NAME_BOOST;
      else if (score > 0 && names.some((name) => tokens.includes(name))) score += WORD_NAME_BOOST;
      if (score > 0) scored.push({ id: doc.id, score });
    });
    return scored
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, Math.max(0, limit));
  }
}
