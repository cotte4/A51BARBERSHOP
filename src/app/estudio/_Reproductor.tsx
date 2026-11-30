"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { TemaEstudio } from "@/lib/estudio";
import {
  anteriorDeLaLista,
  armarCola,
  encolar as encolarEn,
  proximoTema,
  quitarDeCola,
  reordenarCola,
  segundosParaEscucha,
  siguenDeLaLista,
  type DondeEncolar,
} from "@/lib/estudio-lista";
import { duracionEscuchable } from "@/lib/estudio-recorte";
import { linkConTema, rutaAudio, temaDelSrc } from "./_audioSrc";
import { formatDuracion } from "@/lib/estudio-reglas";

const ARTISTA = "Was & Pinky";

// Aleatorio prendido o apagado: se recuerda en este navegador (si no hay almacenamiento, en memoria).
const CLAVE_ALEATORIO = "estudio:aleatorio";
const avisosAleatorio = new Set<() => void>();
let aleatorioEnMemoria: boolean | null = null;

function leerAleatorio(): boolean {
  if (aleatorioEnMemoria !== null) return aleatorioEnMemoria;
  try {
    return localStorage.getItem(CLAVE_ALEATORIO) === "1";
  } catch {
    return false;
  }
}

function guardarAleatorio(valor: boolean) {
  aleatorioEnMemoria = valor;
  try {
    localStorage.setItem(CLAVE_ALEATORIO, valor ? "1" : "0");
  } catch {
    // Navegación privada: queda en memoria hasta recargar.
  }
  avisosAleatorio.forEach((avisar) => avisar());
}

function suscribirAleatorio(avisar: () => void) {
  avisosAleatorio.add(avisar);
  return () => {
    avisosAleatorio.delete(avisar);
  };
}

// La cola manual ("Que siga" / "Al final"): es de este navegador, igual que el aleatorio.
const CLAVE_COLA = "estudio:cola";
const COLA_VACIA: string[] = [];
const avisosCola = new Set<() => void>();
let colaEnMemoria: string[] | null = null;

function leerColaManual(): string[] {
  if (colaEnMemoria !== null) return colaEnMemoria;
  try {
    const guardada: unknown = JSON.parse(localStorage.getItem(CLAVE_COLA) ?? "[]");
    colaEnMemoria = Array.isArray(guardada) ? guardada.filter((id): id is string => typeof id === "string") : COLA_VACIA;
  } catch {
    colaEnMemoria = COLA_VACIA;
  }
  return colaEnMemoria;
}

function guardarColaManual(cola: string[]) {
  colaEnMemoria = cola;
  try {
    localStorage.setItem(CLAVE_COLA, JSON.stringify(cola));
  } catch {
    // Navegación privada: queda en memoria hasta recargar.
  }
  avisosCola.forEach((avisar) => avisar());
}

function suscribirCola(avisar: () => void) {
  avisosCola.add(avisar);
  return () => {
    avisosCola.delete(avisar);
  };
}

// Los links firmados duran 6 h (src/lib/estudio.ts); uno pedido de antemano se usa si tiene menos de 5.
const LINK_USABLE_MS = 5 * 60 * 60 * 1000;

export function portadaUrl(tema: TemaEstudio) {
  return tema.tienePortada ? `/api/estudio/temas/${tema.id}/portada` : null;
}

export type Reproductor = ReturnType<typeof useReproductor>;

type Opciones = {
  /** Se llama una vez por pasada cuando un tema sonó lo suficiente para contar como escucha. */
  alEscuchar?: (id: string) => void;
  /** Al terminar el último tema vuelve a empezar la lista (jugando: la partida sigue de tema en tema). */
  repetir?: boolean;
};

/**
 * Un solo <audio> para toda la página. El primer play tiene que salir de un toque (iOS),
 * por eso `reproducir` llama a play() en el mismo handler. Pantalla bloqueada, Bluetooth y
 * auto se manejan con la Media Session.
 *
 * La cola sale de la lista que se veía al dar play (con su filtro y búsqueda), en orden o mezclada.
 */
