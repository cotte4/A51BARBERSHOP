"use client";

import { Reorder, useDragControls } from "framer-motion";
import { useEffect, useId, type ReactNode } from "react";
import type { TemaEstudio } from "@/lib/estudio";
import type { DondeEncolar } from "@/lib/estudio-lista";
import { duracionEscuchable } from "@/lib/estudio-recorte";
import { formatDuracion } from "@/lib/estudio-reglas";
import { Portada, type Reproductor } from "./_Reproductor";

// Dos hojas que salen de abajo: "A continuación" (lo que suena, la cola manual y lo que viene de la
// lista) y el menú de un tema (encolarlo o editarlo; ahí viven también sus escuchas y su duración).

function CerrarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
    </svg>
  );
}

function ManijaIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M5 9h14M5 15h14" strokeLinecap="round" />
    </svg>
  );
}

function SigueIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M4 7h10M4 12h10M4 17h6" strokeLinecap="round" />
      <path d="M18 5v8M15 10l3 3 3-3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function AlFinalIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M4 7h16M4 12h16M4 17h8" strokeLinecap="round" />
      <path d="M18 15v6M15 18h6" strokeLinecap="round" />
    </svg>
  );
}

function EditarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M5 19h3.5L19 8.5 15.5 5 5 15.5V19Z" strokeLinejoin="round" />
      <path d="m13.5 7 3.5 3.5" strokeLinecap="round" />
    </svg>
  );
}

