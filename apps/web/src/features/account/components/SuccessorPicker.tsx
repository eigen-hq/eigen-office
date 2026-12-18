import type { SuccessorChoice } from '@slider/shared';
import { ROLE_LABELS } from '@/features/workspaces';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

/**
 * Deleting oneself where one is the only admin of a workspace with others: choose who becomes
 * admin there (BER-145). One dropdown per workspace, nothing preselected.
 */
export function SuccessorPicker({
  choices,
  value,
  onChange,
}: {
  choices: readonly SuccessorChoice[];
  value: Readonly<Record<string, string>>;
  onChange: (value: Record<string, string>) => void;
}) {
  if (choices.length === 0) return null;
  return (
    <div className="flex flex-col gap-3 text-left">
      <p className="text-sm text-fg-muted">
        Du bist einziger Admin {choices.length === 1 ? 'dieses Workspace' : 'dieser Workspaces'}.
        Wähle, wer dort Admin wird.
      </p>
      {choices.map((choice) => {
        const id = `successor-${choice.workspaceId}`;
        return (
          <label key={choice.workspaceId} htmlFor={id} className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-fg">{choice.workspaceName}</span>
            <Select
              aria-label={choice.workspaceName}
              value={value[choice.workspaceId] ?? ''}
              onChange={(key) => onChange({ ...value, [choice.workspaceId]: String(key) })}
            >
              <SelectTrigger id={id} size="lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem id="">Bitte wählen …</SelectItem>
                  {choice.candidates.map((candidate) => (
                    <SelectItem key={candidate.userId} id={candidate.userId}>
                      {`${candidate.name} (${ROLE_LABELS[candidate.role]})`}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </label>
        );
      })}
    </div>
  );
}
