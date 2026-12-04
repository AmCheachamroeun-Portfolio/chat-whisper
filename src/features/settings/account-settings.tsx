'use client';

import {
  EmailAuthProvider, GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup,
  sendPasswordResetEmail, updatePassword,
} from 'firebase/auth';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { TextField } from '@/components/ui/field';
import { authErrorMessage } from '@/features/auth/errors';
import { useSession } from '@/features/auth/session';
import { logOut } from '@/features/auth/sign-out';
import { goOffline } from '@/features/presence/presence';
import { auth } from '@/lib/firebase/client';
import { passwordSchema } from '@/lib/validation/schemas';
import { api } from '@/services/api';
import { toast } from '@/stores/toast';
import { Group, SettingsPage } from './settings-nav';

const usesPassword = () => !!auth().currentUser?.providerData.some((p) => p.providerId === 'password');

/** Confirms identity again, as required before sensitive changes. */
async function reauthenticate(password: string) {
  const user = auth().currentUser!;
  if (usesPassword()) await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, password));
  else await reauthenticateWithPopup(user, new GoogleAuthProvider());
  await user.getIdToken(true);
}

export function AccountSettings() {
  const email = useSession((s) => s.email);
  const [hasPassword] = useState(usesPassword);
  return (
    <SettingsPage title="Account">
      <Group>
        <dl className="divide-y divide-line">
          <div className="py-3.5"><dt className="text-[13px] text-faint">Email (private)</dt><dd className="[overflow-wrap:anywhere]">{email}</dd></div>
          <div className="py-3.5"><dt className="text-[13px] text-faint">Sign-in method</dt><dd>{hasPassword ? 'Email and password' : 'Google'}</dd></div>
        </dl>
      </Group>
      {hasPassword && <PasswordForm />}
      <SignOutEverywhere hasPassword={hasPassword} />
      <DeleteAccount hasPassword={hasPassword} />
    </SettingsPage>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Group title="Change password">
      <form className="space-y-4 py-4" onSubmit={async (e) => {
        e.preventDefault();
        const parsed = passwordSchema.safeParse(next);
        if (!parsed.success) return setError(parsed.error.issues[0]!.message);
        setBusy(true);
        setError('');
        try {
          await reauthenticate(current);
          await updatePassword(auth().currentUser!, next);
          setCurrent(''); setNext('');
          toast('Password changed');
        } catch (x) { setError(authErrorMessage(x)); }
        finally { setBusy(false); }
      }}>
        <TextField label="Current password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        <TextField label="New password" type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} error={error || undefined} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" loading={busy} disabled={!current || !next}>Update password</Button>
          <Button variant="ghost" size="sm" onClick={() => sendPasswordResetEmail(auth(), auth().currentUser!.email!).then(() => toast('Reset email sent'), (x) => setError(authErrorMessage(x)))}>Email me a reset link</Button>
        </div>
      </form>
    </Group>
  );
}

function SignOutEverywhere({ hasPassword }: { hasPassword: boolean }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setError('');
    try { await reauthenticate(password); }
    catch (e) { setError(authErrorMessage(e)); setBusy(false); return; }
    try {
      await api('/api/account/sessions', { method: 'DELETE' });
      await logOut();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Group title="Sessions">
      <div className="py-4">
        <p className="text-[14px] text-muted">Sign out on this device and every other one. Another device can stay signed in for up to an hour, until its current sign-in expires. Single devices can’t be signed out on their own.</p>
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => { setOpen(true); setPassword(''); setError(''); }}>Sign out of all devices…</Button>
      </div>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} title="Sign out of all devices?"
        footer={<>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="danger" size="sm" loading={busy} disabled={hasPassword && !password} onClick={() => void run()}>Sign out everywhere</Button>
        </>}>
        <div className="space-y-4">
          <p className="text-[14.5px] text-muted">Drafts and unsent messages on this device are removed. Push notifications stop on all your devices.{!hasPassword && ' You’ll be asked to confirm with Google.'}</p>
          {hasPassword && <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          {error && <p role="alert" className="text-[13.5px] text-danger">{error}</p>}
        </div>
      </Dialog>
    </Group>
  );
}

function DeleteAccount({ hasPassword }: { hasPassword: boolean }) {
  const [open, setOpen] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    setError('');
    try { await reauthenticate(password); }
    catch (e) { setError(authErrorMessage(e)); setBusy(false); return; }
    try {
      useSession.setState({ closing: true });
      await goOffline().catch(() => {});
      await api('/api/account', { method: 'DELETE' });
      await logOut('/');
    } catch (e) {
      useSession.setState({ closing: false });
      setError(`${(e as Error).message} Some data may already be removed. Try again to finish.`);
      setBusy(false);
    }
  };

  return (
    <Group title="Delete account">
      <div className="py-4">
        <p className="text-[14px] text-muted">Permanently removes your profile, username, contacts and settings, and takes you out of every conversation. Messages and files you already sent remain for the other people, shown as from a deleted account.</p>
        <Button variant="danger" size="sm" className="mt-4" onClick={() => setOpen(true)}>Delete account…</Button>
      </div>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} title="Delete your account?"
        footer={<>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="danger" size="sm" loading={busy} disabled={phrase.trim().toLowerCase() !== 'delete' || (hasPassword && !password)} onClick={() => void remove()}>Delete permanently</Button>
        </>}>
        <div className="space-y-4">
          <p className="text-[14.5px] text-muted">This can’t be undone.{!hasPassword && ' You’ll be asked to confirm with Google.'}</p>
          <TextField label="Type “delete” to confirm" autoCapitalize="none" autoComplete="off" value={phrase} onChange={(e) => setPhrase(e.target.value)} />
          {hasPassword && <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          {error && <p role="alert" className="text-[13.5px] text-danger">{error}</p>}
        </div>
      </Dialog>
    </Group>
  );
}
