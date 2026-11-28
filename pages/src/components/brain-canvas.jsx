import { useEffect, useRef } from 'react';
import { renderBrainInto } from '~root/src/ui/brainview.js';
import { cn } from '@/lib/utils';

/** Rehydrate a stored brain JSON into the shape the renderer expects.

 * The sanctuary stores the v3 N-layer representation — `W[]/B[]/h[]`, the
 * exact shape `src/ui/brainview.js` paints. It is NOT the pre-r10 w1/w2/w3
 * handrolled shape an earlier revision of this bridge assumed (which crashed
 * every creature page: Float32Array.from(undefined)). Ancient snapshots
 * without `W` degrade to the no-network placeholder — honest, not broken. */
export const normalizeBrain = (b) => {
  if (!b || !Array.isArray(b.W)) return null;
  return {
    obs: b.obs,
    mem: b.mem,
    h: b.h ?? [],
    W: b.W.map((w) => Float32Array.from(w ?? [])),
    B: (b.B ?? []).map((x) => Float32Array.from(x ?? [])),
    memW: b.memW ? Float32Array.from(b.memW) : new Float32Array(0),
  };
};

/**
 * The same neuron painter the game's inspector uses — the audit's demand that the
 * registry render brains *identically*. Backing store tracks displayed size, so
 * labels stay legible; dormant (no activations) for archived creatures.
 */
export function BrainCanvas({ brain, className, live = true }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    const b = normalizeBrain(brain);
    if (!cv) return;
    if (!b) {
      // legacy/shapeless snapshot: the renderer's own empty-state, not a blank
      // canvas — a placeholder that never renders is a lie (delta CR, IMP 1)
      cv.width = 1120; cv.height = 760;
      renderBrainInto(cv, null, 0, { emptyText: 'mind keeps no network (legacy snapshot)' });
      return;
    }

    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = cv.clientWidth || 560;
      const h = Math.round(w * 0.68);
      const W = Math.round(w * dpr), H = Math.round(h * dpr);
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
        cv.style.height = `${h}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(cv);

    let raf;
    const loop = (t) => {
      if (!cv.isConnected) return; // view swapped — stop the loop
      if (!document.hidden) renderBrainInto(cv, b, live ? t : 0);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [brain, live]);

  if (!brain) {
    return (
      <div className={cn('flex min-h-40 items-center justify-center rounded-xl border border-border text-sm text-muted-foreground', className)}>
        mind keeps no network (instinct / random / human)
      </div>
    );
  }
  return <canvas ref={ref} className={cn('w-full rounded-xl border border-border', className)} />;
}
