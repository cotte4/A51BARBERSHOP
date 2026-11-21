"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDuracion } from "@/lib/estudio-reglas";
import { finDelSonido, normalizarFin, ondaEnBarras, RECORTE_MIN_SEG } from "@/lib/estudio-recorte";
import { analizarTema, CUADROS_POR_SEG } from "./_analisis";

// Recortar el final de un tema: se ve la onda entera, se arrastra la marca hasta donde tiene que
// terminar y se escucha cómo queda. No toca el MP3 (ver src/lib/estudio-recorte.ts).

const BARRAS = 120;
/** "Escuchar el final" arranca esto antes del corte. */
const PREVIA_SEG = 5;
const PASOS = [-1, -0.1, 0.1, 1];

type Props = {
  temaId: string;
  /** El corte elegido (null = sin recorte). */
  finSeg: number | null;
  onCambiar: (finSeg: number | null) => void;
  /** Para que no suenen dos cosas a la vez: pausa el player de la página. */
  onPausarPlayer: () => void;
  deshabilitado: boolean;
};

type Onda = { barras: number[]; duracion: number; sugerido: number | null };

/** Minutos, segundos y décimas: acá medio segundo importa. */
function formatFino(segundos: number): string {
  const minutos = Math.floor(segundos / 60);
  const resto = segundos - minutos * 60;
  return `${minutos}:${resto.toFixed(1).padStart(4, "0")}`;
}

