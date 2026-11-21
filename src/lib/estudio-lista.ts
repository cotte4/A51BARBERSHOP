// Reglas de la lista del Estudio, sin base ni navegador: buscar, filtrar, armar la cola de
// reproducción (con o sin aleatorio), reordenar el ranking y cuándo una escucha cuenta.

export type TemaDeLista = { id: string; titulo: string; genero: string | null };

/** Minúsculas y sin tildes: "canción" y "CANCION" son lo mismo. */
export function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

/** `genero` null = todos. La búsqueda mira el nombre del tema. */
export function filtrarTemas<T extends TemaDeLista>(temas: T[], busqueda: string, genero: string | null): T[] {
  const buscado = normalizar(busqueda);
  return temas.filter((tema) => (genero === null || tema.genero === genero) && (!buscado || normalizar(tema.titulo).includes(buscado)));
}

/** Mezcla Fisher-Yates; el azar se pasa de afuera para poder testearla. */
export function mezclar<T>(lista: readonly T[], azar: () => number = Math.random): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/**
 * En qué orden suenan los temas del contexto (la lista que se veía al dar play, con su filtro).
 * Sin aleatorio, el de la lista. Con aleatorio, el que suena queda primero y el resto se mezcla.
 */
export function armarCola(contexto: readonly string[], actualId: string | null, aleatorio: boolean, azar: () => number = Math.random): string[] {
  if (!aleatorio) return [...contexto];
  const resto = mezclar(
    contexto.filter((id) => id !== actualId),
    azar
  );
  return actualId && contexto.includes(actualId) ? [actualId, ...resto] : resto;
}

// ——— La cola manual: lo que se pidió con "Que siga" o "Al final de la cola" ———
// Suena antes que la lista. Cuando se vacía, la lista sigue desde el ancla: el último tema que sonó
// de la lista (no desde el encolado, que puede estar en cualquier puesto). Un tema está en la cola
// una sola vez: encolarlo de nuevo lo mueve.

export type DondeEncolar = "sigue" | "final";

export function encolar(manual: readonly string[], id: string, donde: DondeEncolar): string[] {
  const resto = manual.filter((otro) => otro !== id);
  return donde === "sigue" ? [id, ...resto] : [...resto, id];
}

export function quitarDeCola(manual: readonly string[], id: string): string[] {
  return manual.filter((otro) => otro !== id);
}

/**
 * La cola en el orden pedido (después de arrastrar). Lo que el pedido no nombra queda atrás en su
 * orden de antes; lo que ya no está en la cola se ignora.
 */
export function reordenarCola(manual: readonly string[], pedido: readonly string[]): string[] {
  return ordenarRanking(manual, pedido);
}

/** Los `cuantos` temas de la lista que vienen después del ancla. Sin ancla, desde el principio. */
export function siguenDeLaLista(cola: readonly string[], ancla: string | null, cuantos: number = Infinity): string[] {
  const desde = ancla === null ? 0 : cola.indexOf(ancla) + 1;
  return cola.slice(desde, desde + cuantos);
}

/** El tema de la lista que está justo antes del ancla, si hay. */
export function anteriorDeLaLista(cola: readonly string[], ancla: string | null): string | null {
  const indice = ancla === null ? -1 : cola.indexOf(ancla);
  return indice > 0 ? cola[indice - 1] : null;
}

/** Qué suena cuando termina el actual: primero la cola manual, después la lista. null = no queda nada. */
export function proximoTema(manual: readonly string[], cola: readonly string[], ancla: string | null): { id: string; deLaCola: boolean } | null {
  if (manual.length > 0) return { id: manual[0], deLaCola: true };
  const [id] = siguenDeLaLista(cola, ancla, 1);
  return id ? { id, deLaCola: false } : null;
}

/**
 * El ranking nuevo: los ids en el orden pedido y, si falta alguno (se subió un tema mientras se
 * ordenaba), atrás y en su orden de antes. Los ids que ya no existen se ignoran.
 */
export function ordenarRanking(actuales: readonly string[], pedido: readonly string[]): string[] {
  const existen = new Set(actuales);
  const vistos = new Set<string>();
  const primero = pedido.filter((id) => existen.has(id) && !vistos.has(id) && vistos.add(id));
  return [...primero, ...actuales.filter((id) => !vistos.has(id))];
}

export const SEGUNDOS_PARA_ESCUCHA = 30;

/** Segundos sonando de verdad para contar una escucha: 30, o la mitad si el tema dura menos de un minuto. */
export function segundosParaEscucha(duracion: number): number {
  return duracion > 0 && duracion < SEGUNDOS_PARA_ESCUCHA * 2 ? duracion / 2 : SEGUNDOS_PARA_ESCUCHA;
}
