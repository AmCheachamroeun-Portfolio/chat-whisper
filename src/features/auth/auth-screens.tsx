'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup,
} from 'firebase/auth';
import { MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { TextArea, TextField } from '@/components/ui/field';
import { auth } from '@/lib/firebase/client';
import { bioSchema, createProfileSchema, displayNameSchema, emailSchema, passwordSchema, usernameSchema } from '@/lib/validation/schemas';
import { api } from '@/services/api';
import { toastError } from '@/stores/toast';
import { authErrorMessage } from './errors';
import { useSession } from './session';
import { logOut } from './sign-out';

function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-7">
      <h1 className="text-[27px] leading-tight font-bold">{title}</h1>
      {children && <p className="mt-2 text-muted">{children}</p>}
    </div>
  );
}

const FormError = ({ message }: { message: string }) =>
  message ? <p role="alert" className="rounded-control bg-danger-soft px-3 py-2.5 text-[14px] text-danger">{message}</p> : null;

const linkClass = 'font-medium text-accent-text underline-offset-2 hover:underline';

function GoogleButton({ onError }: { onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button
        variant="secondary" className="w-full" loading={busy}
        onClick={async () => {
          setBusy(true);
          onError('');
          try { await signInWithPopup(auth(), new GoogleAuthProvider()); }
          catch (e) { onError(authErrorMessage(e)); }
          finally { setBusy(false); }
        }}
      >
        <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden="true">
          <path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.2-4.7 3.2-8z" />
          <path fill="#34A853" d="M12 23c2.9 0 5.4-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1-3.7 1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z" />
          <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8z" />
          <path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
        </svg>
        Continue with Google
      </Button>
      <div className="my-5 flex items-center gap-3 text-[13px] text-faint" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" />
      </div>
    </>
  );
}

const signInSchema = z.object({ email: emailSchema, password: z.string().min(1, 'Enter your password.') });

export function SignInForm() {
  const [error, setError] = useState('');
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(signInSchema), defaultValues: { email: '', password: '' } });
  const submit = handleSubmit(async ({ email, password }) => {
    setError('');
    try { await signInWithEmailAndPassword(auth(), email, password); }
    catch (e) { setError(authErrorMessage(e)); }
  });
  return (
    <>
      <Heading title="Welcome back">Sign in to pick up your conversations.</Heading>
      <GoogleButton onError={setError} />
      <form onSubmit={submit} noValidate className="space-y-4">
        <TextField label="Email" type="email" autoComplete="email" error={formState.errors.email?.message} {...register('email')} />
        <TextField label="Password" type="password" autoComplete="current-password" error={formState.errors.password?.message} {...register('password')} />
        <div className="text-right text-[13.5px]"><Link href="/reset-password" className={linkClass}>Forgot password?</Link></div>
        <FormError message={error} />
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>Sign in</Button>
      </form>
      <p className="mt-6 text-center text-[14px] text-muted">New here? <Link href="/sign-up" className={linkClass}>Create an account</Link></p>
    </>
  );
}

const signUpSchema = z.object({ email: emailSchema, password: passwordSchema });

export function SignUpForm() {
  const [error, setError] = useState('');
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(signUpSchema), defaultValues: { email: '', password: '' } });
  const submit = handleSubmit(async ({ email, password }) => {
    setError('');
    try {
      const { user } = await createUserWithEmailAndPassword(auth(), email, password);
      await sendEmailVerification(user).catch(() => {});
    } catch (e) { setError(authErrorMessage(e)); }
  });
  return (
    <>
      <Heading title="Create your account">It takes about a minute.</Heading>
      <GoogleButton onError={setError} />
      <form onSubmit={submit} noValidate className="space-y-4">
        <TextField label="Email" type="email" autoComplete="email" error={formState.errors.email?.message} {...register('email')} />
        <TextField label="Password" type="password" autoComplete="new-password" hint="At least 8 characters, with a letter and a number." error={formState.errors.password?.message} {...register('password')} />
        <FormError message={error} />
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>Create account</Button>
      </form>
      <p className="mt-6 text-center text-[14px] text-muted">Already have an account? <Link href="/sign-in" className={linkClass}>Sign in</Link></p>
    </>
  );
}

