// De qué tema es el src del <audio>. Puede ser la ruta propia (/api/estudio/temas/<id>/audio, que
// pide sesión y responde 302 al Blob) o el link firmado del Blob pedido de antemano, que lleva el id
// en el fragmento (#tema=<id>): el fragmento no viaja en el pedido, solo marca de quién es.

/** La ruta propia del audio de un tema. Pide sesión. */
export function rutaAudio(id: string): string {
  return `/api/estudio/temas/${id}/audio`;
}

/** El link firmado del Blob, marcado con el id del tema. No pide sesión ni pasa por la función. */
export function linkConTema(link: string, id: string): string {
  return `${link.split("#")[0]}#tema=${encodeURIComponent(id)}`;
}

/** El id del tema que tiene cargado el <audio>, venga por la ruta propia o por un link firmado. */
export function temaDelSrc(src: string): string | null {
  const ruta = src.split("/api/estudio/temas/")[1];
  if (ruta) return ruta.split("/")[0] ?? null;
  const marca = src.split("#tema=")[1];
  return marca ? decodeURIComponent(marca) : null;
}
