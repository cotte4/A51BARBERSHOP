// Recorte del final de un tema (por ejemplo, uno exportado con silencio de más). No se toca el MP3:
// se guarda en qué segundo termina (`estudio_temas.fin_seg`) y el player salta al siguiente ahí.
// Reglas puras, compartidas entre servidor y navegador.

/** Un tema recortado no puede quedar más corto que esto. */
export const RECORTE_MIN_SEG = 5;
/** Un corte a menos de esto del final del archivo es lo mismo que no cortar. */
const MARGEN_FINAL_SEG = 0.3;
/** Por debajo de esto (con el volumen normalizado a 1) es silencio. */
const UMBRAL_SILENCIO = 0.02;
/** Lo que se deja después del último sonido, para no comerse la cola de una reverb. */
const COLA_SEG = 0.6;
/** Si sobra menos silencio que esto, no vale la pena proponer un corte. */
const SILENCIO_MIN_SEG = 2;

/**
 * El corte que se guarda: entre el mínimo y la duración del archivo, a décimas de segundo. null si
 * queda pegado al final (no hay nada que cortar) o si no es un número.
 */
export function normalizarFin(finSeg: number | null, duracionSeg: number): number | null {
  if (finSeg === null || !Number.isFinite(finSeg) || !Number.isFinite(duracionSeg) || duracionSeg <= 0) return null;
  if (finSeg >= duracionSeg - MARGEN_FINAL_SEG) return null;
  const minimo = Math.min(RECORTE_MIN_SEG, duracionSeg);
  return Math.round(Math.max(minimo, finSeg) * 10) / 10;
}

/**
 * Dónde termina el sonido de verdad: el último momento con volumen, más una cola corta. `energia` es
 * el volumen por cuadro (0..1). null si al final no sobra silencio como para recortar.
 */
export function finDelSonido(energia: ArrayLike<number>, cuadrosPorSeg: number): number | null {
  if (energia.length === 0 || cuadrosPorSeg <= 0) return null;
  let ultimo = energia.length - 1;
  while (ultimo >= 0 && energia[ultimo] < UMBRAL_SILENCIO) ultimo--;
  if (ultimo < 0) return null;
  const duracion = energia.length / cuadrosPorSeg;
  const fin = (ultimo + 1) / cuadrosPorSeg + COLA_SEG;
  if (duracion - fin < SILENCIO_MIN_SEG) return null;
  return normalizarFin(fin, duracion);
}

/** Lo que dura un tema para quien lo escucha: hasta el corte si lo tiene. */
export function duracionEscuchable(tema: { duracionSeg: number | null; finSeg: number | null }): number | null {
  if (tema.finSeg === null) return tema.duracionSeg;
  return tema.duracionSeg === null ? Math.round(tema.finSeg) : Math.min(tema.duracionSeg, Math.round(tema.finSeg));
}

/** Achica el volumen por cuadro a `barras` columnas (el pico de cada tramo), para dibujar la onda. */
export function ondaEnBarras(energia: ArrayLike<number>, barras: number): number[] {
  if (energia.length === 0 || barras <= 0) return [];
  const salida: number[] = [];
  for (let i = 0; i < barras; i++) {
    const desde = Math.floor((i * energia.length) / barras);
    const hasta = Math.max(desde + 1, Math.floor(((i + 1) * energia.length) / barras));
    let pico = 0;
    for (let j = desde; j < hasta && j < energia.length; j++) pico = Math.max(pico, energia[j]);
    salida.push(pico);
  }
  return salida;
}
