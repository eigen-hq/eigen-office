import { ChatCircleTextIcon, EnvelopeSimpleIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { useMailLook } from '../../hooks/useMailLook';

/**
 * Mails or a chat, in the page's head beside the label filter (the user, 2026-12-20): one choice
 * for every mail opened.
 */
export function MailViewToggle() {
  const [mailView, setMailView] = useMailLook();
  const asChat = mailView === 'chat';
  return (
    <Button
      variant="ghost"
      size="icon"
      className="shrink-0"
      aria-pressed={asChat}
      aria-label={asChat ? 'Als Mails zeigen' : 'Als Chat zeigen'}
      title={asChat ? 'Als Mails zeigen' : 'Als Chat zeigen'}
      onPress={() => setMailView(asChat ? 'mail' : 'chat')}
    >
      {asChat ? <EnvelopeSimpleIcon /> : <ChatCircleTextIcon />}
    </Button>
  );
}