export function useReproductor(temas: TemaEstudio[], { alEscuchar, repetir = false }: Opciones = {}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [actualId, setActualId] = useState<string | null>(null);
  const [sonando, setSonando] = useState(false);
  const [tiempo, setTiempo] = useState(0);
  const [duracion, setDuracion] = useState(0);
  const [contexto, setContexto] = useState<string[]>([]);
  const [cola, setCola] = useState<string[]>([]);
  // El último tema que sonó de la lista: desde ahí sigue cuando la cola manual se vacía.
  const [ancla, setAncla] = useState<string | null>(null);
  const manualGuardada = useSyncExternalStore(suscribirCola, leerColaManual, () => COLA_VACIA);
  const aleatorio =useSyncExternalStore(suscribirAleatorio, leerAleatorio, () => false);
  const reintentoRef = useRef(false);
  // Al recargar un link vencido, la posición se aplica recién cuando hay metadata.
  const retomarDesdeRef = useRef<number | null>(null);
  // Cuánto sonó de verdad el tema actual en esta pasada (adelantar no suma).
  const escuchaRef = useRef({ segundos: 0, ultimo: 0, contada: false });
  const alEscucharRef = useRef(alEscuchar);
  useEffect(() => {
    alEscucharRef.current = alEscuchar;
  }, [alEscuchar]);
  const repetirRef = useRef(repetir);
  useEffect(() => {
    repetirRef.current = repetir;
  }, [repetir]);

  const actual = temas.find((tema) => tema.id === actualId) ?? null;

  // Links firmados pedidos de antemano para el tema que sigue. Con la pantalla bloqueada, el cambio de
  // tema va directo al Blob: no pasa por la sesión (si el celu perdió la cookie, la ruta da 401 y el
  // audio se callaba) ni espera a que despierte la función.
  const linksRef = useRef(new Map<string, { link: string; pedidoEn: number }>());
  const pedirLink = useCallback(async (id: string) => {
    const guardado = linksRef.current.get(id);
    if (guardado && Date.now() - guardado.pedidoEn < LINK_USABLE_MS / 2) return;
    try {
      const res = await fetch(`${rutaAudio(id)}?link=1`, { cache: "no-store" });
      if (!res.ok) return;
      const { link } = (await res.json()) as { link?: string };
      if (link) linksRef.current.set(id, { link, pedidoEn: Date.now() });
    } catch {
      // Sin red: al cambiar de tema se usa la ruta propia, como antes.
    }
  }, []);

  const cargarYSonar = useCallback((id: string) => {
    const audio = audioRef.current;
    if (!audio) return;
    reintentoRef.current = false;
    escuchaRef.current = { segundos: 0, ultimo: 0, contada: false };
    // Lo que empieza a sonar sale de la cola manual, venga de donde venga.
    if (leerColaManual().includes(id)) guardarColaManual(quitarDeCola(leerColaManual(), id));
    setActualId(id);
    setTiempo(0);
    setDuracion(0);
    const guardado = linksRef.current.get(id);
    audio.src =
      guardado && Date.now() - guardado.pedidoEn < LINK_USABLE_MS ? linkConTema(guardado.link, id) : rutaAudio(id);
    void audio.play().catch(() => setSonando(false));
  }, []);

  const pausarOSeguir = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => setSonando(false));
    else audio.pause();
  }, []);

  /** Toca un tema de la lista. `lista` es lo que se veía (sus ids, en orden): de ahí sale la cola. */
  const reproducir = useCallback(
    (id: string, lista?: string[]) => {
      if (id === actualId) {
        pausarOSeguir();
        return;
      }
      const nuevoContexto = lista ?? (contexto.length > 0 ? contexto : temas.map((tema) => tema.id));
      setContexto(nuevoContexto);
      setCola(armarCola(nuevoContexto, id, aleatorio));
      setAncla(id);
      cargarYSonar(id);
    },
    [actualId, aleatorio, cargarYSonar, contexto, pausarOSeguir, temas]
  );

  /** El botón grande de la lista: arranca desde el primero (o uno al azar), o pausa si ya suena de acá. */
  const reproducirLista = useCallback(
    (lista: string[]) => {
      if (actualId && lista.includes(actualId)) {
        pausarOSeguir();
        return;
      }
      const nuevaCola = armarCola(lista, null, aleatorio);
      if (!nuevaCola[0]) return;
      setContexto(lista);
      setCola(nuevaCola);
      setAncla(nuevaCola[0]);
      cargarYSonar(nuevaCola[0]);
    },
    [actualId, aleatorio, cargarYSonar, pausarOSeguir]
  );

  const alternar = useCallback(() => {
    if (actualId) pausarOSeguir();
    else reproducirLista(temas.map((tema) => tema.id));
  }, [actualId, pausarOSeguir, reproducirLista, temas]);

  const alternarAleatorio = useCallback(() => {
    const nuevo = !aleatorio;
    guardarAleatorio(nuevo);
    // Lo que viene de la lista se rearma desde el ancla: mezclado, o en el orden de la lista. La cola
    // manual no se toca.
    if (contexto.length > 0) setCola(armarCola(contexto, ancla, nuevo));
  }, [aleatorio, ancla, contexto]);

  // Lo que todavía existe (si borran un tema, se saltea). El ancla se queda aunque la borren: marca
  // el lugar. Sin lista elegida (se tocó algo de la cola antes de dar play), vale el ranking entero.
  const existentes = useMemo(() => new Set(temas.map((tema) => tema.id)), [temas]);
  const colaViva = useMemo(
    () => (cola.length > 0 ? cola.filter((id) => existentes.has(id) || id === ancla) : temas.map((tema) => tema.id)),
    [ancla, cola, existentes, temas]
  );
  const colaManual = useMemo(() => manualGuardada.filter((id) => existentes.has(id)), [existentes, manualGuardada]);
  const siguenLista = useMemo(() => siguenDeLaLista(colaViva, ancla, 5), [ancla, colaViva]);
  const proximoId = proximoTema(colaManual, colaViva, ancla)?.id ?? null;
  const proximo = temas.find((tema) => tema.id === proximoId) ?? null;

  const siguiente = useCallback(() => {
    const proximo = proximoTema(colaManual, colaViva, ancla);
    if (proximo) {
      if (!proximo.deLaCola) setAncla(proximo.id);
      cargarYSonar(proximo.id);
      return;
    }
    // Terminó el último y hay que seguir: la lista vuelve a empezar (mezclada de nuevo si es aleatorio).
    if (repetirRef.current && colaViva.length > 0) {
      const nuevaCola = armarCola(contexto.length > 0 ? contexto : colaViva, null, aleatorio);
      if (nuevaCola[0]) {
        setCola(nuevaCola);
        setAncla(nuevaCola[0]);
        cargarYSonar(nuevaCola[0]);
        return;
      }
    }
    // Terminó el último: queda pausado al principio del mismo tema.
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
  }, [aleatorio, ancla, cargarYSonar, colaManual, colaViva, contexto]);

  const anterior = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    // Sonando uno de la cola manual, atrás está el último de la lista; si no, el anterior de la lista.
    const previo = ancla !== null && actualId !== ancla && existentes.has(ancla) ? ancla : anteriorDeLaLista(colaViva, ancla);
    if (previo) {
      setAncla(previo);
      cargarYSonar(previo);
    } else if (audio) audio.currentTime = 0;
  }, [actualId, ancla, cargarYSonar, colaViva, existentes]);

  const encolar = useCallback((id: string, donde: DondeEncolar) => guardarColaManual(encolarEn(leerColaManual(), id, donde)), []);
  const quitarDeLaCola = useCallback((id: string) => guardarColaManual(quitarDeCola(leerColaManual(), id)), []);
  const ordenarCola = useCallback((pedido: string[]) => guardarColaManual(reordenarCola(leerColaManual(), pedido)), []);
  const vaciarCola = useCallback(() => guardarColaManual([]), []);
  /** Desde la hoja: suena ya uno de la cola (al empezar sale de ella); la lista sigue después desde donde venía. */
  const saltarACola = cargarYSonar;
  /** Desde la hoja: suena ya uno de los que venían de la lista, y la lista sigue desde ese. */
  const saltarEnLista = useCallback(
    (id: string) => {
      setAncla(id);
      cargarYSonar(id);
    },
    [cargarYSonar]
  );

  const irA = useCallback((segundos: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(segundos)) return;
    audio.currentTime = Math.max(0, segundos);
    setTiempo(audio.currentTime);
  }, []);

  // Mientras suena uno, se pide el link del que sigue (y se renueva si quedó viejo).
  useEffect(() => {
    if (actualId && proximoId) void pedirLink(proximoId);
  }, [actualId, pedirLink, proximoId]);

  // Si borran el tema que está sonando, se para.
  useEffect(() => {
    if (actualId && !temas.some((tema) => tema.id === actualId)) {
      const audio = audioRef.current;
      audio?.pause();
      audio?.removeAttribute("src");
      setActualId(null);
      setSonando(false);
    }
  }, [actualId, temas]);

  // Recorte del final: dónde termina el tema que suena (null = hasta el final del archivo).
  const finRef = useRef<{ id: string; fin: number } | null>(null);
  useEffect(() => {
    finRef.current = actual && actual.finSeg !== null ? { id: actual.id, fin: actual.finSeg } : null;
  }, [actual]);

  // Eventos del <audio>. Los handlers que cambian de tema se leen de una ref para no re-suscribir.
  const siguienteRef = useRef(siguiente);
  useEffect(() => {
    siguienteRef.current = siguiente;
  }, [siguiente]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const posicion = () => {
      if (!("mediaSession" in navigator) || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
      // En la pantalla bloqueada también dura hasta el corte.
      const corte = finRef.current;
      const largo = corte && audio.src.includes(corte.id) ? Math.min(audio.duration, corte.fin) : audio.duration;
      try {
        navigator.mediaSession.setPositionState({
          duration: largo,
          position: Math.min(audio.currentTime, largo),
          playbackRate: audio.playbackRate,
        });
      } catch {
        // Algunos navegadores tiran si el estado no es válido todavía.
      }
    };

    const alSonar = () => {
      setSonando(true);
      if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
      posicion();
    };
    const alPausar = () => {
      setSonando(false);
      if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
      posicion();
    };
    const alAvanzar = () => {
      setTiempo(audio.currentTime);
      // Tema recortado: al llegar al corte termina, igual que si se acabara el archivo. Se avisa con
      // el mismo evento `ended`, así se enteran todos los que lo escuchan (este player y el juego).
      const corte = finRef.current;
      if (corte && !audio.paused && audio.currentTime >= corte.fin && audio.src.includes(corte.id)) {
        audio.dispatchEvent(new Event("ended"));
        return;
      }
      // Escucha: suma solo el avance normal (saltos de más de 1,5 s son adelantar o volver).
      const escucha = escuchaRef.current;
      const avance = audio.currentTime - escucha.ultimo;
      escucha.ultimo = audio.currentTime;
      if (escucha.contada || audio.paused || avance <= 0 || avance > 1.5) return;
      escucha.segundos += avance;
      const id = temaDelSrc(audio.src);
      if (id && escucha.segundos >= segundosParaEscucha(audio.duration || 0)) {
        escucha.contada = true;
        alEscucharRef.current?.(id);
      }
    };
    const alCargar = () => {
      if (retomarDesdeRef.current !== null) {
        audio.currentTime = retomarDesdeRef.current;
        retomarDesdeRef.current = null;
      }
      const largo = Number.isFinite(audio.duration) ? audio.duration : 0;
      const corte = finRef.current;
      setDuracion(corte && audio.src.includes(corte.id) ? Math.min(largo, corte.fin) : largo);
      posicion();
    };
    const alTerminar = () => {
      // Escucharlo de nuevo entero cuenta otra vez.
      escuchaRef.current = { segundos: 0, ultimo: 0, contada: false };
      siguienteRef.current();
    };
    // El link firmado vence a las 6 h: si falla, se pide uno nuevo y sigue desde donde estaba.
    const alFallar = () => {
      if (reintentoRef.current || !audio.getAttribute("src")) {
        setSonando(false);
        return;
      }
      reintentoRef.current = true;
      retomarDesdeRef.current = audio.currentTime;
      const id = temaDelSrc(audio.src);
      if (!id) return;
      linksRef.current.delete(id);
      audio.src = `${rutaAudio(id)}?r=${Date.now()}`;
      void audio.play().catch(() => setSonando(false));
    };

    audio.addEventListener("play", alSonar);
    audio.addEventListener("pause", alPausar);
    audio.addEventListener("timeupdate", alAvanzar);
    audio.addEventListener("loadedmetadata", alCargar);
    audio.addEventListener("durationchange", alCargar);
    audio.addEventListener("seeked", posicion);
    audio.addEventListener("ended", alTerminar);
    audio.addEventListener("error", alFallar);
    return () => {
      audio.removeEventListener("play", alSonar);
      audio.removeEventListener("pause", alPausar);
      audio.removeEventListener("timeupdate", alAvanzar);
      audio.removeEventListener("loadedmetadata", alCargar);
      audio.removeEventListener("durationchange", alCargar);
      audio.removeEventListener("seeked", posicion);
      audio.removeEventListener("ended", alTerminar);
      audio.removeEventListener("error", alFallar);
    };
  }, []);

  // Media Session: lo que se ve en la pantalla bloqueada y lo que mandan el parlante y el auto.
  useEffect(() => {
    if (!("mediaSession" in navigator) || !actual) return;
    const portada = portadaUrl(actual);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: actual.titulo,
      artist: ARTISTA,
      album: actual.genero ?? "A51",
      artwork: [
        portada
          ? { src: new URL(portada, window.location.href).href, sizes: "1024x1024" }
          : { src: new URL("/icon-512.png", window.location.href).href, sizes: "512x512", type: "image/png" },
      ],
    });
  }, [actual]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const audio = audioRef.current;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => void audio?.play()],
      ["pause", () => audio?.pause()],
      ["nexttrack", () => siguiente()],
      ["previoustrack", () => anterior()],
      ["seekto", (detalle) => irA(detalle.seekTime ?? 0)],
      ["seekforward", (detalle) => irA((audio?.currentTime ?? 0) + (detalle.seekOffset ?? 10))],
      ["seekbackward", (detalle) => irA((audio?.currentTime ?? 0) - (detalle.seekOffset ?? 10))],
    ];
    for (const [accion, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(accion, handler);
      } catch {
        // Acción no soportada en este navegador.
      }
    }
  }, [anterior, irA, siguiente]);

  return {
    audioRef,
    actual,
    sonando,
    tiempo,
    duracion,
    aleatorio,
    reproducir,
    reproducirLista,
    alternar,
    alternarAleatorio,
    siguiente,
    anterior,
    irA,
    /** Lo pedido con "Que siga" / "Al final", en orden. */
    colaManual,
    /** Los próximos de la lista, para cuando la cola manual se vacíe. */
    siguenLista,
    /** Lo que suena cuando termine el actual (null = nada). */
    proximo,
    encolar,
    quitarDeLaCola,
    ordenarCola,
    vaciarCola,
    saltarACola,
    saltarEnLista,
  };
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
      <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
      <rect x="6" y="5" width="4" height="14" rx="1.2" />
      <rect x="14" y="5" width="4" height="14" rx="1.2" />
    </svg>
  );
}

