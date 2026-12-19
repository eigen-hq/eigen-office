import { AGENT_AVATAR_STYLES, type AgentAvatarStyle, type Workspace } from '@slider/shared';
import { generatedAgentAvatar } from '@/lib/generated-avatar';
import { useSetAgentAvatars } from '@/lib/api';
import { useId } from 'react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from '@/components/ui/field';
import { type ShowToast } from '@/components/ui/sonner';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

/** Each style's name, and whose it is. */
const STYLES: Record<AgentAvatarStyle, { label: string; source: string }> = {
  flowers: { label: 'Blumen', source: 'Eigener Stil „Glaze Flowers“' },
  cameo: { label: 'Köpfe', source: '„Cameo“ von DiceBear' },
};

/** Agents of the preview: the same ones in each style, so the styles compare. */
const PREVIEW_SEEDS = ['vorschau-1', 'vorschau-2', 'vorschau-3', 'vorschau-4'];

/**
 * „Agenten“: the pictures the workspace's agents get, everywhere they are drawn. One style is
 * always picked; admins pick another with a click or ←/→ (the kit's `RadioGroup`, React Aria), kept
 * at once – a refusal toasts and brings the old one back. The others see which one it is.
 */
export function AgentAvatarsSection({
  workspace,
  onNotify,
}: {
  workspace: Workspace;
  onNotify: ShowToast;
}) {
  const save = useSetAgentAvatars(workspace.id);
  const id = useId();
  const editable = workspace.role === 'admin';
  const picked = workspace.agentAvatars;

  const pick = (style: AgentAvatarStyle) => {
    if (!editable || style === picked) return;
    save.mutate(style, {
      onSuccess: () => onNotify(`Agenten: ${STYLES[style].label}`),
      onError: (error) => onNotify(error.message, 'danger'),
    });
  };

  return (
    <Card role="region" aria-label="Agenten" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Agenten
        </CardTitle>
        <CardDescription>
          {editable
            ? 'So sehen die Agenten des Workspace aus – überall, für alle Mitglieder.'
            : 'So sehen die Agenten des Workspace aus. Nur Admins können das ändern.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        <RadioGroup
          aria-label="Bilder der Agenten"
          value={picked}
          onChange={(style) => pick(style as typeof picked)}
          isReadOnly={!editable}
          className="sm:grid-cols-2"
        >
          {AGENT_AVATAR_STYLES.map((style) => (
            // shadcn's choice card: a FieldLabel around a Field with the radio at its end.
            <FieldLabel key={style} htmlFor={`${id}-${style}`}>
              <Field orientation="horizontal">
                <FieldContent>
                  <span className="flex gap-2" aria-hidden>
                    {PREVIEW_SEEDS.map((seed) => (
                      <img
                        key={seed}
                        src={generatedAgentAvatar(seed, style)}
                        alt=""
                        draggable={false}
                        className="size-10 shrink-0 rounded-lg bg-muted object-cover"
                      />
                    ))}
                  </span>
                  <FieldTitle>{STYLES[style].label}</FieldTitle>
                  <FieldDescription>{STYLES[style].source}</FieldDescription>
                </FieldContent>
                <RadioGroupItem value={style} id={`${id}-${style}`} />
              </Field>
            </FieldLabel>
          ))}
        </RadioGroup>
      </CardContent>
    </Card>
  );
}
