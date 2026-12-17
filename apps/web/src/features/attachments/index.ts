export { AttachButton, AttachmentChips, FileDropHint, SentAttachments } from './AttachmentParts';
export { handToChat, useHandedToChat } from './lib/hand-to-chat';
export { speechOf } from './lib/video-digest';
export { referenceRoute, useFileDrop } from './useFileDrop';
export {
  filesFromClipboard,
  useAttachments,
  type Attachments,
  type FieldAttachment,
} from './useAttachments';
// Recording a voice memo or a video to send, and playing one (a message in Sender).
export { AudioPlayer } from './media/MediaPlayer';
export { RecorderPanel } from './media/RecorderPanel';
export { VoiceMemoBar } from './media/VoiceMemoBar';
export { canRecord } from './media/lib/recording';
export type { Recording } from './media/useRecorder';
