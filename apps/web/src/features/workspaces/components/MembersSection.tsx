import type { Workspace, WorkspaceMember, WorkspaceRole } from '@slider/shared';
import { WORKSPACE_ROLES } from '@slider/shared';
import { useMembers, useUpdateMemberRole } from '@/lib/api';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { assignableRoles, ROLE_HINTS, ROLE_LABELS } from '../lib/roles';
import { FieldError } from '@/components/ui/field';
import { type ShowToast } from '@/lib/toast';
import { UserAvatar } from '@/components/user-avatar';
import { Empty } from '@/components/ui/empty';
import { Spinner } from '@/components/ui/spinner';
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

/**
 * Members with their roles. Who belongs and who is admin is the company login's to say (its admin
 * group): admins change the others' roles below admin, nobody is invited or removed here.
 */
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
  const list = members.data ?? [];

  return (
    <Card role="region" aria-label="Mitglieder" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Mitglieder
        </CardTitle>
        <CardDescription>
          Wer in diesem Workspace mit Dateien, Bereichen und Chats arbeitet. Wer dazugehört und wer
          Admin ist, legt eure Firmen-Anmeldung fest.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        {members.isPending ? (
          <Empty aria-busy>
            <Spinner />
          </Empty>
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
                onNotify={onNotify}
              />
            ))}
          </ItemGroup>
        )}

        <dl className="grid gap-x-4 gap-y-2 text-xs sm:grid-cols-[auto_1fr]">
          {WORKSPACE_ROLES.toReversed().map((role) => (
            <div key={role} className="contents">
              <dt className="font-medium text-muted-foreground">{ROLE_LABELS[role]}</dt>
              <dd className="text-muted-foreground max-sm:mb-1">{ROLE_HINTS[role]}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function MemberRow({
  workspace,
  member,
  self,
  onNotify,
}: {
  workspace: Workspace;
  member: WorkspaceMember;
  self: boolean;
  onNotify: ShowToast;
}) {
  // One mutation per row: a shared one only calls back for its latest `mutate`, so a quick
  // second role change would swallow the first one's error.
  const updateRole = useUpdateMemberRole(workspace.id);
  // Admin is the company login's admin group: nobody is made or unmade admin by hand.
  const roles: WorkspaceRole[] =
    member.role === 'admin'
      ? []
      : assignableRoles(workspace.role).filter((role) => role !== 'admin');

  const pickRole = (role: WorkspaceRole) => {
    if (role === member.role) return;
    updateRole.mutate(
      { userId: member.userId, role },
      {
        onSuccess: () => onNotify(`${member.name} ist jetzt ${ROLE_LABELS[role]}`),
        onError: (error) => onNotify(error.message, 'danger'),
      },
    );
  };

  return (
    <Item role="listitem" size="sm" className="flex-nowrap">
      <ItemMedia>
        <UserAvatar author={{ ...member, type: 'owner' }} size="default" />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="max-w-full min-w-0">
          <span className="truncate">
            {member.name}
            {self && <span className="font-normal text-muted-foreground"> (du)</span>}
          </span>
        </ItemTitle>
        <ItemDescription className="line-clamp-none truncate">{member.email}</ItemDescription>
      </ItemContent>
      <ItemActions>
        {roles.length > 0 ? (
          <Select
            aria-label={`Rolle von ${member.name}`}
            // Phones: as wide as the longest role, so the name keeps the room.
            className="shrink-0 sm:w-32"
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
          <span className="flex shrink-0 justify-end sm:w-32">
            <Badge variant="secondary">{ROLE_LABELS[member.role]}</Badge>
          </span>
        )}
      </ItemActions>
    </Item>
  );
}
