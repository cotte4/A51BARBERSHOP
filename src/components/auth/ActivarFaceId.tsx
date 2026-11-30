"use client";

import { useEffect, useState } from "react";
import { passkeyApi } from "@/lib/auth-client";

// Se guarda por equipo: la passkey vive en este celu (o en el llavero de iCloud), no en la cuenta.
export const CLAVE_FACE_ID = "a51:face-id";

type Estado = "oculto" | "ofrecer" | "activando" | "listo" | "error";

/**
 * Tarjeta "Entrá con Face ID": guarda una passkey en este equipo para que la próxima vez se entre
 * mirando el celu, sin contraseña. Se ofrece hasta que se activa o se descarta en este equipo.
 */
export default function ActivarFaceId() {
  const [estado, setEstado] = useState<Estado>("oculto");
  const [error, setError] = useState("");

  useEffect(() => {
    const soporta = typeof window !== "undefined" && "PublicKeyCredential" in window;
    // Leer localStorage recién en el navegador: en el server no existe.
    if (soporta && !localStorage.getItem(CLAVE_FACE_ID)) setEstado("ofrecer");
  }, []);

  async function activar() {
    setEstado("activando");
    setError("");
    const { error: fallo } = await passkeyApi.addPasskey({ name: nombreDelEquipo() });
    if (!fallo) {
      localStorage.setItem(CLAVE_FACE_ID, "activado");
      setEstado("listo");
      return;
    }
    // Ya había una llave de este equipo: queda como activado.
    const codigo = "code" in fallo ? fallo.code : "";
    if (codigo === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") {
      localStorage.setItem(CLAVE_FACE_ID, "activado");
      setEstado("listo");
      return;
    }
    setError(
      codigo === "ERROR_CEREMONY_ABORTED"
        ? "Se canceló. Probá de nuevo cuando quieras."
        : "No se pudo activar en este celu. Probá de nuevo."
    );
    setEstado("error");
  }

  function ahoraNo() {
    localStorage.setItem(CLAVE_FACE_ID, "descartado");
    setEstado("oculto");
  }

  if (estado === "oculto") return null;

  if (estado === "listo") {
    return (
      <div className="rounded-[28px] border border-[#8cff59]/25 bg-[#8cff59]/10 p-5">
        <p className="font-display text-lg font-semibold text-white">Listo</p>
        <p className="mt-1 text-sm text-zinc-300">
          La próxima vez tocá «Entrar con Face ID» y listo, sin contraseña.
        </p>
      </div>
    );
  }

  return (
    <div className="panel-card rounded-[28px] p-5">
      <div className="flex items-start gap-4">
        <IconoCara />
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-semibold text-white">Entrá con Face ID</p>
          <p className="mt-1 text-sm text-zinc-400">Así no tenés que escribir la contraseña cada vez.</p>
        </div>
      </div>
      {error ? <p className="mt-3 text-sm text-amber-300">{error}</p> : null}
      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={activar}
          disabled={estado === "activando"}
          className="neon-button h-11 flex-1 rounded-2xl text-sm font-semibold disabled:opacity-50"
        >
          {estado === "activando" ? "Activando…" : "Activar Face ID"}
        </button>
        <button type="button" onClick={ahoraNo} className="h-11 px-3 text-sm text-zinc-400 hover:text-[#8cff59]">
          Ahora no
        </button>
      </div>
    </div>
  );
}

function nombreDelEquipo(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Windows";
  if (/Mac OS X/.test(ua)) return "Mac";
  return "Equipo";
}

export function IconoCara({ className = "h-8 w-8 shrink-0 text-[#8cff59]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" strokeLinecap="round" />
      <path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 16a3.5 3.5 0 0 0 5 0" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
