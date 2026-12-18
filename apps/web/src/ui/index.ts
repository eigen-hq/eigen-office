export { AiButton, type AiButtonProps } from '@/components/ai-button';
export { GoogleMark } from '@/components/brand/google-mark';
export { MicrosoftMark } from '@/components/brand/microsoft-mark';
export { PasskeyMark } from '@/components/brand/passkey-mark';
export { cn } from '@/lib/utils';
export { CropPanel } from './CropPanel';
export { FileTrigger, type FileTriggerProps } from '@/components/ui/file-trigger';
export { AI_ICON, Icon, type IconName } from '@/components/icon';
export { ICON_SIZE, iconPx, type IconSize, type IconSizeName } from '@/components/icon';
export { Logo, LogoMark } from '@/components/logo';
export { LOGO_ANIMATIONS, type LogoAnimation } from '@/components/logo-animations';
// Only for `features/auth/components/LoginBits.tsx` (someone else's change in progress) – the app
// composes shadcn's alert (`@/components/ui/alert`); goes with the barrel (batch 8).
export { Notice, type NoticeProps, type NoticeTone, type NoticeVariant } from './Notice';
export { PageHeader, type PageHeaderProps } from './PageHeader';
export { PageStrip } from './PageStrip';
export { FilterChip, SegmentedControl, type Segment, type SegmentSize } from './SegmentedControl';
export { SelectionBar } from './SelectionBar';
export { SelectedMark, SelectionBox } from './SelectionMarks';
export {
  highlightedCardClass,
  highlightedRowClass,
  selectedRowClass,
} from '@/lib/selection-classes';
export { markRadius } from '@/lib/mark-radius';
export {
  PAGE_ROW_INSET,
  PLAIN_ROW_INSET,
  pageRowClass,
  pageRowsClass,
  rowMarkClass,
} from '@/lib/page-row';
// Only for `features/auth/components/LoginBits.tsx` (someone else's change in progress) – the
// app's links are `@/components/ui/link`; goes with the barrel (batch 8).
export { BackLink, TextLink, type TextLinkProps } from './TextLink';
export { SidePanel, SidePanelHeader } from './SidePanel';
export { Toolbar, ToolbarDivider, type ToolbarDividerProps, type ToolbarProps } from './Toolbar';
export { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
export { useDebounced } from '@/hooks/use-debounced';
export { useDragSort } from '@/hooks/use-drag-sort';
export { useFocusLoop } from '@/hooks/use-focus-loop';
export { useIsNarrow, useMediaQuery } from '@/hooks/use-media-query';
export { usePointerSpot } from '@/hooks/use-pointer-spot';
export { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