export default function RecorteFinal({ temaId, finSeg, onCambiar, onPausarPlayer, deshabilitado }: Props) {
  const [abierto, setAbierto] = useState(finSeg !== null);
  const [onda, setOnda] = useState<Onda | null>(null);
  const [fallo, setFallo] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const pistaRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // La onda sale del mismo análisis que usa la nave (si el tema ya sonó, está en memoria).
  useEffect(() => {
    if (!abierto || onda) return;
    let vigente = true;
    void analizarTema(temaId).then((analisis) => {
      if (!vigente) return;
      if (!analisis) {
        setFallo(true);
        return;
      }
      setOnda({
        barras: ondaEnBarras(analisis.energia, BARRAS),
        duracion: analisis.energia.length / CUADROS_POR_SEG,
        sugerido: finDelSonido(analisis.energia, CUADROS_POR_SEG),
      });
    });
    return () => {
      vigente = false;
    };
  }, [abierto, onda, temaId]);

  const parar = () => {
    audioRef.current?.pause();
    setEscuchando(false);
  };
  // Al cerrar la hoja, que no quede sonando.
  useEffect(() => () => audioRef.current?.pause(), []);

  const duracion = onda?.duracion ?? 0;
  const fin = finSeg ?? duracion;
  const maximo = useMemo(() => Math.max(0.001, ...(onda?.barras ?? [])), [onda]);

  const poner = (segundos: number) => {
    if (!onda) return;
    parar();
    onCambiar(normalizarFin(Math.min(onda.duracion, Math.max(RECORTE_MIN_SEG, segundos)), onda.duracion));
  };

  const ponerDesdePuntero = (clientX: number) => {
    const pista = pistaRef.current;
    if (!pista || !onda) return;
    const caja = pista.getBoundingClientRect();
    poner(((clientX - caja.left) / caja.width) * onda.duracion);
  };

  const escuchar = () => {
    if (escuchando) {
      parar();
      return;
    }
    onPausarPlayer();
    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    const hasta = fin;
    audio.src = `/api/estudio/temas/${temaId}/audio`;
    audio.ontimeupdate = () => {
      if (audio.currentTime >= hasta) parar();
    };
    audio.onended = () => setEscuchando(false);
    audio.onerror = () => setEscuchando(false);
    audio.onloadedmetadata = () => {
      audio.currentTime = Math.max(0, hasta - PREVIA_SEG);
    };
    setEscuchando(true);
    void audio.play().catch(() => setEscuchando(false));
  };

  if (!abierto) {
    return (
      <button
        type="button"
        disabled={deshabilitado}
        onClick={() => setAbierto(true)}
        className="ghost-button rounded-[20px] px-4 py-2.5 text-left text-sm font-semibold disabled:opacity-60"
      >
        Recortar el final
        <span className="block text-xs font-normal text-zinc-400">Si quedó silencio de más al exportarlo</span>
      </button>
    );
  }

  return (
    <div className="panel-soft flex flex-col gap-3 rounded-[22px] p-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-zinc-300">Dónde termina</span>
        {onda ? (
          <span className="text-sm tabular-nums text-white">
            {formatFino(fin)}
            {finSeg !== null ? <span className="text-zinc-400"> · se cortan {formatDuracion(Math.round(duracion - fin))}</span> : null}
          </span>
        ) : null}
      </div>

      {fallo ? (
        <p className="text-sm text-amber-300">No se pudo leer el tema para dibujarlo. Probá de nuevo en un rato.</p>
      ) : !onda ? (
        <p className="text-sm text-zinc-400">Leyendo el tema…</p>
      ) : (
        <>
          {/* La onda: tocar o arrastrar pone el final. Lo que queda afuera se ve apagado. */}
          <div
            ref={pistaRef}
            role="slider"
            tabIndex={0}
            aria-label="Dónde termina el tema"
            aria-valuemin={RECORTE_MIN_SEG}
            aria-valuemax={Math.round(duracion)}
            aria-valuenow={Math.round(fin)}
            aria-valuetext={formatFino(fin)}
            onPointerDown={(evento) => {
              if (deshabilitado) return;
              evento.currentTarget.setPointerCapture(evento.pointerId);
              ponerDesdePuntero(evento.clientX);
            }}
            onPointerMove={(evento) => {
              if (evento.currentTarget.hasPointerCapture(evento.pointerId)) ponerDesdePuntero(evento.clientX);
            }}
            onKeyDown={(evento) => {
              if (evento.key === "ArrowLeft") poner(fin - (evento.shiftKey ? 1 : 0.1));
              if (evento.key === "ArrowRight") poner(fin + (evento.shiftKey ? 1 : 0.1));
            }}
            className="relative h-20 cursor-ew-resize touch-none select-none rounded-xl bg-zinc-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8cff59]/60"
          >
            <div className="absolute inset-0 flex items-center gap-px px-px">
              {onda.barras.map((valor, i) => {
                const adentro = ((i + 0.5) / onda.barras.length) * duracion <= fin;
                return (
                  <span
                    key={i}
                    className={`flex-1 rounded-full ${adentro ? "bg-[#8cff59]" : "bg-zinc-700"}`}
                    style={{ height: `${Math.max(4, (valor / maximo) * 100)}%` }}
                  />
                );
              })}
            </div>
            <span
              aria-hidden
              className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white"
              style={{ left: `${(fin / duracion) * 100}%` }}
            >
              <span className="absolute -top-1 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-white" />
              <span className="absolute -bottom-1 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-white" />
            </span>
          </div>

          {/* Ajuste fino: el dedo sobre la onda no llega a la décima. */}
          <div className="grid grid-cols-4 gap-2">
            {PASOS.map((paso) => (
              <button
                key={paso}
                type="button"
                disabled={deshabilitado}
                onClick={() => poner(fin + paso)}
                className="rounded-xl border border-zinc-700 py-2 text-sm tabular-nums text-zinc-200 hover:border-[#8cff59]/60 disabled:opacity-60"
              >
                {paso > 0 ? "+" : "−"}
                {Math.abs(paso)} s
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={deshabilitado} onClick={escuchar} className="ghost-button rounded-2xl px-4 py-2 text-sm font-semibold disabled:opacity-60">
              {escuchando ? "Parar" : "Escuchar el final"}
            </button>
            {onda.sugerido !== null && onda.sugerido !== finSeg ? (
              <button
                type="button"
                disabled={deshabilitado}
                onClick={() => poner(onda.sugerido ?? duracion)}
                className="rounded-2xl border border-zinc-700 px-4 py-2 text-sm text-zinc-200 hover:border-[#8cff59]/60 disabled:opacity-60"
              >
                Cortar donde empieza el silencio ({formatFino(onda.sugerido)})
              </button>
            ) : null}
            {finSeg !== null ? (
              <button
                type="button"
                disabled={deshabilitado}
                onClick={() => {
                  parar();
                  onCambiar(null);
                }}
                className="rounded-2xl px-4 py-2 text-sm text-zinc-400 hover:text-white"
              >
                Sin recorte
              </button>
            ) : null}
          </div>
          <p className="text-xs text-zinc-500">El archivo no se toca: se puede cambiar o sacar cuando quieran. Queda al tocar Guardar.</p>
        </>
      )}
    </div>
  );
}
