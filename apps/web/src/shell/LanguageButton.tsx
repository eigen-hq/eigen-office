import { ChoiceGroup } from '@/components/choice-group';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { chooseLanguage } from '@/lib/choose-language';
import { language, LANGUAGE_NAMES, t, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { TranslateIcon } from '@phosphor-icons/react';

/**
 * The interface's language, at the bar's foot beside the settings (the user, 2026-12-28): a menu of
 * the two. Also in „Einstellungen“ › „Darstellung“ (`LanguageChoice`), where a phone has it.
 */
export function LanguageButton({ folded }: { folded: boolean }) {
  return (
    <DropdownMenuTrigger>
      <TooltipTrigger isDisabled={!folded}>
        <Button
          aria-label={t('Sprache: {{name}}', { name: LANGUAGE_NAMES[language] })}
          size="icon"
          variant="ghost"
          className={cn(!folded && 'text-muted-foreground')}
        >
          <TranslateIcon />
        </Button>
        <Tooltip placement="right">{t('Sprache')}</Tooltip>
      </TooltipTrigger>
      <DropdownMenu placement={folded ? 'right bottom' : 'top start'} className="w-max">
        <ChoiceGroup
          label={t('Sprache')}
          options={Object.entries(LANGUAGE_NAMES).map(([key, label]) => ({ key, label }))}
          current={language}
          onPick={(next) => chooseLanguage(next as Language)}
        />
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
