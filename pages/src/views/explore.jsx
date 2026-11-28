import { useState } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, Badge } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { CreatureTable } from '@/components/creature-table';
import { Spinner, EmptyState, ErrorState } from '@/components/ui/bits';
import { api, fmt } from '@/lib/api';
import { useAsync } from '@/lib/hooks';

const SORTS = ['fitness', 'recent', 'oldest', 'kills', 'children', 'brain'];
const MIND_KEYS = ['neural', 'instinct', 'random', 'human', 'llm', 'jev'];

export function ExploreView({ me, params, onNavigate }) {
    const sort = params.get('sort') ?? 'fitness';
    const species = params.get('species') ?? '';
    const mind = params.get('mind') ?? '';
    const mine = params.get('mine') === '1' && !!me;

    const state = useAsync(async () => {
        const q = new URLSearchParams({ sort, limit: '100' });
        if (species) q.set('species', species);
        if (mind) q.set('mind', mind);
        if (mine) q.set('user', me.name);
        const [list, speciesList] = await Promise.all([api(`/api/creatures?${q}`), api('/api/species')]);
        return { list, speciesList };
    }, [sort, species, mind, mine, me?.name]);

    const [extra, setExtra] = useState(null); // accumulated load-more pages
    const [busy, setBusy] = useState(false);

    if (state.loading) return <Spinner label="consulting the ledger…" />;
    if (state.error) return <ErrorState message={state.error.message} onRetry={state.retry} />;

    const { list, speciesList } = state.data;
    const shown = extra ? [...list.creatures, ...extra] : list.creatures;

    const nav = (patch) => {
        const p = new URLSearchParams({ sort });
        const next = { species, mind, mine: mine ? '1' : '', ...patch };
        if (next.species) p.set('species', next.species);
        if (next.mind) p.set('mind', next.mind);
        if (next.mine) p.set('mine', '1');
        setExtra(null); // filters reset pagination
        onNavigate(`#/explore?${p}`);
    };

    const loadMore = async () => {
        setBusy(true);
        try {
            const q = new URLSearchParams({ sort, limit: '100', offset: String(shown.length) });
            if (species) q.set('species', species);
            if (mind) q.set('mind', mind);
            if (mine) q.set('user', me.name);
            const more = await api(`/api/creatures?${q}`);
            setExtra((e) => {
              const seen = new Set([...list.creatures, ...(e ?? [])].map((c) => c.id));
              return [...(e ?? []), ...more.creatures.filter((c) => !seen.has(c.id))];
            });
        } catch (err) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex flex-wrap items-baseline gap-3">
                    <CardTitle className="text-xl">Rankings</CardTitle>
                    <Badge variant="secondary">{fmt(list.total)} creatures</Badge>
                </div>
                <CardDescription>
                    Every published snapshot of evolution — fitness = 3·children + 2·kills + meals/10 + age/100.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <div className="mb-4 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">sort</span>
                    <Select value={sort} onValueChange={(v) => nav({ sort: v })}>
                        <SelectTrigger className="w-36">{sort}</SelectTrigger>
                        <SelectContent>
                            {SORTS.map((s) => (
                                <SelectItem key={s} value={s}>{s}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <span className="text-xs text-muted-foreground">species</span>
                    <Select value={species || 'any'} onValueChange={(v) => nav({ species: v === 'any' ? '' : v })}>
                        <SelectTrigger className="w-40">{species || 'any'}</SelectTrigger>
                        <SelectContent>
                            <SelectItem value="any">any</SelectItem>
                            {speciesList.species.map((s) => (
                                <SelectItem key={s.name} value={s.name}>{s.name} ({s.n})</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <span className="text-xs text-muted-foreground">mind</span>
                    <Select value={mind || 'any'} onValueChange={(v) => nav({ mind: v === 'any' ? '' : v })}>
                        <SelectTrigger className="w-32">{mind || 'any'}</SelectTrigger>
                        <SelectContent>
                            <SelectItem value="any">any</SelectItem>
                            {MIND_KEYS.map((m) => (
                                <SelectItem key={m} value={m}>{m}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    {me && (
                        <Button
                            variant={mine ? 'default' : 'secondary'}
                            size="sm"
                            onClick={() => nav({ mine: mine ? '' : '1' })}
                        >
                            only mine
                        </Button>
                    )}
                    <span className="ml-auto text-xs text-muted-foreground">
                        showing {fmt(shown.length)} of {fmt(list.total)}
                    </span>
                </div>

                {shown.length === 0 ? (
                    <EmptyState title="🧬" hint="empty registry — publish a creature from the game (inspector → 🏛 publish), or flip auto-publish on death." />
                ) : (
                    <>
                        <CreatureTable creatures={shown} />
                        {shown.length < list.total && (
                            <div className="mt-4 flex justify-center">
                                <Button variant="secondary" size="sm" onClick={loadMore} disabled={busy}>
                                    {busy ? '…' : `load more (${fmt(list.total - shown.length)} left)`}
                                </Button>
                            </div>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}
