import solverMark from '../assets/solver-mark.svg';
import { IconCloud, IconMessageCircle } from '@tabler/icons-react';

/** Every app of the account – those that are there, and the one to come. */
export type AppName = 'cloud' | 'sender' | 'solver';

/**
 * An app's sign, `width` px wide – wherever a setting, a row or the app switcher says which app it
 * is for. Cloud and Sender carry Eigen's mark as their logo (`AppLogo`); here, beside their name,
 * an icon of what they hold tells them apart: the cloud, the speech bubble.
 */
export function AppMark({ app, width = 18 }: { app: AppName; width?: number }) {
  if (app === 'cloud') return <IconCloud className="size-4 shrink-0" />;
  if (app === 'sender') return <IconMessageCircle className="size-4 shrink-0" />;
  return <img src={solverMark} alt="" width={width} height={(width * 89) / 96} draggable={false} />;
}
