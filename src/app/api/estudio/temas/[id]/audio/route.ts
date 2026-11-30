export const runtime = "nodejs";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { estudioTemas } from "@/db/schema";
import { getEstudioActor, linkFirmado } from "@/lib/estudio";

// Manda al link firmado del CDN: el <audio> le pide los Range directo al Blob,
// así adelantar es instantáneo y los MB no pasan por la función.
//
// Con ?link=1 devuelve el link en JSON en vez de redirigir: el player lo pide para el tema que sigue
// mientras suena el actual, y al cambiar de tema con la pantalla bloqueada no depende de la sesión
// ni de despertar la función (ver useReproductor).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getEstudioActor())) {
    return new Response(null, { status: 401 });
  }

  const { id } = await params;
  const [tema] = await db
    .select({ audioPathname: estudioTemas.audioPathname })
    .from(estudioTemas)
    .where(eq(estudioTemas.id, id))
    .limit(1)
    .catch(() => []);

  if (!tema) return new Response(null, { status: 404 });

  const link = await linkFirmado(tema.audioPathname);
  if (new URL(request.url).searchParams.get("link") === "1") {
    return Response.json({ link }, { headers: { "Cache-Control": "private, no-store" } });
  }

  return new Response(null, {
    status: 302,
    headers: { Location: link, "Cache-Control": "private, no-store" },
  });
}
