// Exportación GEDCOM 5.5.1 (antepasados directos, numeración Sosa)
import { fatherOf, motherOf, sexOf } from './sosa.js';

const clean = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();

function event(tag, date, place) {
  if (!date && !place) return [];
  const out = [`1 ${tag}`];
  if (date) out.push(`2 DATE ${clean(date)}`);
  if (place) out.push(`2 PLAC ${clean(place)}`);
  return out;
}

export function toGedcom(state) {
  const P = state.persons;
  const L = ['0 HEAD', '1 SOUR RAICES', '2 NAME Raices PWA', '1 GEDC', '2 VERS 5.5.1', '2 FORM LINEAGE-LINKED', '1 CHAR UTF-8'];
  for (const [k, p] of Object.entries(P)) {
    const n = +k;
    const surn = [p.surname1, p.surname2].filter(Boolean).map(clean).join(' ');
    L.push(`0 @I${n}@ INDI`, `1 NAME ${clean(p.given)} /${surn}/`);
    if (p.given) L.push(`2 GIVN ${clean(p.given)}`);
    if (surn) L.push(`2 SURN ${surn}`);
    const sx = p.sex || sexOf(n);
    if (sx) L.push(`1 SEX ${sx}`);
    L.push(...event('BIRT', p.birthDate, p.birthPlace), ...event('BAPM', p.baptismDate, p.baptismPlace),
      ...event('DEAT', p.deathDate, p.deathPlace));
    if (p.occupation) L.push(`1 OCCU ${clean(p.occupation)}`);
    if (p.notes) L.push(`1 NOTE ${clean(p.notes)}`);
    if (P[fatherOf(n)] || P[motherOf(n)]) L.push(`1 FAMC @F${n}@`);
    if (n > 1) L.push(`1 FAMS @F${Math.floor(n / 2)}@`);
    for (const s of state.sources.filter((s) => s.sosa === n)) {
      L.push(`1 SOUR ${clean(s.title || s.type)}`);
      if (s.reference) L.push(`2 PAGE ${clean(s.reference)}`);
    }
  }
  for (const k of Object.keys(P)) {
    const n = +k;
    const f = P[fatherOf(n)], m = P[motherOf(n)];
    if (!f && !m) continue;
    L.push(`0 @F${n}@ FAM`);
    if (f) L.push(`1 HUSB @I${fatherOf(n)}@`);
    if (m) L.push(`1 WIFE @I${motherOf(n)}@`);
    const md = f?.marriageDate || m?.marriageDate, mp = f?.marriagePlace || m?.marriagePlace;
    L.push(...event('MARR', md, mp));
    L.push(`1 CHIL @I${n}@`);
  }
  L.push('0 TRLR');
  return L.join('\n');
}
