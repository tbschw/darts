// Deutsche Sprachansagen in Darts umwandeln, z. B. "Triple 20, Doppel 16, daneben".
const NUM = {
  null: 0, eins: 1, ein: 1, eine: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8,
  neun: 9, zehn: 10, elf: 11, zwölf: 12, dreizehn: 13, vierzehn: 14, fünfzehn: 15, sechzehn: 16,
  siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20, fünfundzwanzig: 25, sechsundzwanzig: 26,
};
const TRIPLE = ['triple', 'tripel', 'dreifach', 'trippel', 'treble', 't'];
const DOUBLE = ['doppel', 'double', 'doppelt', 'dabbel', 'dobel', 'd'];
const SINGLE = ['single', 'einfach', 'einzel', 's'];
const MISS = ['daneben', 'miss', 'vorbei', 'nix', 'nichts', 'aus', 'fehlwurf', 'outside', 'out', 'null'];
const BULL = ['bull', 'bulls', 'bullseye', 'bullauge'];
const UNDO = ['zurück', 'rückgängig', 'korrektur', 'löschen', 'falsch', 'undo'];

export function normalize(text) {
  return text.toLowerCase()
    .replace(/bull'?s[\s-]?eye/g, 'bullseye')
    .replace(/([tds])(\d{1,2})\b/g, '$1 $2')       // "T20" -> "t 20"
    .replace(/[.,;:!?\-]/g, ' ')
    .split(/\s+/).filter(Boolean);
}

// Liefert eine Liste von Aktionen: {type:'dart', m, f} oder {type:'undo'}.
export function parseSpeech(text) {
  const w = normalize(text);
  const out = [];
  let mult = null;
  const num = tok => /^\d+$/.test(tok) ? +tok : (tok in NUM ? NUM[tok] : null);
  for (let i = 0; i < w.length; i++) {
    const tok = w[i];
    if (UNDO.includes(tok)) { out.push({ type: 'undo' }); mult = null; continue; }
    if (TRIPLE.includes(tok)) { mult = 3; continue; }
    if (DOUBLE.includes(tok)) { mult = 2; continue; }
    if (SINGLE.includes(tok)) { mult = 1; continue; }
    if (BULL.includes(tok)) {
      // "Bull" = 50, "Single Bull" = 25
      out.push({ type: 'dart', m: mult === 1 ? 1 : 2, f: 25 }); mult = null; continue;
    }
    if (MISS.includes(tok) && !(tok === 'null' && mult)) { out.push({ type: 'dart', m: 1, f: 0 }); mult = null; continue; }
    const n = num(tok);
    if (n !== null) {
      if (n === 26 && !mult) { [1, 5, 20].forEach(f => out.push({ type: 'dart', m: 1, f })); mult = null; continue; }
      if (n === 25) out.push({ type: 'dart', m: 1, f: 25 });
      else if (n === 50) out.push({ type: 'dart', m: 2, f: 25 });
      else if (n >= 1 && n <= 20) out.push({ type: 'dart', m: mult || 1, f: n });
      else if (n === 0) out.push({ type: 'dart', m: 1, f: 0 });
      mult = null;
    }
  }
  return out;
}
