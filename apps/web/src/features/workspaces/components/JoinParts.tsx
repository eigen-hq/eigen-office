import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import type { InviteState, JoinPreview } from '@slider/shared';
import { appHome, appStart, useBackApp, useCurrentApp } from '@/lib/apps';
import { routes } from '@/lib/routes';
import { ApiError } from '@/lib/api-client';
import { useAuthProviders, useJoinWorkspace, useMe, useOtherAccounts } from '@/lib/api';
import { CenteredCard } from '@/shell/layouts/CenteredLayout';
import { Icon } from '@/components/icon';
import { LoginOptions } from '@/features/auth';
import { useAccountSwitch } from '../hooks/useAccountSwitch';
import { ROLE_HINTS, ROLE_LABELS } from '../lib/roles';
import { OtherAccounts } from './OtherAccounts';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { Spinner } from '@/components/ui/spinner';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';

/** Id of the join card's heading (`CenteredCard`), kept stable. */
const JOIN_TITLE_ID = 'join-title';

const CLOSED_COPY: Record<Exclude<InviteState, 'valid'>, { title: string; message: string }> = {
  expired: {
    title: 'Einladung abgelaufen',
    message:
      'Dieser Einladungslink gilt nicht mehr. Bitte die Person, die dich eingeladen hat, um einen neuen.',
  },
  revoked: {
    title: 'Einladung zurückgezogen',
    message:
      'Diese Einladung wurde zurückgezogen. Bitte um eine neue, falls du beitreten möchtest.',
  },
  used: {
    title: 'Einladung schon angenommen',
    message:
      'Diese Einladung wurde bereits verwendet. Bist du schon Mitglied, findest du den Workspace in der Workspace-Auswahl.',
  },
};

export function Invitation({
  token,
  preview,
  signedIn,
}: {
  token: string;
  preview: JoinPreview;
  signedIn: boolean;
}) {
  const role = <span className="font-medium text-fg">{ROLE_LABELS[preview.role]}</span>;
  const roleLine = preview.inviterName ? (
    <>
      {preview.inviterName} lädt dich als {role} ein.
    </>
  ) : (
    <>Du wirst als {role} eingeladen.</>
  );

  if (preview.state !== 'valid') {
    const copy = CLOSED_COPY[preview.state];
    return (
      <CenteredCard
        titleId={JOIN_TITLE_ID}
        icon={
          <WorkspaceMark
            name={preview.workspaceName}
            logoUrl={preview.workspaceLogoUrl}
            size={40}
          />
        }
        eyebrow={preview.workspaceName}
        title={copy.title}
        message={copy.message}
      >
        {signedIn && <StartLink />}
      </CenteredCard>
    );
  }

  return (
    <CenteredCard
      titleId={JOIN_TITLE_ID}
      icon={
        <WorkspaceMark name={preview.workspaceName} logoUrl={preview.workspaceLogoUrl} size={40} />
      }
      eyebrow="Einladung"
      title={preview.workspaceName}
      message={roleLine}
    >
      <div className="flex w-full flex-col gap-2 rounded-control bg-surface-1 px-4 py-3 text-left">
        <p className="flex items-center gap-2 text-body text-fg">
          <Badge variant="secondary">{ROLE_LABELS[preview.role]}</Badge>
          {ROLE_HINTS[preview.role]}
        </p>
        {preview.email && (
          <p className="flex items-center gap-2 text-xs text-fg-subtle">
            <Icon name="at" size={16} className="shrink-0" />
            Gilt nur für {preview.email}
          </p>
        )}
      </div>
      {signedIn ? (
        <JoinButton token={token} email={preview.email} auto />
      ) : (
        <SignInToJoin token={token} />
      )}
    </CenteredCard>
  );
}

/**
 * "Beitreten". `auto`: joins right away (BER-148) – whoever follows an invitation signed in, or
 * comes back from signing in through it, lands in the workspace without a question; the
 * button stays for errors (wrong account, workspace full).
 */
export function JoinButton({
  token,
  email = null,
  auto = false,
}: {
  token: string;
  /** The address the invitation is for; `null`: whoever has the link. */
  email?: string | null;
  auto?: boolean;
}) {
  const join = useJoinWorkspace(token);
  const navigate = useNavigate();
  // Into the workspace in the app last open, else in Cloud.
  const app = useCurrentApp();
  const user = useMe().data?.user;
  const others = useOtherAccounts(Boolean(user));
  const accounts = useAccountSwitch();
  const joinNow = () =>
    join.mutate(undefined, {
      onSuccess: ({ workspace }) => void navigate(appHome(app, workspace.id).to),
    });
  // Several accounts on this browser, and the invitation is not for the one in use: which one
  // joins is asked, never guessed.
  const several = (others.data?.length ?? 0) > 0;
  const forThisAccount = email !== null && email.toLowerCase() === user?.email.toLowerCase();
  const asks = several && !forThisAccount;
  const started = useRef(false);
  useEffect(() => {
    // Once per page: after a failed join the button is there to try again.
    if (!auto || started.current || others.isPending || asks) return;
    started.current = true;
    joinNow();
  });
  const wrongAccount = join.error instanceof ApiError && join.error.status === 403;
  const here = routes.join(token);

  return (
    <div className="flex w-full flex-col items-center gap-3">
      {join.error && (
        <Alert role="alert" variant="destructive" className="w-full">
          <Icon name="error" />
          <AlertDescription>{join.error.message}</AlertDescription>
        </Alert>
      )}
      {!wrongAccount && (
        <Button size="xl" isPending={join.isPending} onPress={joinNow} className="w-full">
          {join.isPending && <Spinner data-icon="inline-start" />}
          {asks && user ? `Als ${user.email} beitreten` : 'Beitreten'}
        </Button>
      )}
      {/* The other accounts signed in here – for an invitation by address only its own. */}
      {(asks || wrongAccount) && (
        <OtherAccounts to={here} only={email} label={(other) => `Als ${other} beitreten`} />
      )}
      {wrongAccount && (
        <Button
          size="xl"
          variant="outline"
          isDisabled={accounts.busy}
          onPress={() => accounts.addAccount(here)}
          className="w-full"
        >
          Mit anderem Konto anmelden
        </Button>
      )}
    </div>
  );
}

export function SignInToJoin({ token }: { token: string }) {
  const providers = useAuthProviders();
  return (
    <div className="flex w-full flex-col gap-3">
      <p className="text-body text-fg-subtle">Melde dich an, um beizutreten.</p>
      {providers.isPending ? (
        <Spinner className="mx-auto size-6 text-fg-subtle" />
      ) : providers.isError ? (
        <p className="text-sm text-danger">{providers.error.message}</p>
      ) : (
        <LoginOptions config={providers.data} returnTo={routes.join(token)} />
      )}
    </div>
  );
}

/** Below a join card: to the app one came from – opened from a mail, the start page. */
export function StartLink() {
  const start = appStart(useBackApp());
  return (
    <Link href={start.to} variant="underline" size="sm">
      {start.label}
    </Link>
  );
}