function SaltoIcon({ atras = false }: { atras?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`h-5 w-5 ${atras ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M6 6l9 6-9 6V6Z" strokeLinejoin="round" />
      <path d="M18 6v12" strokeLinecap="round" />
    </svg>
  );
}

export function Portada({ tema, size }: { tema: TemaEstudio; size: "sm" | "md" }) {
  const url = portadaUrl(tema);
  const clase = size === "sm" ? "h-12 w-12 rounded-xl text-lg" : "h-14 w-14 rounded-2xl text-xl";
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- link firmado privado, no pasa por next/image
    return <img src={url} alt="" className={`${clase} shrink-0 bg-zinc-800 object-cover`} />;
  }
  return (
    <span className={`${clase} flex shrink-0 items-center justify-center bg-zinc-800 font-display font-bold text-[#8cff59]`}>
      {tema.titulo.charAt(0).toUpperCase()}
    </span>
  );
}

function NaveIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
      <ellipse cx="12" cy="13" rx="9" ry="3" />
      <path d="M8 11.5a4 4 0 0 1 8 0" strokeLinecap="round" />
      <path d="M9 17l-1.5 3M15 17l1.5 3" strokeLinecap="round" />
    </svg>
  );
}

function PlaylistIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M4 6h12M4 11h12M4 16h6" strokeLinecap="round" />
      <path d="M14.5 14v6l5-3-5-3Z" strokeLinejoin="round" />
    </svg>
  );
}

