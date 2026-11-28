import { useCallback, useEffect, useRef, useState } from 'react';

/** Async loader with honest retry — load errors ≠ not-found (audit #20). */
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ loading: true });
  const disposer = useRef(null);
  const run = useCallback(() => {
    disposer.current?.();
    let alive = true;
    disposer.current = () => {
      alive = false;
    };
    setState({ loading: true });
    Promise.resolve()
      .then(fn)
      .then((data) => alive && setState({ data }))
      .catch((error) => alive && setState({ error }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    const cleanup = run();
    return () => disposer.current?.(); // last run's disposer, not just the first (CR)
  }, [run]);
  return { ...state, retry: run };
}

/** The hash is the single source of truth; path deep-links (/c/x, /user/y…) boot once. */
export function bootHashFromPath() {
  const path = window.location.pathname;
  let m;
  if ((m = path.match(/^\/c\/([\w-]+)/))) return `#/c/${m[1]}`;
  if ((m = path.match(/^\/user\/([\w-]+)/))) return `#/u/${m[1]}`;
  if ((m = path.match(/^\/compare\/([\w-]+)?\/?([\w-]+)?/))) return `#/compare/${m[1] ?? ''}${m[2] ? '/' + m[2] : ''}`;
  if (path === '/account') return '#/account';
  if (path === '/explore') return '#/explore';
  return '#/explore';
}

export function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash || bootHashFromPath());
  useEffect(() => {
    const on = () => setHash(window.location.hash || '#/explore');
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const [path, query] = hash.replace(/^#/, '').split('?');
  return { path: path || '/', params: new URLSearchParams(query ?? ''), hash };
}

export const navigate = (hash) => {
  window.location.hash = hash;
};
