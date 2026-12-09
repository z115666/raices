// Numeración Sosa-Stradonitz (Ahnentafel): 1 = raíz, padre = 2n, madre = 2n+1
export const generationOf = (n) => Math.floor(Math.log2(n));
export const fatherOf = (n) => 2 * n;
export const motherOf = (n) => 2 * n + 1;
export const childOf = (n) => Math.floor(n / 2);
export const sexOf = (n) => (n === 1 ? null : n % 2 === 0 ? 'M' : 'F');
export const slotsInGen = (g) => 2 ** g;
export const isFather = (n) => n > 1 && n % 2 === 0;

const GEN_NAMES = ['', 'padre', 'abuelo', 'bisabuelo', 'tatarabuelo', 'trastatarabuelo'];
export const GEN_TITLES = ['Raíz', 'Padres', 'Abuelos', 'Bisabuelos', 'Tatarabuelos', 'Trastatarabuelos'];
export const genTitle = (g) => GEN_TITLES[g] || `Generación ${g}`;

/** Rama: paterna si el primer paso desde la raíz es el padre (2), materna si es la madre (3). */
export function branchOf(n) {
  const g = generationOf(n);
  if (g < 1) return null;
  return ((n >> (g - 1)) & 1) ? 'materna' : 'paterna';
}

export function relationLabel(n) {
  if (n === 1) return 'Raíz (tú)';
  const g = generationOf(n);
  const male = n % 2 === 0;
  if (g === 1) return male ? 'Padre' : 'Madre';
  let base;
  if (g < GEN_NAMES.length) {
    base = GEN_NAMES[g];
    if (!male) base = base.replace(/o$/, 'a');
    base = base[0].toUpperCase() + base.slice(1);
  } else {
    base = `${male ? 'Ancestro' : 'Ancestra'} gen. ${g}`;
  }
  const side = branchOf(n);
  return `${base} ${male ? side.replace(/a$/, 'o') : side}`;
}

/** "madre del padre de tu madre" */
export function pathLabel(n) {
  if (n === 1) return 'tú';
  const parts = [];
  let m = n;
  while (m > 1) { parts.push(m % 2 ? 'madre' : 'padre'); m = childOf(m); }
  let s = parts[0];
  for (let i = 1; i < parts.length; i++) {
    const isLast = i === parts.length - 1;
    s += isLast ? ` de tu ${parts[i]}` : parts[i] === 'padre' ? ` del padre` : ` de la madre`;
  }
  return parts.length === 1 ? `tu ${s}` : s;
}
