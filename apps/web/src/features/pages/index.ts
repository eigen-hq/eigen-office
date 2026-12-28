/** Pages: a Markdown file in Cloud read as a Notion page, typable for who may change it. */
export { PageEditor } from './components/PageEditor';
export {
  PageHostProvider,
  type LinkedPageProps,
  type PageHost,
  type PageTarget,
} from './components/PageHost';
export { type LiveKind, type PageLinkKind } from '@slider/shared/page';
export { sendKeptPages, type PageSyncState } from './lib/collab';
export { keepNewPage } from './lib/make-page';
