import { toast } from 'sonner';
import { Link2, Globe, Download, GitCompareArrows } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, Badge } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BrainCanvas } from '@/components/brain-canvas';
import { GeneBars } from '@/components/gene-bar';
import { Spinner, ErrorState, HueDot } from '@/components/ui/bits';
import { api, fmt, ago, dnaOf, downloadJson, numId, mindLabel } from '@/lib/api';
import { useAsync, navigate } from '@/lib/hooks';

function Stat({ label, value }) {
    return (
        <div className="rounded-lg border border-border bg-white/[0.03] px-3 py-2">
            <b className="block font-mono text-base">{value}</b>
            <span className="text-[11px] text-muted-foreground">{label}</span>
        </div>
    );
}

export function CreatureView({ idRaw }) {
    const id = numId(idRaw);
    const state = useAsync(async () => {
        const [{ creature }, pool] = await Promise.all([
            api(`/api/creatures/${id}`),
            api('/api/creatures?limit=12&sort=fitness'),
        ]);
        return { c: creature, pool: pool.creatures };
    }, [id]);

    if (state.loading) return <Spinner />;
    if (state.error) return <ErrorState message={state.error.message} onRetry={state.retry} />;
    const { c, pool } = state.data;

    const copySeed = async () => {
        const link = `${location.origin}/index.html#dna=${dnaOf(c)}`;
        try {
            await navigator.clipboard.writeText(link);
            toast.success('seed-link copied — paste it anywhere to start a dynasty', { description: link });
        } catch {
            toast.info('copy blocked — the link is in the address bar of the seeded world', { description: link });
            window.prompt('Copy the seed-link:', link);
        }
    };

    return (
        <div className="flex flex-col gap-4">
            <Card>
                <CardHeader>
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="flex items-center gap-2 text-xl font-semibold">
                            <HueDot hue={c.hue} className="size-3.5" />
                            {c.name ?? `creature ${c.id}`}
                        </h1>
                        <Badge variant="secondary">{c.species ?? 'unclassified'} · g{c.generation}</Badge>
                        <Badge variant="outline">{mindLabel(c.mindId)}</Badge>
                        {c.user ? (
                            <Badge variant="outline" asChild>
                                <a href={`#/u/${c.user}`}>keeper: {c.user}</a>
                              </Badge>
                        ) : (
                            <Badge variant="outline">wild</Badge>
                        )}
                        <span className="ml-auto text-xs text-muted-foreground">
                            published {ago(c.created)} · world-tick {fmt(c.tick)}
                        </span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                        <Stat label="fitness" value={fmt(c.fitness, 1)} />
                        <Stat label="age (ticks)" value={fmt(c.stats.age)} />
                        <Stat label="children" value={fmt(c.stats.children)} />
                        <Stat label="kills" value={fmt(c.stats.kills)} />
                        <Stat label="meals" value={fmt(c.stats.meals)} />
                        <Stat label="distance" value={fmt(c.stats.dist)} />
                        <Stat label="brain conns" value={fmt(c.brainComplexity)} />
                    </div>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={copySeed}>
                        <Link2 /> copy seed-link
                    </Button>
                    <Button size="sm" variant="secondary" asChild>
                        <a href={`/index.html#dna=${dnaOf(c)}`} target="_blank" rel="noreferrer">
                            <Globe /> seed into a world
                        </a>
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => downloadJson(`brrrains-${c.id}.json`, c)}>
                        <Download /> archive.json
                    </Button>
                    <Select onValueChange={(other) => other && navigate(`#/compare/${c.id}/${other}`)}>
                        <SelectTrigger className="h-8 w-56 text-xs">
                            <span className="flex items-center gap-2"><GitCompareArrows className="size-3.5" /> compare with…</span>
                        </SelectTrigger>
                        <SelectContent>
                            {pool.filter((x) => x.id !== c.id).map((x) => (
                                <SelectItem key={x.id} value={String(x.id)}>
                                    #{x.id} {x.name ?? ''} · {fmt(x.fitness, 1)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </CardContent>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">🧠 brain</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <BrainCanvas brain={c.brain} />
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">🧬 genome</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <GeneBars genes={c.genes} />
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
