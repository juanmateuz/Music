/**
 * Orden "natural": compara los números como números, no como texto.
 * Así "2 Intro" va antes que "10 Final" y "9.3" antes que "10.1".
 * Sin dependencias de React Native para poder probarlo.
 */
const CHUNK = /(\d+|\D+)/g;

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export function naturalCompare(a: string, b: string) {
  const left = normalize(a).match(CHUNK) ?? [];
  const right = normalize(b).match(CHUNK) ?? [];
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const x = left[index];
    const y = right[index];
    if (x === y) continue;
    const xNumber = /^\d/.test(x);
    const yNumber = /^\d/.test(y);
    if (xNumber && yNumber) {
      const difference = Number(x) - Number(y);
      if (difference !== 0) return difference;
      if (x.length !== y.length) return x.length - y.length; // "01" antes que "1"
      continue;
    }
    if (xNumber !== yNumber) return xNumber ? -1 : 1; // números antes que letras
    return x < y ? -1 : 1;
  }
  return left.length - right.length;
}
