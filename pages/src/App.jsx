import { Component, useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { Dna, GitCompareArrows, UserRound, Gamepad2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useHashRoute, bootHashFromPath } from '@/lib/hooks';
import { api } from '@/lib/api';
import { ExploreView } from '@/views/explore';
import { CreatureView } from '@/views/creature';
import { CompareView } from '@/views/compare';
import { UserView } from '@/views/user';
import { AccountView } from '@/views/account';

class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <Card className="mx-auto mt-10 max-w-lg">
          <CardHeader><CardTitle>💥 the registry stumbled</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {String(this.state.error?.message ?? this.state.error)}
          </CardContent>
        </Card>
      );
    }
    return this.props.children;
  }
}

const NAV = [
  ['#/explore', 'rankings', Dna],
  ['#/compare', 'compare', GitCompareArrows],
  ['#/account', 'account', UserRound],
];

function Header({ me, path }) {
  const active = (href) => path === href.slice(1) || (href === '#/explore' && path === '/');
  return (
    <header className="glass sticky top-0 z-40 mb-6 flex items-center gap-1 rounded-none border-x-0 border-t-0 px-4 py-2.5 sm:px-6">
      <a href="#/explore" className="mr-4 text-[15px] font-extrabold tracking-wide">
        <img src="/src/img/brrrains_typo_transparent_white.png" alt="brrrains" style={{ height: '1em', verticalAlign: '-0.12em', marginRight: 4 }} />
        <span className="font-medium text-primary">.sanctuary</span>
      </a>
      <nav className="flex items-center gap-1">
        {NAV.map(([href, label, Icon]) => (
          <a
            key={href}
            href={href}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors ${
              active(href) ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon className="size-3.5" /> {label}
            {href === '#/account' && me && <span className="text-primary">· {me.name}</span>}
          </a>
        ))}
      </nav>
      <a
        href="/"
        target="_blank"
        className="ml-auto flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
        title="the game — same server, canvas over there"
      >
        <Gamepad2 className="size-3.5" /> the game
    </a>
    </header>
  );
}

export default function App() {
  const { path, params } = useHashRoute();
  const [me, setMe] = useState(null);

  useEffect(() => {
    api('/api/me').then((d) => setMe(d.user)).catch(() => {});
  }, []);

  // keep /account etc in sync after login/logout
  const onMe = (user) => {
    setMe(user);
    if (user && path === '/account') location.hash = '#/explore';
  };

  let view;
  switch (path) {
    case '/': case '':
    case '/explore': view = <ExploreView me={me} params={path === '/explore' ? params : new URLSearchParams()} onNavigate={(h) => (location.hash = h)} />; break;
    case '/account': view = <AccountView me={me} onMe={onMe} />; break;
    default: {
      const m = path.match(/^\/c\/([\w-]+)/);
      const u = path.match(/^\/u\/([\w-]+)/);
      const cmp = path.match(/^\/compare\/([\w-]+)?\/?([\w-]+)?/);
      if (m) view = <CreatureView idRaw={m[1]} key={m[1]} />;
      else if (u) view = <UserView name={decodeURIComponent(u[1])} key={u[1]} />;
      else if (cmp) view = <CompareView key={`${cmp[1]}-${cmp[2]}`} aIdRaw={cmp[1]} bIdRaw={cmp[2]} />;
      else view = <NotFound />;
    }
  }

  return (
    <>
      <Header me={me} path={path} />
      <main className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <Boundary key={path}>{view}</Boundary>
      </main>
      <Toaster theme="dark" position="bottom-center" richColors closeButton />
    </>
  );
}

function NotFound() {
  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader><CardTitle>?</CardTitle></CardHeader>
      <CardContent className="flex gap-2">
        <Button size="sm" variant="secondary" asChild><a href="#/explore">← back to the rankings</a></Button>
      </CardContent>
    </Card>
  );
}

// boot: a path deep-link resolves once, then the hash rules.
if (!window.location.hash && window.location.pathname !== '/') {
  window.location.replace(`${window.location.pathname}${bootHashFromPath()}`);
}
