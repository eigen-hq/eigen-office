import { Text } from 'react-aria-components';
import type { Workspace, WorkspaceMember, WorkspaceRole } from '@slider/shared';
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
import { type ShowToast } from '@/lib/toast';
import { UserAvatar } from '@/components/user-avatar';
import { PanelNote, PanelRow } from '@/components/panel';
import { SETTING_EDGE, SettingGroup, SettingValue, useSettingHit } from '@/components/settings';
import { pageRowsClass } from '@/lib/page-row';
import { t } from '@/lib/i18n';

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
      title={t('Mitglieder')}
      note={t('Wer dazugehört und wer Admin ist, legt eure Firmen-Anmeldung fest.')}
    >
      {members.isLoadingError ? (
        <PanelNote>{members.error.message}</PanelNote>
      ) : (
        <div role="list" aria-label={t('Mitglieder')} className={pageRowsClass}>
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
  const roles = member.role === 'admin' ? [] : assignableRoles(workspace.role);

  const pickRole = (role: WorkspaceRole) => {
    if (role === member.role) return;
    updateRole.mutate(
      { userId: member.userId, role },
      { onError: (error) => onNotify(error.message, 'danger') },
    );
  };

  // At once, till the list has it – or the old one again where it was refused.
  const shown = updateRole.isPending ? updateRole.variables.role : member.role;

  if (!useSettingHit(`${member.name} ${member.email} ${ROLE_LABELS[shown]}`)) return null;
  return (
    <div role="listitem" data-setting-row="">
      <PanelRow
        mark={<UserAvatar author={{ ...member, type: 'owner' }} />}
        more={
          roles.length > 0 ? (
            <Select
              aria-label={t('Rolle von {{name}}', { name: member.name })}
              className={SETTING_EDGE}
              isDisabled={updateRole.isPending}
              value={shown}
              onChange={(key) => pickRole(key as WorkspaceRole)}
            >
              <SelectTrigger>
                <SelectValue>{() => ROLE_LABELS[shown]}</SelectValue>
              </SelectTrigger>
              {/* What each may do is read where it is picked. */}
              <SelectContent placement="bottom end" className="w-80">
                <SelectGroup>
                  {roles.map((role) => (
                    <SelectItem key={role} id={role} textValue={ROLE_LABELS[role]}>
                      <span className="flex flex-col whitespace-normal">
                        <Text slot="label">{ROLE_LABELS[role]}</Text>
                        <Text slot="description" className="text-muted-foreground">
                          {roleHint(role)}
                        </Text>
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          ) : (
            <SettingValue>{ROLE_LABELS[member.role]}</SettingValue>
          )
        }
      >
        {/* One line, cut at its end: the name whole where it can be, the address gives way first. */}
        <span title={member.email}>
          {member.name}
          {self && <span className="text-muted-foreground"> {t('(du)')}</span>}
          <span className="ml-2 text-muted-foreground max-sm:hidden">{member.email}</span>
        </span>
      </PanelRow>
    </div>
  );
}
