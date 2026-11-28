import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { HueDot } from '@/components/ui/bits';
import { fmt, ago, mindLabel } from '@/lib/api';
import { navigate } from '@/lib/hooks';

const HEADERS = [
    ['rank', '#', null],
    ['creature', 'creature', null],
    ['species', 'species', null],
    ['gen', 'gen', 'generation — births since the founding pair'],
    ['fitness', 'fitness', null],
    ['killsChildren', 'kills ∙ children', 'kills / children'],
    ['age', 'age', 'ticks alive'],
    ['mind', 'mind', null],
    ['keeper', 'keeper', null],
    ['created', '', null],
];

export function CreatureTable({ creatures, rankOffset = 0, ranked = true }) {
    return (
        <Table>
            <TableHeader>
                <TableRow className="hover:bg-transparent">
                    {HEADERS.map(([key, label, tip]) => (
                        <TableHead key={key} title={tip ?? undefined} className={key === 'created' ? 'text-right' : ''}>
                            {ranked || key !== 'rank' ? label : ''}
                        </TableHead>
                    ))}
                </TableRow>
            </TableHeader>
            <TableBody>
                {creatures.map((c, i) => (
                    <TableRow
                        key={c.id}
                        className="cursor-pointer"
                        title="open creature page"
                        onClick={() => navigate(`#/c/${c.id}`)}
                    >
                        {ranked && <TableCell className="w-10 font-mono text-xs text-muted-foreground">#{rankOffset + i + 1}</TableCell>}
                        <TableCell>
                            <span className="flex items-center gap-2 font-medium">
                                <HueDot hue={c.hue} />
                                {c.name ?? `creature ${c.id}`}
                            </span>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{c.species ?? '—'}</TableCell>
                        <TableCell className="font-mono text-xs">g{c.generation}</TableCell>
                        <TableCell className="font-mono font-semibold">{fmt(c.fitness, 1)}</TableCell>
                        <TableCell className="font-mono text-xs">
                            {fmt(c.stats.kills)} ∙ {fmt(c.stats.children)}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{fmt(c.stats.age)}</TableCell>
                        <TableCell className="text-muted-foreground">{mindLabel(c.mindId)}</TableCell>
                        <TableCell>
                            {c.user ? (
                                <a
                                    href={`#/u/${c.user}`}
                                    className="text-primary/90 underline-offset-2 hover:underline"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    {c.user}
                                </a>
                            ) : (
                                <span className="text-muted-foreground italic">wild</span>
                            )}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">{ago(c.created)}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}