export function ColaIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M4 7h16M4 12h10M4 17h7" strokeLinecap="round" />
      <path d="M17 13v6M14 16h6" strokeLinecap="round" />
    </svg>
  );
}

function SubirIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="m6 14 6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type BarraProps = {
  reproductor: Reproductor;
  /** Abre o cierra la nave a pantalla completa. */
  onNave: () => void;
  naveAbierta: boolean;
  /** En modo nave la barra se baja sola; queda una manija para sacarla. */
  escondida?: boolean;
  onMostrar?: () => void;
  /** true mientras el mouse, el dedo o el foco están en la barra: no se esconde en el medio de un uso. */
  onSostener?: (sostiene: boolean) => void;
  /** Jugando no hay manija: la barra no sale, y la manija tapaba el dedo que maneja la nave. */
  sinManija?: boolean;
  /** Abre la hoja "A continuación". */
  onCola: () => void;
};

/** Barra fija abajo: portada, título, controles y la línea de tiempo arrastrable. */
export function BarraReproductor({ reproductor, onNave, naveAbierta, escondida = false, onMostrar, onSostener, sinManija = false, onCola }: BarraProps) {
  const { audioRef, actual, sonando, tiempo, duracion, alternar, siguiente, anterior, irA, proximo, colaManual } = reproductor;

  return (
    <>
      <audio ref={audioRef} preload="metadata" />
      {actual && naveAbierta && !sinManija ? (
        <button
          type="button"
          onClick={onMostrar}
          aria-label="Mostrar los controles"
          tabIndex={escondida ? 0 : -1}
          className={`fixed bottom-[max(env(safe-area-inset-bottom),14px)] left-1/2 z-40 -translate-x-1/2 rounded-full border border-white/15 bg-zinc-950/55 px-5 py-1.5 text-zinc-300 backdrop-blur transition-opacity duration-300 hover:text-[#8cff59] ${
            escondida ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          <SubirIcon />
        </button>
      ) : null}
      {actual ? (
        <div
          inert={escondida}
          onPointerEnter={() => onSostener?.(true)}
          onPointerLeave={() => onSostener?.(false)}
          onFocus={() => onSostener?.(true)}
          onBlur={(evento) => {
            if (!evento.currentTarget.contains(evento.relatedTarget)) onSostener?.(false);
          }}
          className={`fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800 bg-zinc-950/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 backdrop-blur transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] ${
            escondida ? "translate-y-full" : ""
          }`}
        >
          <div className="mx-auto flex max-w-xl flex-col gap-2">
            {/* Lo que viene, siempre a la vista: tocarlo abre la cola. */}
            <button
              type="button"
              onClick={onCola}
              aria-label={proximo ? `Sigue ${proximo.titulo}. Ver la cola` : "Ver la cola"}
              className="-mt-1 flex items-center gap-2 rounded-xl px-1 py-1 text-left text-sm text-zinc-400 hover:text-white"
            >
              <ColaIcon />
              <span className="min-w-0 flex-1 truncate">
                {proximo ? (
                  <>
                    Sigue: <span className="font-semibold text-zinc-100">{proximo.titulo}</span>
                  </>
                ) : (
                  "No sigue nada"
                )}
              </span>
              {colaManual.length > 0 ? (
                <span className="shrink-0 rounded-full bg-[#8cff59]/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#8cff59]">
                  {colaManual.length} en cola
                </span>
              ) : null}
            </button>
            {/* En el celu el título se lleva todo el ancho que sobra (hasta dos renglones); con lugar, tres
                columnas iguales a los costados y los controles quedan en el centro exacto. */}
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <button type="button" onClick={onNave} aria-label={naveAbierta ? "Cerrar la nave" : "Ver la nave"} className="shrink-0">
                  <Portada tema={actual} size="md" />
                </button>
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-semibold leading-tight text-white sm:line-clamp-1 sm:text-base">{actual.titulo}</p>
                  <p className="hidden truncate text-sm text-zinc-400 sm:block">{ARTISTA}</p>
                </div>
              </div>
              <div className="flex items-center sm:gap-1">
                <button type="button" onClick={anterior} aria-label="Anterior" className="rounded-full p-2 text-zinc-300 hover:text-white">
                  <SaltoIcon atras />
                </button>
                <button
                  type="button"
                  onClick={alternar}
                  aria-label={sonando ? "Pausar" : "Reproducir"}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-[#8cff59] text-[#07130a]"
                >
                  {sonando ? <PauseIcon /> : <PlayIcon />}
                </button>
                <button type="button" onClick={siguiente} aria-label="Siguiente" className="rounded-full p-2 text-zinc-300 hover:text-white">
                  <SaltoIcon />
                </button>
              </div>
              <div className="flex justify-end">
                {/* En la nave, este mismo botón es la vuelta a la lista. */}
                <button
                  type="button"
                  onClick={onNave}
                  aria-label={naveAbierta ? "Volver a la playlist" : "Ver la nave"}
                  className={`flex items-center gap-1.5 rounded-full border p-2.5 text-sm font-semibold sm:px-3 sm:py-1.5 ${
                    naveAbierta
                      ? "border-white/20 text-zinc-100 hover:border-[#8cff59]/60 hover:text-[#8cff59]"
                      : "border-[#8cff59]/50 text-[#8cff59] hover:bg-[#8cff59]/10"
                  }`}
                >
                  {naveAbierta ? <PlaylistIcon /> : <NaveIcon />}
                  <span className="hidden sm:inline">{naveAbierta ? "Playlist" : "Nave"}</span>
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs tabular-nums text-zinc-400">
              <span className="w-9 text-right">{formatDuracion(tiempo)}</span>
              <input
                type="range"
                min={0}
                max={duracion || 0}
                step={0.1}
                value={Math.min(tiempo, duracion || 0)}
                onChange={(evento) => irA(Number(evento.target.value))}
                aria-label="Posición del tema"
                className="h-1 flex-1 cursor-pointer accent-[#8cff59]"
              />
              <span className="w-9">{formatDuracion(duracion || duracionEscuchable(actual))}</span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
