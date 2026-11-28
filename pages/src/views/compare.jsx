import { Card, CardContent, CardHeader, CardTitle, Badge } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import { BrainCanvas } from '@/components/brain-canvas';
import { GeneBars } from '@/components/gene-bar';
import { Spinner, ErrorState } from '@/components/ui/bits';
import { api, fmt, numId } from '@/lib/api';
import { useAsync } from '@/lib/hooks';

function Delta({ label, a, b, d = 0 }) {
    const diff = b - a;
    return (
        <TableRow>
            <TableCell className="w-44 text-muted-foreground">{label}</TableCell>
            <TableCell className="w-28 text-right font-mono text-xs">{fmt(a, d)}</TableCell>
            <TableCell className="w-28 text-right font-mono text-xs">
                <span className={diff > 0 ? 'text-primary' : diff < 0 ? 'text-destructive' : 'text-muted-foreground'}>
                    {diff >= 0 ? '+' : ''}
                    {fmt(diff, d)}
                </span>
            </TableCell>
            <TableCell className="text-right font-mono text-xs">{fmt(b, d)}</TableCell>
        </TableRow>
    );
}

export function CompareView({ aIdRaw, bIdRaw }) {
    const aId = aIdRaw ? numId(aIdRaw) : null;
    const bId = bIdRaw ? numId(bIdRaw) : null;

    const state = useAsync(async () => {
        const pool = await api('/api/creatures?limit=50');
        const load = async (id) => (id ? (await api(`/api/creatures/${id}`)).creature : null);
        return { pool: pool.creatures, a: await load(aId), b: await load(bId) };
    }, [aId, bId]);

    if (state.loading) return <Spinner />;
    if (state.error) return <ErrorState message={state.error.message} onRetry={state.retry} />;
    const { pool, a, b } = state.data;

    const shared = a && b ? a.genes.filter((g, i) => Math.abs(g - b.genes[i]) < 0.02).length : 0;

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-xl">Compare</CardTitle>
            </CardHeader>
            <CardContent>
                <div className="mb-6 flex flex-wrap items-center gap-3">
                    <Select value={aId ?? ''} onValueChange={(v) => (v ? (location.hash = `#/compare/${v}/${bId ?? ''}`) : null)}>
                        <SelectTrigger className="w-64">{a ? `#${a.id} ${a.name ?? ''} · ${fmt(a.fitness, 1)}` : 'A…'}</SelectTrigger>
                        <SelectContent>
                            {pool.map((x) => (
                                <SelectItem key={x.id} value={String(x.id)}>#{x.id} {x.name ?? ''} · {fmt(x.fitness, 1)}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <span className="text-sm text-muted-foreground">vs</span>
                    <Select value={bId ?? ''} onValueChange={(v) => (v ? (location.hash = `#/compare/${aId ?? ''}/${v}`) : null)}>
                        <SelectTrigger className="w-64">{b ? `#${b.id} ${b.name ?? ''} · ${fmt(b.fitness, 1)}` : 'B…'}</SelectTrigger>
                        <SelectContent>
                            {pool.map((x) => (
                                <SelectItem key={x.id} value={String(x.id)}>#{x.id} {x.name ?? ''} · {fmt(x.fitness, 1)}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                {!a || !b ? (
                    <div className="py-10 text-center text-sm text-muted-foreground">
                        {aId && bId ? 'creature not found — it may be unpublished; pick two from the rankings.' : 'pick two creatures — the overlay on each gene bar is the opponent.'}
                    </div>
                ) : (
                    <>
                        <div className="grid gap-4 lg:grid-cols-2">
                            {[a, b].map((c, idx) => (
                                <div key={idx} className="flex flex-col gap-2">
                                    <h3 className="flex items-center gap-2 font-semibold">
                                        {c.name ?? `#${c.id}`}
                                        <Badge variant={idx === 0 ? 'default' : 'secondary'}>fitness {fmt(c.fitness, 1)}</Badge>
                                    </h3>
                                    <BrainCanvas brain={c.brain} />
                                </div>
                            ))}
                        </div>
                        <h3 className="mt-6 mb-2 text-sm font-semibold text-muted-foreground">
                            genome — the faint bar is the opponent
                        </h3>
                        <div className="grid gap-x-8 lg:grid-cols-2">
                            <GeneBars genes={a.genes} compareGenes={b.genes} />
                            <GeneBars genes={b.genes} compareGenes={a.genes} className="hidden lg:flex" />
                        </div>
                        <h3 className="mt-6 mb-2 text-sm font-semibold text-muted-foreground">life</h3>
                        <Table>
                            <TableBody>
                                <Delta label="fitness" a={a.fitness} b={b.fitness} d={1} />
                                <Delta label="age" a={a.stats.age} b={b.stats.age} />
                                <Delta label="children" a={a.stats.children} b={b.stats.children} />
                                <Delta label="kills" a={a.stats.kills} b={b.stats.kills} />
                                <Delta label="meals" a={a.stats.meals} b={b.stats.meals} />
                                <Delta label="distance" a={a.stats.dist} b={b.stats.dist} />
                                <Delta label="brain connections" a={a.brainComplexity} b={b.brainComplexity} />
                            </TableBody>
                        </Table>
                        <div className="mt-3 text-xs text-muted-foreground">
                            shared: {shared}/16 genes near-identical (&lt;0.02 delta)
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );
}