function Hoja({ titulo, onCerrar, children }: { titulo: ReactNode; onCerrar: () => void; children: ReactNode }) {
  const id = useId();
  // Escape cierra (en la compu); en el celu se cierra tocando afuera.
  useEffect(() => {
    const alTeclear = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onCerrar]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" onClick={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className="panel-card max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-t-[28px] p-5 pb-[max(env(safe-area-inset-bottom),20px)] sm:rounded-[28px]"
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div id={id} className="min-w-0 flex-1">
            {titulo}
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="shrink-0 rounded-full p-2 text-zinc-400 hover:text-white">
            <CerrarIcon />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Seccion({ titulo, accion, children }: { titulo: string; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-5">
      <div className="mb-1.5 flex items-center justify-between gap-3 px-2">
        <h3 className="eyebrow text-xs font-semibold">{titulo}</h3>
        {accion}
      </div>
      {children}
    </section>
  );
}

function DatosTema({ tema, destacado = false }: { tema: TemaEstudio; destacado?: boolean }) {
  return (
    <>
      <Portada tema={tema} size="sm" />
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-semibold ${destacado ? "text-[#8cff59]" : "text-white"}`}>{tema.titulo}</span>
        {tema.genero ? <span className="block truncate text-sm text-zinc-400">{tema.genero}</span> : null}
      </span>
    </>
  );
}

function FilaEnCola({ tema, onSonar, onQuitar }: { tema: TemaEstudio; onSonar: () => void; onQuitar: () => void }) {
  const controles = useDragControls();
  return (
    <Reorder.Item
      value={tema.id}
      dragListener={false}
      dragControls={controles}
      as="li"
      className="relative flex items-center gap-1 rounded-2xl bg-zinc-900/90"
      whileDrag={{ scale: 1.02, boxShadow: "0 14px 34px rgba(0,0,0,0.5)" }}
    >
      <button
        type="button"
        aria-label={`Mover ${tema.titulo}`}
        onPointerDown={(evento) => controles.start(evento)}
        className="cursor-grab touch-none rounded-full p-3 text-zinc-500 hover:text-white active:cursor-grabbing"
      >
        <ManijaIcon />
      </button>
      <button type="button" onClick={onSonar} className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left">
        <DatosTema tema={tema} />
      </button>
      <button type="button" onClick={onQuitar} aria-label={`Sacar ${tema.titulo} de la cola`} className="rounded-full p-3 text-zinc-500 hover:text-white">
        <CerrarIcon />
      </button>
    </Reorder.Item>
  );
}

type ColaProps = {
  reproductor: Reproductor;
  temas: Map<string, TemaEstudio>;
  onCerrar: () => void;
};

export function HojaCola({ reproductor, temas, onCerrar }: ColaProps) {
  const { actual, colaManual, siguenLista, ordenarCola, quitarDeLaCola, vaciarCola, saltarACola, saltarEnLista } = reproductor;
  const deLaLista = siguenLista.map((id) => temas.get(id)).filter((tema): tema is TemaEstudio => !!tema);

  return (
    <Hoja titulo={<h2 className="font-display text-xl font-semibold text-white">A continuación</h2>} onCerrar={onCerrar}>
      {actual ? (
        <Seccion titulo="Sonando">
          <div className="flex items-center gap-3 rounded-2xl bg-white/5 p-2">
            <DatosTema tema={actual} destacado />
          </div>
        </Seccion>
      ) : null}

      <Seccion
        titulo="En cola"
        accion={
          colaManual.length > 1 ? (
            <button type="button" onClick={vaciarCola} className="text-sm text-zinc-400 hover:text-white">
              Vaciar
            </button>
          ) : null
        }
      >
        {colaManual.length === 0 ? (
          <p className="panel-soft rounded-2xl p-4 text-sm text-zinc-400">
            No hay nada en la cola. Tocá los tres puntitos de un tema y elegí “Que siga”.
          </p>
        ) : (
          <Reorder.Group axis="y" values={colaManual} onReorder={ordenarCola} as="ul" className="flex flex-col gap-1.5">
            {colaManual.map((id) => {
              const tema = temas.get(id);
              return tema ? <FilaEnCola key={id} tema={tema} onSonar={() => saltarACola(id)} onQuitar={() => quitarDeLaCola(id)} /> : null;
            })}
          </Reorder.Group>
        )}
      </Seccion>

      {deLaLista.length > 0 ? (
        <Seccion titulo={colaManual.length > 0 ? "Después, de la playlist" : "De la playlist"}>
          <ul className="flex flex-col">
            {deLaLista.map((tema) => (
              <li key={tema.id}>
                <button type="button" onClick={() => saltarEnLista(tema.id)} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left hover:bg-white/4">
                  <DatosTema tema={tema} />
                </button>
              </li>
            ))}
          </ul>
        </Seccion>
      ) : null}
    </Hoja>
  );
}

function escuchasTexto(escuchas: number) {
  return escuchas === 1 ? "1 escucha" : `${escuchas} escuchas`;
}

type MenuProps = {
  tema: TemaEstudio;
  enCola: boolean;
  onEncolar: (donde: DondeEncolar) => void;
  onQuitar: () => void;
  onEditar: () => void;
  onCerrar: () => void;
};

const opcion = "flex w-full items-center gap-3 rounded-2xl px-3 py-3.5 text-left font-semibold text-white hover:bg-white/5";

export function MenuTema({ tema, enCola, onEncolar, onQuitar, onEditar, onCerrar }: MenuProps) {
  const datos = [tema.genero, formatDuracion(duracionEscuchable(tema)), escuchasTexto(tema.escuchas)].filter(Boolean).join(" · ");
  return (
    <Hoja
      titulo={
        <div className="flex items-center gap-3">
          <Portada tema={tema} size="md" />
          <div className="min-w-0">
            <h2 className="truncate font-display text-xl font-semibold text-white">{tema.titulo}</h2>
            <p className="truncate text-sm text-zinc-400">{datos}</p>
          </div>
        </div>
      }
      onCerrar={onCerrar}
    >
      <div className="mt-4 flex flex-col">
        <button type="button" onClick={() => onEncolar("sigue")} className={opcion}>
          <SigueIcon />
          Que siga
        </button>
        <button type="button" onClick={() => onEncolar("final")} className={opcion}>
          <AlFinalIcon />
          Al final de la cola
        </button>
        {enCola ? (
          <button type="button" onClick={onQuitar} className={opcion}>
            <CerrarIcon />
            Sacar de la cola
          </button>
        ) : null}
        <button type="button" onClick={onEditar} className={`${opcion} text-zinc-300`}>
          <EditarIcon />
          Editar
        </button>
      </div>
    </Hoja>
  );
}
