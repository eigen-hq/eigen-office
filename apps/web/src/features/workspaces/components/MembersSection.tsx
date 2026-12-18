import type { Workspace, WorkspaceMember, WorkspaceRole } from '@slider/shared';
import { WORKSPACE_ROLES } from '@slider/shared';
import { useState } from 'react';
import { useAuthProviders, useMembers, useRemoveMember, useUpdateMemberRole } from '@/lib/api';
import { useAccount } from '@/features/auth';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  assignableRoles,
  canRemoveMember,
  CREATOR_HINT,
  CREATOR_LABEL,
  canManageMembers,
  isLastAdmin,
  ROLE_HINTS,
  ROLE_LABELS,
} from '../lib/roles';
import { INVITE_SECTION_ID } from '../lib/invites';
import { InviteForm, InviteList } from './Invites';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';
import { FieldError } from '@/components/ui/field';
import { type ShowToast } from '@/components/ui/sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { UserAvatar } from '@/components/user-avatar';
import { LoadingState } from '@/components/loading-state';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import {
  ItemGroup,
  Item,
  ItemContent,
  ItemTitle,
  ItemMedia,
  ItemDescription,
  ItemActions,
} from '@/components/ui/item';

/** Members with their roles; admins invite (first row), change roles and remove people. */
export function MembersSection({
  workspace,
  userId,
  onNotify,
}: {
  workspace: Workspace;
  userId: string;
  onNotify: ShowToast;
}) {
  const members = useMembers(workspace.id);
  const remove = useRemoveMember(workspace.id);
  const [removing, setRemoving] = useState<WorkspaceMember | null>(null);
  const list = members.data ?? [];
  const adminCount = list.filter((member) => member.role === 'admin').length;
  // Where the login provider runs the accounts nobody is invited; in the company workspace it
  // also decides who belongs and who is admin.
  const managed = useAuthProviders().data?.managed ?? false;
  const company = useAccount().companyWorkspace === workspace.id;
  const canInvite = canManageMembers(workspace.role) && !managed;

  return (
    <Card
      id={canInvite ? INVITE_SECTION_ID : undefined}
      role="region"
      aria-label="Mitglieder"
      className="scroll-mt-4"
    >
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Mitglieder
        </CardTitle>
        <CardDescription>
          {canInvite
            ? 'Wer in diesem Workspace mit Dateien, Bereichen und Chats arbeitet. Einladungen per E-Mail und Links gelten 7 Tage.'
            : 'Wer in diesem Workspace mit Dateien, Bereichen und Chats arbeitet.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        {canInvite && <InviteForm workspace={workspace} onNotify={onNotify} />}
        {members.isPending ? (
          <LoadingState />
        ) : members.isLoadingError ? (
          <FieldError>{members.error.message}</FieldError>
        ) : (
          <ItemGroup>
            {list.map((member) => (
              <MemberRow
                key={member.userId}
                workspace={workspace}
                member={member}
                self={member.userId === userId}
                adminCount={adminCount}
                company={company}
                onRemove={() => setRemoving(member)}
                onNotify={onNotify}
              />
            ))}
          </ItemGroup>
        )}

        {canInvite && <InviteList workspace={workspace} onNotify={onNotify} />}

        <dl className="grid gap-x-4 gap-y-2 rounded-control bg-surface-1 px-4 py-3 text-xs sm:grid-cols-[auto_1fr]">
          {WORKSPACE_ROLES.toReversed().map((role) => (
            <div key={role} className="contents">
              <dt className="font-medium text-fg-muted">{ROLE_LABELS[role]}</dt>
              <dd className="text-fg-subtle max-sm:mb-1">{ROLE_HINTS[role]}</dd>
            </div>
          ))}
          <dt className="font-medium text-fg-muted">{CREATOR_LABEL}</dt>
          <dd className="text-fg-subtle">{CREATOR_HINT}</dd>
        </dl>

        <ConfirmDialog
          open={removing !== null}
          onClose={() => {
            setRemoving(null);
            remove.reset();
          }}
          title={removing ? `${removing.name} entfernen?` : ''}
          description="Die Person verliert den Zugriff auf die Dateien, Bereiche und Chats dieses Workspace. Was sie in Bereiche gelegt und geschrieben hat, bleibt erhalten."
          confirmLabel="Entfernen"
          pending={remove.isPending}
          // In the dialog: a toast would sit behind its backdrop.
          error={remove.error?.message}
          onConfirm={() =>
            removing &&
            remove.mutate(
              { userId: removing.userId },
              {
                onSuccess: () => {
                  onNotify(`${removing.name} entfernt`);
                  setRemoving(null);
                },
              },
            )
          }
        />
      </CardContent>
    </Card>
  );
}

function MemberRow({
  workspace,
  member,
  self,
  adminCount,
  company,
  onRemove,
  onNotify,
}: {
  workspace: Workspace;
  member: WorkspaceMember;
  self: boolean;
  adminCount: number;
  /** The company workspace: the provider's admin group makes admins, nobody is removed. */
  company: boolean;
  onRemove: () => void;
  onNotify: ShowToast;
}) {
  // One mutation per row: a shared one only calls back for its latest `mutate`, so a quick
  // second role change would swallow the first one's error.
  const updateRole = useUpdateMemberRole(workspace.id);
  const lastAdmin = isLastAdmin(member.role, adminCount);
  const roles =
    lastAdmin || (company && member.role === 'admin')
      ? []
      : assignableRoles(workspace.role).filter((role) => !company || role !== 'admin');

  // Giving up one's own admin role can only be undone by another admin: ask first.
  const [demoting, setDemoting] = useState<WorkspaceRole | null>(null);

  const changeRole = (role: WorkspaceRole) =>
    updateRole.mutate(
      { userId: member.userId, role },
      {
        onSuccess: () => onNotify(`${member.name} ist jetzt ${ROLE_LABELS[role]}`),
        onError: (error) => onNotify(error.message, 'danger'),
      },
    );
  const pickRole = (role: WorkspaceRole) => {
    if (role === member.role) return;
    if (self && canManageMembers(member.role) && !canManageMembers(role)) setDemoting(role);
    else changeRole(role);
  };

  return (
    <>
      <Item role="listitem" size="sm" className="flex-nowrap">
        <ItemMedia>
          <UserAvatar author={{ ...member, type: 'owner' }} size={32} />
        </ItemMedia>
        <ItemContent className="min-w-0 gap-0">
          <ItemTitle className="max-w-full min-w-0 text-body">
            <span className="truncate">
              <>
                {member.name}
                {self && <span className="font-normal text-fg-subtle"> (du)</span>}
              </>
            </span>
            {member.isCreator && (
              <span title={CREATOR_HINT} className="flex">
                <Badge variant="info">{CREATOR_LABEL}</Badge>
              </span>
            )}
          </ItemTitle>
          <ItemDescription className="line-clamp-none truncate">{member.email}</ItemDescription>
        </ItemContent>
        <ItemActions>
          {roles.length > 0 ? (
            <Select
              aria-label={`Rolle von ${member.name}`}
              // Phones: as wide as the longest role, so the name keeps the room.
              className="shrink-0 sm:w-[120px]"
              isDisabled={updateRole.isPending}
              value={member.role}
              onChange={(key) => pickRole(key as WorkspaceRole)}
            >
              <SelectTrigger size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {WORKSPACE_ROLES.filter((role) => roles.includes(role)).map((role) => (
                    <SelectItem key={role} id={role}>
                      {ROLE_LABELS[role]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          ) : (
            <span
              className="flex shrink-0 justify-end sm:w-[120px]"
              title={lastAdmin ? 'Der einzige Admin – ernenne zuerst jemand anderen.' : undefined}
            >
              <Badge variant="secondary">{ROLE_LABELS[member.role]}</Badge>
            </span>
          )}
        </ItemActions>
        <ItemActions className="w-8 shrink-0 justify-end">
          {!self && !company && canRemoveMember(workspace.role) && (
            <Button
              size="icon"
              aria-label={`${member.name} entfernen`}
              onPress={onRemove}
              variant="ghost"
              title={`${member.name} entfernen`}
            >
              <Icon name="close" />
            </Button>
          )}
        </ItemActions>
      </Item>
      <ConfirmDialog
        open={demoting !== null}
        onClose={() => {
          setDemoting(null);
          updateRole.reset();
        }}
        title={demoting ? `Selbst ${ROLE_LABELS[demoting]} werden?` : ''}
        description={`Du bist danach kein Admin von „${workspace.name}“ mehr und kannst keine Mitglieder mehr verwalten. Zurück geht es nur, wenn dich ein anderer Admin wieder ernennt.`}
        confirmLabel={demoting ? `${ROLE_LABELS[demoting]} werden` : ''}
        pending={updateRole.isPending}
        // In the dialog: a toast would sit behind its backdrop.
        error={updateRole.error?.message}
        onConfirm={() => {
          const role = demoting;
          if (!role) return;
          updateRole.mutate(
            { userId: member.userId, role },
            {
              onSuccess: () => {
                onNotify(`Du bist jetzt ${ROLE_LABELS[role]}`);
                setDemoting(null);
              },
            },
          );
        }}
      />
    </>
  );
}
