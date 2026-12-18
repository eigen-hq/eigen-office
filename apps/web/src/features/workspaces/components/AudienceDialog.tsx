import { useState } from 'react';
import { emailDomain, isCompanyDomain, workspaceNameSchema, type Workspace } from '@slider/shared';
import { useRenameWorkspace, useSetWorkspaceDomain } from '@/lib/api';
import { Icon, type IconName } from '@/components/icon';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/field';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/**
 * Right after sign-up (BER-148): the workspace Slider founded for a company address – is it
 * private, or the company's, which everyone with an address at the domain finds and joins?
 * Closing asks again on the next visit.
 */
export function AudienceDialog({ workspace, email }: { workspace: Workspace; email: string }) {
  const [dismissed, setDismissed] = useState(false);
  const [name, setName] = useState(workspace.name);
  const rename = useRenameWorkspace(workspace.id);
  const setDomain = useSetWorkspaceDomain(workspace.id);
  const domain = emailDomain(email);
  const parsed = workspaceNameSchema.safeParse(name);
  const busy = rename.isPending || setDomain.isPending;
  const error = rename.error ?? setDomain.error;

  const choose = async (company: boolean) => {
    if (!parsed.success) return;
    if (parsed.data !== workspace.name) await rename.mutateAsync(parsed.data);
    await setDomain.mutateAsync(company);
  };

  if (!isCompanyDomain(domain)) return null;
  return (
    <Dialog
      isOpen={!dismissed}
      onOpenChange={(next) => {
        if (!next) setDismissed(true);
      }}
      // shadcn's box, wide enough for our forms.
      className="max-h-[calc(100dvh-32px)] overflow-y-auto overscroll-contain sm:max-w-[480px]"
    >
      <DialogHeader className="pr-8">
        <DialogTitle>Für wen ist dieser Workspace?</DialogTitle>
        <DialogDescription>
          Wir haben dir einen Workspace angelegt. Das kannst du später in den Einstellungen ändern.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <TextField value={name} onChange={setName} isInvalid={!parsed.success}>
          <Label>Name</Label>
          <Input maxLength={80} />
          <FieldError>{parsed.success ? null : 'Der Name darf nicht leer sein.'}</FieldError>
        </TextField>
        <div className="flex flex-col gap-2">
          <Choice
            icon="person"
            title="Nur für mich"
            description="Privat. Andere kommen nur mit einer Einladung hinein."
            disabled={busy || !parsed.success}
            onClick={() => void choose(false).catch(() => undefined)}
          />
          <Choice
            icon="personAdd"
            title={`Für mein Team bei ${domain}`}
            description={`Alle mit einer @${domain}-Adresse finden den Workspace und können beitreten.`}
            disabled={busy || !parsed.success}
            onClick={() => void choose(true).catch(() => undefined)}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error.message}
          </p>
        )}
        <div className="flex justify-end">
          <Button variant="ghost" onPress={() => setDismissed(true)} size="lg">
            Später
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Choice({
  icon,
  title,
  description,
  disabled,
  onClick,
}: {
  icon: IconName;
  title: string;
  description: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="secondary"
      size="xl"
      isDisabled={disabled}
      onPress={onClick}
      className="h-auto items-start justify-start gap-3 px-4 py-3 text-left font-normal whitespace-normal"
    >
      <Icon name={icon} size={20} className="mt-0.5 shrink-0 text-fg-muted" />
      <span className="flex flex-col gap-0.5">
        <span className="text-body font-medium text-fg">{title}</span>
        <span className="text-sm text-fg-subtle">{description}</span>
      </span>
    </Button>
  );
}
