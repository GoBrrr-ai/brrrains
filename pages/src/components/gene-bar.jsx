import { GENE_NAMES, RANGES } from '~root/src/core/genome.js';
import { cn } from '@/lib/utils';

/**
 * One gene, honestly scaled: value/range printed, blue overlay = the opponent in
 * compare mode (audit #16 — a bar without a scale is decoration).
 */
export function GeneBars({ genes, compareGenes = null, className }) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {GENE_NAMES.map((name, i) => {
        const [lo, hi] = RANGES[name] ?? [0, 1];
        const f = (x) => Math.max(0, Math.min(1, (x - lo) / (hi - lo || 1)));
        const v = genes?.[i] ?? 0;
        const c = compareGenes?.[i];
        return (
          <div key={name} className="grid grid-cols-[92px_1fr] items-center gap-3 sm:grid-cols-[92px_1fr_84px]" title={`${name}: ${v?.toFixed(2)} on ${lo}…${hi}`}>
            <span className="truncate text-xs text-muted-foreground">{name}</span>
            <div className="relative h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${f(v) * 100}%` }} />
              {c != null && (
                <div className="absolute inset-y-0 left-0 rounded-full bg-secondary-foreground/50" style={{ width: `${f(c) * 100}%` }} />
              )}
            </div>
            <span className="hidden font-mono text-xs text-foreground/80 sm:block">
              {(+v).toFixed(2)}
              <span className="text-muted-foreground"> / {hi}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

export { GENE_NAMES };
