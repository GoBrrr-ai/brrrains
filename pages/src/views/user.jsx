import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CreatureTable } from '@/components/creature-table';
import { Spinner, ErrorState } from '@/components/ui/bits';
import { api, fmt } from '@/lib/api';
import { useAsync } from '@/lib/hooks';

function Stat({ label, value }) {
    return (
        <div className="rounded-lg border border-border bg-white/[0.03] px-3 py-2">
            <b className="block font-mono text-base">{value}</b>
            <span className="text-[11px] text-muted-foreground">{label}</span>
        </div>
    );
}

export function UserView({ name }) {
    const state = useAsync(() => api(`/api/users/${encodeURIComponent(name)}`), [name]);

    if (state.loading) return <Spinner />;
    if (state.error) return <ErrorState message={state.error.message} onRetry={state.retry} />;
    const { user: u, top } = state.data;

    return (
        <div className="flex flex-col gap-4">
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-xl">🧑‍🔬 {u.name}</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <Stat label="creatures" value={fmt(u.creatures)} />
                    <Stat label="best fitness" value={fmt(u.best, 1)} />
                    <Stat label="kills" value={fmt(u.kills)} />
                    <Stat label="children" value={fmt(u.children)} />
                    <Stat label="keeper since" value={new Date(u.created).toLocaleDateString()} />
                </CardContent>
            </Card>
            <Card>
                <CardHeader>
                    <CardTitle className="text-base">best creatures</CardTitle>
                </CardHeader>
                <CardContent className="px-0 pb-2 [&_thead]:px-3 [&_tbody]:px-0">
                    <CreatureTable creatures={top} ranked={false} />
                </CardContent>
  </Card>
        </div>
    );
}