export function ResetPasswordForm() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(z.object({ email: emailSchema })), defaultValues: { email: '' } });
  const submit = handleSubmit(async ({ email }) => {
    setError('');
    try { await sendPasswordResetEmail(auth(), email); setSent(true); }
    catch (e) {
      // Do not reveal whether an address has an account.
      if ((e as { code?: string }).code === 'auth/user-not-found') setSent(true);
      else setError(authErrorMessage(e));
    }
  });
  return (
    <>
      <Heading title="Reset your password">
        {sent ? 'If an account exists for that address, a reset link is on its way. Check your spam folder too.' : 'We’ll email you a link to choose a new one.'}
      </Heading>
      {!sent && (
        <form onSubmit={submit} noValidate className="space-y-4">
          <TextField label="Email" type="email" autoComplete="email" error={formState.errors.email?.message} {...register('email')} />
          <FormError message={error} />
          <Button type="submit" className="w-full" loading={formState.isSubmitting}>Send reset link</Button>
        </form>
      )}
      <p className="mt-6 text-center text-[14px]"><Link href="/sign-in" className={linkClass}>Back to sign in</Link></p>
    </>
  );
}

export function VerifyEmailPanel() {
  const email = useSession((s) => s.email);
  const [cooldown, setCooldown] = useState(0);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState('');

  const check = useCallback(async () => {
    const user = auth().currentUser;
    if (!user) return false;
    await user.reload();
    // A fresh token carries the verified claim that the security rules check.
    if (user.emailVerified) await user.getIdToken(true);
    return user.emailVerified;
  }, []);

  useEffect(() => {
    const onFocus = () => void check().catch(() => {});
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [check]);

  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  return (
    <>
      <MailCheck className="mb-5 size-9 text-accent-text" strokeWidth={1.4} aria-hidden="true" />
      <Heading title="Check your email">
        Open the verification link sent to <strong className="font-semibold text-ink [overflow-wrap:anywhere]">{email}</strong>, then come back here.
      </Heading>
      <div className="space-y-3">
        <Button className="w-full" loading={checking} onClick={async () => {
          setChecking(true);
          setNotice('');
          try { if (!(await check())) setNotice('Not verified yet. Open the link in the email first.'); }
          catch (e) { setNotice(authErrorMessage(e)); }
          finally { setChecking(false); }
        }}>I’ve verified my email</Button>
        <Button variant="secondary" className="w-full" disabled={cooldown > 0} onClick={async () => {
          try {
            await sendEmailVerification(auth().currentUser!);
            setCooldown(60);
            setNotice('Sent. It can take a minute to arrive.');
          } catch (e) { setNotice(authErrorMessage(e)); }
        }}>{cooldown ? `Resend in ${cooldown}s` : 'Resend email'}</Button>
        <Button variant="ghost" className="w-full" onClick={() => void logOut()}>Use a different account</Button>
        <p aria-live="polite" className="text-center text-[14px] text-muted">{notice}</p>
      </div>
    </>
  );
}

/** Debounced availability check. The server transaction remains the real guarantee. */
export function useUsernameAvailability(username: string, current?: string) {
  const [result, setResult] = useState<{ name: string; available: boolean } | null>(null);
  const parsed = usernameSchema.safeParse(username);
  const name = parsed.success && parsed.data !== current ? parsed.data : null;
  useEffect(() => {
    if (!name) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<{ available: boolean }>(`/api/username?username=${name}`, { signal: controller.signal })
        .then((r) => setResult({ name, available: r.available }))
        .catch(() => {});
    }, 450);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [name]);
  return name && result?.name === name ? result.available : null;
}

const onboardingSchema = createProfileSchema.extend({ displayName: displayNameSchema, bio: bioSchema });

export function OnboardingForm() {
  const { register, handleSubmit, control, formState } = useForm({
    resolver: zodResolver(onboardingSchema),
    defaultValues: { username: '', displayName: auth().currentUser?.displayName ?? '', bio: '' },
  });
  const available = useUsernameAvailability(useWatch({ control, name: 'username' }));
  const submit = handleSubmit(async (values) => {
    try { await api('/api/profile', { body: values }); }
    catch (e) { toastError(e); }
  });
  return (
    <>
      <Heading title="Set up your profile">This is what other people see. Your email stays private.</Heading>
      <form onSubmit={submit} noValidate className="space-y-4">
        <TextField
          label="Username" autoComplete="off" autoCapitalize="none" spellCheck={false}
          error={formState.errors.username?.message ?? (available === false ? 'That username is taken.' : undefined)}
          hint={available ? 'Available.' : 'People find you by this. Letters, numbers and underscores.'}
          {...register('username')}
        />
        <TextField label="Display name" autoComplete="name" error={formState.errors.displayName?.message} {...register('displayName')} />
        <TextArea label="About (optional)" error={formState.errors.bio?.message} {...register('bio')} />
        <Button type="submit" className="w-full" loading={formState.isSubmitting} disabled={available === false}>Continue</Button>
        <Button variant="ghost" className="w-full" onClick={() => void logOut()}>Sign out</Button>
      </form>
    </>
  );
}
