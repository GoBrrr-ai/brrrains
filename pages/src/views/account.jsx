import { useState } from 'react';
import { toast } from 'sonner';
import { LogOut } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, Badge } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api, fmt } from '@/lib/api';

export function AccountView({ me, onMe }) {
    const [busy, setBusy] = useState(false);
    const [form, setForm] = useState({ name: '', pass: '' });

    const submit = async (endpoint, okMsg) => {
        setBusy(true);
        try {
            const { user } = await api(endpoint, { method: 'POST', body: { name: form.name.trim(), pass: form.pass } });
            toast.success(okMsg, { description: `keeper: ${user.name}` });
            onMe(user);
        } catch (err) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    };

    if (me) {
        return (
            <Card className="mx-auto max-w-lg">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-xl">🧑‍🔬 {me.name}</CardTitle>
                    <CardDescription>{fmt(me.creatures)} {me.creatures === 1 ? 'creature' : 'creatures'} bound to you in the registry</CardDescription>
                </CardHeader>
                <CardContent className="flex gap-2">
                    <Button variant="secondary" size="sm" asChild>
                        <a href="#/explore">see the rankings</a>
                    </Button>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                            await api('/api/logout', { method: 'POST' });
                            toast('logged out — the creatures wild on');
                            onMe(null);
                        }}
                    >
                        <LogOut /> log out
                    </Button>
                </CardContent>
            </Card>
        );
    }

    const canGo = form.name.trim().length >= 2 && form.pass.length >= 6;

    return (
        <div className="mx-auto grid max-w-3xl gap-4 md:grid-cols-2">
            <Card>
                <CardHeader>
                    <CardTitle>Register</CardTitle>
                    <CardDescription>an account binds the creatures you publish to you</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="r-name">keeper name</Label>
                        <Input id="r-name" placeholder="2–24 letters/digits/_/-" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="r-pass">password</Label>
                        <Input id="r-pass" type="password" placeholder="min 6" value={form.pass} onChange={(e) => setForm({ ...form, pass: e.target.value })} />
                    </div>
                    <Button
                        disabled={busy || !/^[a-zA-Z0-9_-]{2,24}$/.test(form.name.trim()) || form.pass.length < 6}
                        onClick={() => submit('/api/register', 'welcome, keeper')}
                    >
                        {busy ? '…' : 'create account'}
                    </Button>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Log in</CardTitle>
                    <CardDescription>the session is shared with the game by origin</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="l-name">keeper name</Label>
                        <Input
                            id="l-name"
                            value={form.name}
                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                            onKeyDown={(e) => e.key === 'Enter' && canGo && submit('/api/login', 'welcome back')}
                        />
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="l-pass">password</Label>
                        <Input
                            id="l-pass"
                            type="password"
                            value={form.pass}
                            onChange={(e) => setForm({ ...form, pass: e.target.value })}
                            onKeyDown={(e) => e.key === 'Enter' && canGo && submit('/api/login', 'welcome back')}
                        />
                    </div>
                    <Button
                        variant="secondary"
                        disabled={busy || !canGo}
                        onClick={() => submit('/api/login', 'welcome back')}
                    >
                        {busy ? '…' : 'log in'}
                    </Button>
                </CardContent>
            </Card>

            <Card className="md:col-span-2">
                <CardContent className="text-sm text-muted-foreground">
                    Publishing from the game inspector (🏛) attaches to this session automatically; anonymous publishes are <Badge variant="outline">wild</Badge>.
                </CardContent>
            </Card>
        </div>
    );
}
