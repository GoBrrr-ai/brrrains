import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export function Separator({ className, ...props }) {
  return <div className={cn('h-px shrink-0 bg-border', className)} {...props} />;
}

/** The audit's honest empty / error / not-found states. */
export function EmptyState({ title, hint, children }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
      <div className="text-2xl">{title}</div>
      <div className="max-w-md text-sm text-muted-foreground">{hint}</div>
      {children}
    </div>
  );
}

export function ErrorState({ message, onRetry, backHref = '#/explore' }) {
  const isNotFound = /not found|no such|unknown/i.test(String(message ?? ''));
  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <CardTitle>{isNotFound ? '?' : '⚠︎ Turbulence'}</CardTitle>
        <CardDescription>{String(message ?? '')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {!isNotFound && (
          <Button size="sm" variant="secondary" onClick={onRetry}>
            retry
          </Button>
        )}
        <Button size="sm" variant="ghost" asChild>
          <a href={backHref}>← the rankings</a>
        </Button>
      </CardContent>
    </Card>
  );
}

export function Spinner({ label = 'loading…' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-24 text-muted-foreground">
      <span className="size-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function HueDot({ hue, className }) {
  return <span className={cn('inline-block size-2.5 rounded-full align-[-1px]', className)} style={{ background: `hsl(${hue ?? 0},70%,55%)` }} />;
}
