export {
  classify,
  createClassifier,
  type Classification,
  type Classifier,
  type ClassifierOptions,
  type Match,
} from './classify';
export { readMail, type Mail, type MailInput } from './mail';
export {
  all,
  any,
  attachment,
  body,
  from,
  header,
  headerNamed,
  isReply,
  known,
  localPart,
  not,
  subject,
  type Test,
} from './match';
export {
  DEFAULT_LABELS,
  DEFAULT_RULES,
  NOTIFICATION_SENDERS,
  SOCIAL_SENDERS,
  type DefaultLabel,
  type Rule,
} from './rules';
