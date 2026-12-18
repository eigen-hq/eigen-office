import type { ReactNode } from 'react';
import type { DomainWorkspace, PendingInvite } from '@slider/shared';
import { useNavigate } from 'react-router';
import { appHome, appTitle, useCurrentApp } from '@/lib/apps';
import { routes } from '@/lib/routes';
import { AppHeader } from '@/shell/AppHeader';
import { PageHeader } from '@/components/page-header';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { Icon } from '@/components/icon';
import { useAccount } from '@/features/auth';
import { CreateWorkspaceForm } from './CreateWorkspaceForm';
import { useAcceptPendingInvite, useJoinDomainWorkspace } from '../hooks/useJoinActions';
import { inviteDetails, memberCountLabel } from '../lib/join-labels';
import { ROLE_LABELS } from '../lib/roles';
import { FeaturedJoinCard } from './FeaturedJoinCard';
import { JoinByCodeForm } from './JoinByCodeForm';
import { JoinCard } from './JoinCard';
import { SpaceBackdrop } from './SpaceBackdrop';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { showToast, type ShowToast } from '@/components/ui/sonner';
import { IconTile } from '@/components/icon-tile';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

/**
 * Without a workspace (BER-130): join the company workspace of one's domain (BER-148), or join
 * by invitation – a pending e-mail invite, or a pasted link or code. Founding is only there
 * while the installation has none (`canCreateWorkspace`: it has one, the user 2026-12-15) –
 * signing up founds it right away, so this is mostly seen by people who were invited or whose
 * company opened it to their domain: then those are the page, wide cards, no frame.
 */
export function WorkspaceOnboarding() {
  const { user, pendingInvites, domainWorkspace, canCreateWorkspace } = useAccount();
  const navigate = useNavigate();
  // The new workspace opens in the app last open, else in Cloud – where the start page leads.
  const app = useCurrentApp();
  const firstName = user.name.split(/\s+/)[0] ?? user.name;
  const invited = pendingInvites.length > 0;
  const available = invited || domainWorkspace !== null;

  const byCode = (
    <Card role="region" aria-label="Mit Einladungslink beitreten" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="flex items-center gap-2">
          <Icon name="link" size={20} className="text-muted-foreground" />
          Mit Einladungslink beitreten
        </CardTitle>
        <CardDescription>
          Füge den Einladungslink oder -code ein, den du bekommen hast.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        <JoinByCodeForm onJoin={(token) => void navigate(routes.join(token))} />
      </CardContent>
    </Card>
  );

  if (available) {
    return (
      <Page>
        <PageHeader
          align="center"
          title={`Willkommen an Bord, ${firstName}`}
          subtitle={
            domainWorkspace
              ? `${domainWorkspace.name} ist schon unterwegs. Steig ein und teilt eure Dateien, Bereiche und Chats gemeinsam.`
              : 'Deine Crew wartet schon. Steig ein und teilt eure Dateien, Bereiche und Chats gemeinsam.'
          }
        />
        <ul aria-label="Workspaces zum Beitreten" className="flex flex-col gap-3">
          {domainWorkspace && <CompanyCard workspace={domainWorkspace} onError={showToast} />}
          {pendingInvites.map((invite) => (
            <InviteCard key={invite.id} invite={invite} onError={showToast} />
          ))}
        </ul>
        <p className="flex items-center gap-3 text-xs text-muted-foreground">
          <span aria-hidden className="contents">
            <Separator elementType="span" className="h-px w-auto flex-1" />
          </span>
          oder
          <span aria-hidden className="contents">
            <Separator elementType="span" className="h-px w-auto flex-1" />
          </span>
        </p>
        {byCode}
      </Page>
    );
  }

  // The installation has its workspace: in by invitation only.
  if (!canCreateWorkspace) {
    return (
      <Page narrow>
        <PageHeader
          align="center"
          title={`Willkommen an Bord, ${firstName}`}
          subtitle="Hier geht es mit einer Einladung weiter. Frag im Team nach dem Link und steig unten ein."
        />
        {byCode}
      </Page>
    );
  }

  return (
    <Page narrow>
      <PageHeader
        align="center"
        title={`Willkommen an Bord, ${firstName}`}
        subtitle="Starte den Workspace und teile Dateien, Bereiche und Chats mit deinem Team. Eingeladen? Dann steig unten mit dem Link ein."
      />
      <Card role="region" aria-label="Workspace erstellen" className="scroll-mt-4">
        <CardHeader>
          <CardTitle role="heading" aria-level={2} className="flex items-center gap-2">
            <Icon name="add" size={20} className="text-muted-foreground" />
            Workspace erstellen
          </CardTitle>
          <CardDescription>Du bist Admin und kannst danach dein Team einladen.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-(--card-spacing)">
          <CreateWorkspaceForm
            autoFocus
            onCreated={(workspace) => void navigate(appHome(app, workspace.id).to)}
          />
        </CardContent>
      </Card>
      <p className="flex items-center gap-3 text-xs text-muted-foreground">
        <span aria-hidden className="contents">
          <Separator elementType="span" className="h-px w-auto flex-1" />
        </span>
        oder
        <span aria-hidden className="contents">
          <Separator elementType="span" className="h-px w-auto flex-1" />
        </span>
      </p>
      {byCode}
    </Page>
  );
}

/** The company workspace of the viewer's domain: "Einsteigen" without an invitation. */
function CompanyCard({ workspace, onError }: { workspace: DomainWorkspace; onError: ShowToast }) {
  const { pending, join } = useJoinDomainWorkspace(workspace, { onError });
  return (
    <FeaturedJoinCard
      leading={<WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} size={64} />}
      title={workspace.name}
      subtitle={`@${workspace.domain} | ${memberCountLabel(workspace.memberCount)} an Bord`}
      action={
        <Button size="lg" isPending={pending} onPress={join} className="shadow-glow min-w-48">
          {pending && <Spinner data-icon="inline-start" />}
          Einsteigen
        </Button>
      }
    />
  );
}

/** An e-mail invitation to join. */
function InviteCard({ invite, onError }: { invite: PendingInvite; onError: ShowToast }) {
  const { pending, join } = useAcceptPendingInvite(invite, { onError });
  return (
    <JoinCard
      leading={
        <IconTile size={40}>
          <Icon name="personAdd" size={20} />
        </IconTile>
      }
      title={invite.workspaceName}
      badge={<Badge variant="secondary">{ROLE_LABELS[invite.role]}</Badge>}
      subtitle={inviteDetails(invite)}
      action={
        <Button size="lg" isPending={pending} onPress={join}>
          {pending && <Spinner data-icon="inline-start" />}
          Beitreten
        </Button>
      }
    />
  );
}

/**
 * The welcome page's frame: the dot grid under a starry sky with an orbit in the corner – the
 * website's space theme, as people come on board. `narrow` when founding is all there is.
 */
function Page({ narrow = false, children }: { narrow?: boolean; children: ReactNode }) {
  // The start page belongs to no app: the one last open, else Cloud.
  const app = useCurrentApp();
  return (
    <div className="dot-grid relative flex min-h-full flex-col">
      <title>{appTitle('Willkommen | Slider', app)}</title>
      <SpaceBackdrop />
      <AppHeader />
      <main className="relative flex flex-1 justify-center px-4 pt-[clamp(8px,6vh,72px)] pb-16">
        <div
          className={cn('flex w-full flex-col gap-6', narrow ? 'max-w-[456px]' : 'max-w-[600px]')}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
