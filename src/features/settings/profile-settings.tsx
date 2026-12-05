'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { TextArea, TextField } from '@/components/ui/field';
import { useUsernameAvailability } from '@/features/auth/auth-screens';
import { useSession } from '@/features/auth/session';
import { AvatarUpload } from '@/features/media/avatar-upload';
import { loadRestrictedBio, useBio } from '@/features/profile/bio';
import { loadProfile } from '@/features/profile/profiles';
import { ProfileShare } from '@/features/sharing/profile-share';
import { bioSchema, displayNameSchema, usernameSchema } from '@/lib/validation/schemas';
import { api } from '@/services/api';
import { toast, toastError } from '@/stores/toast';
import type { PublicProfile } from '@/types/models';
import { Group, SettingsPage } from './settings-nav';

const schema = z.object({ username: usernameSchema, displayName: displayNameSchema, bio: bioSchema });

export function ProfileSettings() {
  const profile = useSession((s) => s.profile!);
  const bio = useBio(profile);
  const save = async (body: Record<string, unknown>) => {
    await api('/api/profile', { method: 'PATCH', body });
    if (profile.bioVisibility === 'contacts') await loadRestrictedBio(profile.uid);
    void loadProfile(profile.uid, true);
  };
  return (
    <SettingsPage title="Profile">
      <Group>
        <div className="py-4">
          <AvatarUpload name={profile.displayName} seed={profile.uid} src={profile.avatarUrl} purpose="avatar" onChange={(avatarMediaId) => save({ avatarMediaId })} />
          <p className="mt-3 text-[13px] text-faint">Your photo is public: anyone with its link can view it.</p>
        </div>
      </Group>
      <ProfileForm profile={profile} bio={bio} save={save} />
      <ProfileShare profile={profile} className="w-full" />
    </SettingsPage>
  );
}

function ProfileForm({ profile, bio, save }: { profile: PublicProfile; bio: { text: string; known: boolean }; save: (body: Record<string, unknown>) => Promise<void> }) {
  const values = { username: profile.username, displayName: profile.displayName, bio: bio.text };
  const { register, handleSubmit, control, formState } = useForm({ resolver: zodResolver(schema), values, resetOptions: { keepDirtyValues: true } });
  const available = useUsernameAvailability(useWatch({ control, name: 'username' }) ?? '', profile.username);
  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit(async (next) => {
      try {
        // Text that couldn't be read is left exactly as it is.
        await save(bio.known ? next : { username: next.username, displayName: next.displayName });
        toast('Profile saved');
      }
      catch (e) { toastError(e); }
    })}>
      <TextField label="Display name" autoComplete="name" error={formState.errors.displayName?.message} {...register('displayName')} />
      <TextField label="Username" autoCapitalize="none" autoComplete="off" spellCheck={false}
        error={formState.errors.username?.message ?? (available === false ? 'That username is taken.' : undefined)}
        hint={available ? 'Available.' : 'People find you by this.'} {...register('username')} />
      <TextArea label="About" error={formState.errors.bio?.message} disabled={!bio.known}
        hint={!bio.known ? 'Loading your About text…' : profile.bioVisibility === 'contacts' ? 'Only your contacts can see this.' : undefined} {...register('bio')} />
      <Button type="submit" loading={formState.isSubmitting} disabled={!formState.isDirty || available === false}>Save changes</Button>
    </form>
  );
}
