import { Text } from 'react-aria-components';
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
import { assignableRoles, roleHint, ROLE_LABELS } from '../lib/roles';
import { FieldError } from '@/components/ui/field';
import { type ShowToast } from '@/lib/toast';
import { UserAvatar } from '@/components/user-avatar';
import {
  SETTING_EDGE,
  SETTING_TRIGGER,
  SettingGroup,
  SettingRow,
  SettingValue,
} from '@/components/settings';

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
    <SettingGroup
      id="mitglieder"
      title="Mitglieder"
      named={false}
      note="Wer dazugehört und wer Admin ist, legt eure Firmen-Anmeldung fest."
    >
      {members.isLoadingError ? (
        <FieldError className="px-2">{members.error.message}</FieldError>
      ) : (
        <div role="list" aria-label="Mitglieder" className="flex flex-col gap-1">
          {list.map((member) => (
            <MemberRow
              key={member.userId}
              workspace={workspace}
              member={member}
              self={member.userId === userId}
              onNotify={onNotify}
            />
          ))}
        </div>
      )}
    </SettingGroup>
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
      { onError: (error) => onNotify(error.message, 'danger') },
    );
  };

  // At once, till the list has it – or the old one again where it was refused.
  const shown = updateRole.isPending ? updateRole.variables.role : member.role;

  return (
    // Searched for another, its row is not drawn: no gap for it either.
    <div role="listitem" className="empty:hidden">
      <SettingRow
        words={`${member.name} ${member.email} ${ROLE_LABELS[shown]}`}
        label={
          <>
            <UserAvatar author={{ ...member, type: 'owner' }} />
            {/* The name whole where it can be, the address gives way first. */}
            <span className="max-w-full min-w-0 shrink-0 truncate">
              {member.name}
              {self && <span className="text-muted-foreground"> (du)</span>}
            </span>
            <span className="min-w-0 truncate text-muted-foreground max-sm:hidden">
              {member.email}
            </span>
          </>
        }
      >
        {roles.length > 0 ? (
          <Select
            aria-label={`Rolle von ${member.name}`}
            className={SETTING_EDGE}
            isDisabled={updateRole.isPending}
            value={shown}
            onChange={(key) => pickRole(key as WorkspaceRole)}
          >
            <SelectTrigger className={SETTING_TRIGGER}>
              <SelectValue>{() => ROLE_LABELS[shown]}</SelectValue>
            </SelectTrigger>
            {/* What each may do is read where it is picked. */}
            <SelectContent placement="bottom end" className="w-80">
              <SelectGroup>
                {WORKSPACE_ROLES.filter((role) => roles.includes(role)).map((role) => (
                  <SelectItem key={role} id={role} textValue={ROLE_LABELS[role]}>
                    <span className="flex flex-col whitespace-normal">
                      <Text slot="label">{ROLE_LABELS[role]}</Text>
                      <Text slot="description" className="text-muted-foreground">
                        {roleHint(role, workspace)}
                      </Text>
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : (
          <SettingValue>{ROLE_LABELS[member.role]}</SettingValue>
        )}
      </SettingRow>
    </div>
  );
}
