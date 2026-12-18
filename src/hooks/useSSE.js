import { useEffect, useRef, useState } from "react";

/**
 * Hook de consommation d'un flux SSE (EventSource) de télémétrie live.
 * Ne crashe jamais si le flux est indisponible : expose un statut de connexion
 * et laisse l'appelant décider quoi afficher ("n/a", message, etc).
 *
 * @param {string} url - ex: "/api/stream"
 * @param {object} opts
 * @param {number} opts.maxSamples - taille du buffer glissant conservé
 * @returns {{ samples: any[], last: any|null, connected: boolean, error: string|null }}
 */
export function useSSE(url, { maxSamples = 300 } = {}) {
  const [samples, setSamples] = useState([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(null);
  const bufferRef = useRef([]);

  useEffect(() => {
    if (!url) return undefined;

    let es;
    let retryTimer;
    let cancelled = false;

    const connect = () => {
      try {
        es = new EventSource(url);
      } catch {
        setError("Flux temps réel indisponible");
        return;
      }

      es.onopen = () => {
        if (cancelled) return;
        setConnected(true);
        setError(null);
      };

      es.onmessage = (evt) => {
        if (cancelled) return;
        let payload;
        try {
          payload = JSON.parse(evt.data);
        } catch {
          return; // message mal formé, on ignore silencieusement
        }
        const next = [...bufferRef.current, payload].slice(-maxSamples);
        bufferRef.current = next;
        setSamples(next);
      };

      es.onerror = () => {
        if (cancelled) return;
        setConnected(false);
        setError("Connexion au flux perdue, nouvelle tentative...");
        es.close();
        retryTimer = setTimeout(connect, 3000);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (es) es.close();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [url, maxSamples]);

  return {
    samples,
    last: samples.length ? samples[samples.length - 1] : null,
    connected,
    error,
  };
}

export default useSSE;
