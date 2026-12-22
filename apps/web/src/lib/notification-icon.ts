import { DEFAULT_AGENT_AVATARS, type AgentAvatarStyle, type Author } from '@slider/shared';
import { authorPicture } from '@/lib/author-picture';
import { generatedAgentAvatar } from '@slider/shared/avatars';
import { personPicture } from '@/lib/people-pictures';

/** Eigen's mark, where no one's picture stands for who tells (the AI, a deleted account). */
const LOGO = '/icon-192.png?v=3';
/** Width and height a generated picture is drawn at. */
const SIDE = 192;

const drawn = new Map<string, Promise<string>>();

/** A generated picture (an SVG) as a PNG: a notification shows no SVG. Each drawn once. */
function asPng(svg: string): Promise<string> {
  let png = drawn.get(svg);
  if (!png) {
    png = (async () => {
      const image = new Image(SIDE, SIDE);
      image.src = svg;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = SIDE;
      canvas.height = SIDE;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No canvas to draw on');
      context.drawImage(image, 0, 0, SIDE, SIDE);
      return canvas.toDataURL('image/png');
    })();
    drawn.set(svg, png);
  }
  return png;
}

/**
 * The picture a notification shows: the avatar of the person who writes or calls, as everywhere
 * (`UserAvatar`) – or Eigen's mark. Safari shows its own icon whatever is asked for.
 */
export async function personIcon(author: Author | null | undefined): Promise<string> {
  if (author?.type !== 'owner') return LOGO;
  return personPicture(author.id) ?? asPng(authorPicture(author)).catch(() => LOGO);
}

/** {@link personIcon} for an agent: its own picture, else in its workspace's style. */
export const agentIcon = async (
  agentId: string,
  style: AgentAvatarStyle = DEFAULT_AGENT_AVATARS,
): Promise<string> =>
  personPicture(agentId) ?? asPng(generatedAgentAvatar(agentId, style)).catch(() => LOGO);
