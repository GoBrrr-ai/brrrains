import { Slot } from '@radix-ui/react-slot';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }) {
  return <div className={cn('glass rounded-xl text-card-foreground', className)} {...props} />;
}
export function CardHeader({ className, ...props }) {
  return <div className={cn('flex flex-col gap-1.5 p-5 pb-3', className)} {...props} />;
}
export function CardTitle({ className, ...props }) {
  return <h3 className={cn('font-semibold leading-none tracking-tight', className)} {...props} />;
}
export function CardDescription({ className, ...props }) {
  return <p className={cn('text-sm text-muted-foreground', className)} {...props} />;
}
export function CardContent({ className, ...props }) {
  return <div className={cn('p-5 pt-2', className)} {...props} />;
}
export function CardFooter({ className, ...props }) {
  return <div className={cn('flex items-center p-5 pt-0', className)} {...props} />;
}

export function Badge({ className, variant = 'default', asChild = false, ...props }) {
  const variants = {
    default: 'bg-primary/15 text-primary border-primary/30',
    secondary: 'bg-secondary text-secondary-foreground border-border',
    outline: 'text-muted-foreground border-border',
    destructive: 'bg-destructive/15 text-destructive border-destructive/30',
  };
  const Comp = asChild ? Slot : 'span';
  return (
    <Comp
      className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium', variants[variant], className)}
      {...props}
    />
  );
}
