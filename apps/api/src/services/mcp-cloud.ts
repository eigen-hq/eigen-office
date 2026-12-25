import { eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  freeBrandColor,
  cloudAgentInputSchema,
  MAX_MESSAGE_LENGTH,
  chatPostSchema,
  type ChatMessage,
  cloudAreaNameSchema,
  cloudExtension,
  cloudNameSchema,
  cloudAreaColorSchema,
  cloudShareRoleSchema,
  isOpenTodo,
  MAX_CLOUD_AGENT_FILE_CHARS,
  MAX_MILESTONE_NAME,
  MAX_PROJECT_NAME,
  MAX_TODO_DESCRIPTION,
  MAX_ATTACHMENTS,
  MAX_BLOCKED_BY,
  MAX_TODO_TITLE,
  todoCommentInputSchema,
  todoDeclineSchema,
  searchFold,
  TODO_STATUSES,
  type TodoPriority,
  waitsFor,
  type CloudArea,
  type CloudNode,
  WRITER_KINDS,
  isWriterMarkdown,
} from '@slider/shared';
import { keepFrontMatter, textWithPlainLinks } from '@slider/shared/page';
import { cloudVersions, chatChannels } from '../db/schema';
import type { AppDeps } from '../deps';
import { ApiError, forbidden } from '../http/errors';
import { runSettingsTool, SETTINGS_TOOLS, type SettingsToolName } from './agent-settings';
import {
  agentFor,
  getCloudAgent,
  listCloudAgents,
  messageCloudAgent,
  orderOwnAgent,
} from './cloud-agents';
import { MAIL_INPUTS, MAIL_TOOLS, UNSUBSCRIBE_ON_CARD, type MailToolName } from './mail-agent';
import { runMailTool } from './mail-agent-run';
import { listMessages, postMessage, chatHome } from './chat';
import { scheduleForTool } from './chat-scheduled';
import {
  cloudContext,
  requireArea,
  ownPlaceName,
  topPlaceOf,
  copyNodes,
  createArea,
  createShare,
  deleteArea,
  deleteVersion,
  labelVersion,
  listAreas,
  listNodes,
  listPeople,
  loadNode,
  mimeOf,
  nodeDetail,
  removeShare,
  restoreNodes,
  restoreVersion,
  setAreaMembers,
  setNodeColor,
  setPin,
  storeUpload,
  updateArea,
} from './cloud';
import { runTool, target, TEXT_EXTENSIONS, TOOLS as CLOUD_TOOLS } from './cloud-chat';
import {
  createMilestone,
  createProject,
  createTodo,
  declineTodo,
  deleteMilestone,
  deleteProject,
  deleteTodo,
  deleteTodoComment,
  listMilestones,
  listProjects,
  listTodos,
  milestoneNamed,
  projectNamed,
  sendTodoAgent,
  positionBefore,
  blockersByRef,
  waitingOn,
  todoByRef,
  todoThreadText,
  threadChange,
  addTodoComment,
  todoLine,
  updateMilestone,
  updateProject,
  updateTodo,
  writeProjectPage,
} from './todos';
import {
  runTaskContractTool,
  TASK_CONTRACT_NAMES,
  TASK_CONTRACT_TOOLS,
} from './task-contract-tools';
import {
  changeSchema,
  documentForPrompt,
  MAX_CHANGES,
  planChanges,
  PlanError,
} from './document-ai';
import { DocumentLive, documentOf, editDocument, openDocument } from './documents';
import {
  findWorkspace,
  MCP_TOOLS,
  McpToolError,
  runMcpTool,
  type McpCaller,
  type McpTool,
  type McpToolResult,
} from './mcp';
import {
  CALENDAR_TOOL_NAMES,
  CALENDAR_TOOLS,
  type CalendarToolName,
} from './calendar/agent-tool-defs';
import { runCalendarTool } from './calendar/agent-tools';
import { ToolChatError } from './tool-chat';
import { spokenOnMessages, withSpokenWords } from './video-digest';
import { atLeast } from './workspaces/roles';

/*
 * Cloud in Slider's MCP server: the files of a workspace – own files and areas – for an AI app,
 * as its person. The tools are the Cloud chat's own (`cloud-chat.ts`), run the same way with the
 * same refusals, so what the AI in Cloud can do with files an app can too; a text file is
 * written besides. Named for an app that sees them among Slider's others (`move_files`, not
 * `move`). A connection held to one workspace works in that one.
 */

/** An app's name for each of the Cloud chat's tools. */
const NAMES: Record<string, string> = {
  list_folder: 'list_folder',
  list_tree: 'list_tree',
  search_files: 'search_files',
  read_file: 'read_file',
  create_folder: 'create_folder',
  move_files: 'move',
  rename_file: 'rename',
  delete_files: 'delete',
  reorganize_files: 'apply_plan',
};
const TITLES: Record<string, string> = {
  list_folder: 'List a folder or area',
  list_tree: 'Show everything below a folder or area',
  reorganize_files: 'Make folders, move and rename in one go',
  search_files: 'Search the files by name',
  read_file: 'Read a file',
  create_folder: 'Create a folder',
  move_files: 'Move files and folders',
  rename_file: 'Rename a file or folder',
  delete_files: 'Delete files and folders',
  write_file: 'Write a text file',
};
const workspaceProperty = {
  workspace: { type: 'string', description: 'Id or name; default: the first.' },
};
const writable = [...TEXT_EXTENSIONS].join(', ');
const read = { readOnlyHint: true, openWorldHint: false } as const;

const fromChat: McpTool[] = Object.entries(NAMES).map(([name, inChat]) => {
  const tool = CLOUD_TOOLS.find((each) => each.name === inChat);
  if (!tool) throw new Error(`No tool ${inChat}`);
  const schema = tool.input_schema as { properties?: Record<string, unknown>; required?: string[] };
  return {
    name,
    title: TITLES[name]!,
    description: `Files (Workspace): ${tool.description ?? ''}`,
    inputSchema: {
      type: 'object',
      properties: { ...schema.properties, ...workspaceProperty },
      ...(schema.required ? { required: schema.required } : {}),
    },
    annotations: ['list_folder', 'list_tree', 'search_files', 'read_file'].includes(name)
      ? read
      : name === 'delete_files'
        ? { destructiveHint: true, openWorldHint: false }
        : { openWorldHint: false },
  };
});

const writeInput = z.object({
  name: cloudNameSchema,
  content: z.string().min(1).max(MAX_CLOUD_AGENT_FILE_CHARS),
  folder: z.string().min(1).max(100).optional(),
  area: z.string().min(1).max(100).optional(),
  own: z.boolean().optional(),
});

const CLOUD_MCP_TOOLS: McpTool[] = [
  ...fromChat,
  {
    name: 'write_file',
    title: TITLES.write_file!,
    description: `Files (Workspace): writes a new text file (${writable}) with \`content\` as its whole text into a folder (folder), to the top of an area (area) or to the top of the person's own files (own: true) – say exactly one of the three. A name taken there gets a number. Returns its id and link. A Markdown file (.md) opens in the app „Workspace“ as a page – headings, lists, check lists, tables.`,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The file name with its extension.' },
        content: { type: 'string', maxLength: MAX_CLOUD_AGENT_FILE_CHARS },
        folder: { type: 'string', description: 'A folder id.' },
        area: { type: 'string', description: 'An area id: its top level.' },
        own: { type: 'boolean', description: 'true: the top of the person’s own files.' },
        ...workspaceProperty,
      },
      required: ['name', 'content'],
    },
    annotations: { openWorldHint: false },
  },
];

// ── Areas, sharing, what was deleted, versions, documents ───────────────────

const id = z.string().min(1).max(100);
const placeInput = { folder: id.optional(), area: id.optional(), own: z.boolean().optional() };
const placeProperties = {
  folder: { type: 'string', description: 'A folder id.' },
  area: { type: 'string', description: 'An area id: its top level.' },
  own: { type: 'boolean', description: 'true: the top of the person’s own files.' },
} as const;
const people = z.array(z.string().trim().min(1).max(200)).max(200);
const peopleProperty = {
  type: 'array',
  items: { type: 'string' },
  description: 'People of the workspace, each by name, e-mail address or id.',
} as const;
/** A page's title: its file's name without „.md“. */
const PAGE_TITLE_CHARS = 120;
/** How a page is written: Markdown, as Cloud shows it (`@slider/shared/page`). */
const PAGE_MARKDOWN = `Markdown as the pages show it: # headings, paragraphs, - bullets, 1. numbers, - [ ] check lists, > quotes, \`\`\` code, --- rules, | tables |, callouts (> [!NOTE], [!TIP], [!WARNING]), columns (<!-- columns --> … <!-- column --> … <!-- /columns -->), a link to a file, folder or area ([[file:<id>|<name>]], [[area:<id>|<name>]]), a page as a widget with its picture (its link alone on a line, then a size: [[file:<id>|<name>]] <!-- widget: small -->, wide or large), a web address alone on its line as a card, and what lives elsewhere shown as it is now on a line of its own: {{unterseiten}} (the pages under this one), {{dateien}} (the files beside it), {{aufgaben}}, {{personen}}, {{termine}} (the area's to-dos, people, events)`;
/** As much of a document as one answer carries. */
const DOCUMENT_CHARS = 100_000;
const todoTitle = z.string().trim().min(1).max(MAX_TODO_TITLE);
const milestoneName = z.string().trim().min(1).max(MAX_MILESTONE_NAME);
const projectName = z.string().trim().min(1).max(MAX_PROJECT_NAME);
const projectPage = z.string().min(1).max(MAX_CLOUD_AGENT_FILE_CHARS);
const todoInput = {
  description: z.string().max(MAX_TODO_DESCRIPTION).optional(),
  status: z.enum(TODO_STATUSES).optional(),
  priority: z.number().int().min(0).max(4).optional(),
  assignee: z.string().trim().min(1).max(200).nullable().optional(),
  agent: z.string().trim().min(1).max(200).nullable().optional(),
  start: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  due: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  milestone: milestoneName.nullable().optional(),
  project: projectName.nullable().optional(),
  files: z.array(id).max(MAX_ATTACHMENTS).optional(),
};
const todoProperties = {
  description: {
    type: 'string',
    description:
      'Details, plain text or Markdown. On update it replaces the old one: keep what stays.',
  },
  status: {
    type: 'string',
    enum: [...TODO_STATUSES],
    description:
      'Its column: backlog „Backlog“ (planned, not yet up), todo „Zu tun“, in_progress „In Arbeit“, done „Erledigt“, canceled „Verworfen“. On update it moves there, from any to any.',
  },
  priority: { type: 'integer', description: '0 none, 1 urgent, 2 high, 3 medium, 4 low.' },
  assignee: {
    type: ['string', 'null'],
    description:
      'Who does it: a person of the workspace by name, e-mail address or id – on one’s own to-do only the person; null: nobody.',
  },
  agent: {
    type: ['string', 'null'],
    description:
      'The agent that is to work on it, by id (list_agents) or name – on the person’s own to-do only their own private agent, on an area’s also one shared in that area; null: none. Giving it starts nothing: send_todo does.',
  },
  start: {
    type: ['string', 'null'],
    description:
      'When work on it begins, YYYY-MM-DD (its bar on the timeline runs to due); null: none.',
  },
  due: { type: ['string', 'null'], description: 'Due date YYYY-MM-DD; null: none.' },
  milestone: {
    type: ['string', 'null'],
    description:
      'The milestone it leads to, by name: one of its place’s – area and project – (made if there is none of that name yet); null: none.',
  },
  project: {
    type: ['string', 'null'],
    description:
      'The project it stands in, by name – of its area, or of the person’s own to-dos (made if there is none of that name yet); null: no project (a place starts without one). Moved to another place: no project unless one is named.',
  },
  files: {
    type: 'array',
    items: { type: 'string' },
    description:
      'Files of the workspace put on it, by id (search_files, write_file): pointed to, not copied. On update the whole list as it should stand (read_todo lists what is on it) – one left out goes.',
  },
} as const;

const INPUTS = {
  list_areas: z.object({}),
  create_area: z.object({
    name: cloudAreaNameSchema,
    people_only: z.boolean().optional(),
    members: people.optional(),
    parent: id.optional(),
  }),
  list_pages: z.object(placeInput),
  create_page: z.object({
    title: z.string().trim().min(1).max(PAGE_TITLE_CHARS),
    content: z.string().max(MAX_CLOUD_AGENT_FILE_CHARS).optional(),
    under: id.optional(),
    ...placeInput,
  }),
  write_page: z.object({ page: id, content: z.string().max(MAX_CLOUD_AGENT_FILE_CHARS) }),
  update_area: z.object({
    area: id,
    name: cloudAreaNameSchema.optional(),
    people_only: z.boolean().optional(),
    members: people.optional(),
  }),
  file_details: z.object({ item: id }),
  share_file: z.object({
    item: id,
    person: z.string().trim().min(1).max(200),
    role: cloudShareRoleSchema.optional(),
  }),
  unshare_file: z.object({ item: id, person: z.string().trim().min(1).max(200) }),
  list_deleted: z.object({}),
  restore_files: z.object({ items: z.array(id).min(1).max(200) }),
  restore_version: z.object({ item: id, version: id }),
  copy_files: z.object({
    items: z.array(id).min(1).max(200),
    folder: id.optional(),
    area: id.optional(),
    own: z.boolean().optional(),
  }),
  set_color: z.object({ item: id, color: z.string().trim().max(20).nullable() }),
  pin_folder: z.object({ item: id, pinned: z.boolean() }),
  share_link: z.object({
    item: id,
    expires: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
  }),
  end_link: z.object({ item: id }),
  label_version: z.object({ item: id, version: id, label: z.string().trim().max(80).nullable() }),
  delete_version: z.object({ item: id, version: id }),
  delete_area: z.object({ area: id }),
  read_document: z.object({ document: id }),
  edit_document: z.object({ document: id, changes: z.array(changeSchema).min(1).max(MAX_CHANGES) }),
  list_todos: z.object({ area: id.optional(), open_only: z.boolean().optional() }),
  read_todo: z.object({ todo: id }),
  create_todo: z.object({
    title: todoTitle,
    area: id.optional(),
    ...todoInput,
    parent: id.optional(),
  }),
  update_todo: z.object({
    todo: id,
    title: todoTitle.optional(),
    area: id.nullable().optional(),
    ...todoInput,
    before: id.nullable().optional(),
    blocked_by: z.array(id).max(MAX_BLOCKED_BY).optional(),
    parent: id.nullable().optional(),
    inbox: z.enum(['accept', 'decline', 'put_back']).optional(),
    reason: todoDeclineSchema.shape.reason,
  }),
  comment_todo: z.object({ todo: id, text: todoCommentInputSchema.shape.body }),
  send_todo: z.object({ todo: id, agent: z.string().trim().min(1).max(200).optional() }),
  delete_todo_comment: z.object({ comment: id }),
  delete_todo: z.object({ todo: id }),
  list_projects: z.object({ area: id.optional() }),
  create_project: z.object({
    name: projectName,
    area: id.optional(),
    page: projectPage.optional(),
  }),
  update_project: z.object({
    project: id,
    name: projectName.optional(),
    page: projectPage.optional(),
  }),
  delete_project: z.object({ project: id }),
  list_milestones: z.object({ area: id.optional() }),
  create_milestone: z.object({
    name: milestoneName,
    area: id.optional(),
    project: projectName.optional(),
    due: todoInput.due,
  }),
  update_milestone: z.object({
    milestone: id,
    name: milestoneName.optional(),
    due: todoInput.due,
  }),
  delete_milestone: z.object({ milestone: id }),
};
type MoreName = keyof typeof INPUTS;

const tool = (
  name: MoreName,
  title: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[],
  annotations: McpTool['annotations'] = { openWorldHint: false },
): McpTool => ({
  name,
  title,
  description,
  inputSchema: {
    type: 'object',
    properties: { ...properties, ...workspaceProperty },
    ...(required.length ? { required } : {}),
  },
  annotations,
});

/** A project or milestone as a tool's argument. */
const planRef = (kind: 'project' | 'milestone') => ({
  type: 'string',
  description: `Its id (list_${kind}s), or its name if only one is called that.`,
});

const PROJECT_PAGE = {
  type: 'string',
  description:
    'What the project is about, as its page („Übersicht“), in Markdown – for one without a page yet; one that is there is changed with edit_document or write_page.',
};

const MORE_TOOLS: McpTool[] = [
  tool(
    'list_areas',
    'List the areas',
    'Files (Workspace): the areas („Bereiche“) the person sees – id, name, whether everyone in the workspace sees it or only its people, who its people are, how many files lie in it and what the person may do there.',
    {},
    [],
    read,
  ),
  tool(
    'create_area',
    'Create an area',
    'Files (Workspace): makes a new area, with the person as its first member – at the top (the side bar lists it under the workspace’s own area), or with `parent` an area under that one („Unterbereich“: its own people, colour and files). Open to everyone in the workspace, or with `people_only: true` seen only by its people (`members`, besides the person). Its name must be free. Returns its id: put things there with area, write its pages with create_page.',
    {
      name: { type: 'string', maxLength: 60 },
      people_only: { type: 'boolean' },
      members: peopleProperty,
      parent: { type: 'string', description: 'An area id: the new one lies under it.' },
    },
    ['name'],
  ),
  tool(
    'list_pages',
    'List the pages of an area',
    'Pages („Seiten“, as Notion’s): the pages of an area (area), of a folder (folder) or the person’s own (own: true, the default) – each with its id, its title and its link, the place’s Startseite first. Pages are Markdown files no list of the files shows; read one with read_document, change a few paragraphs with edit_document, all of it with write_page.',
    placeProperties,
    [],
    read,
  ),
  tool(
    'create_page',
    'Create a page or sub-page',
    `Pages („Seiten“): makes a page with \`content\` as its text – ${PAGE_MARKDOWN}. \`under\`: a page's id – the new one is its sub-page („Unterseite“): it lies beside it and its link is added at the end of that page. Without \`under\` it goes in a place – an area (area), a folder (folder) or the person's own pages (own: true, the default) – linked from that place's Startseite, which is made if there is none. Titled „Startseite“, it is the place's Startseite itself (an area's own page, its tab „Seite“) – one each. Returns its id and link.`,
    {
      title: { type: 'string', maxLength: PAGE_TITLE_CHARS },
      content: { type: 'string', maxLength: MAX_CLOUD_AGENT_FILE_CHARS },
      under: { type: 'string', description: 'A page id: the new page is its sub-page.' },
      ...placeProperties,
    },
    ['title'],
  ),
  tool(
    'write_page',
    'Write a page anew',
    `Pages („Seiten“): writes a page's whole text anew – ${PAGE_MARKDOWN}. Its text before stays among its versions; who has it open sees the change. Read it first (read_document), keep its links to its sub-pages ([[file:…]]) unless they are to go. For a few paragraphs, edit_document.`,
    {
      page: { type: 'string', description: 'The page’s id.' },
      content: { type: 'string', maxLength: MAX_CLOUD_AGENT_FILE_CHARS },
    },
    ['page', 'content'],
  ),
  tool(
    'update_area',
    'Rename an area, say who sees it',
    'Files (Workspace): renames an area (`name`), opens it to everyone in the workspace or keeps it to its people (`people_only`), or says who its people are (`members`: all of them at once – who is not named leaves; list_areas shows who is in it). For whoever made the area, or an admin.',
    {
      area: { type: 'string', description: 'The area’s id.' },
      name: { type: 'string', maxLength: 60 },
      people_only: { type: 'boolean' },
      members: peopleProperty,
    },
    ['area'],
  ),
  tool(
    'file_details',
    'Details of a file or folder',
    'Files (Workspace): where a file or folder lies, who reaches it there, with whom it is shared besides, and a file’s versions (id, number, date, who) – the newest first.',
    { item: { type: 'string', description: 'A file or folder id.' } },
    ['item'],
    read,
  ),
  tool(
    'share_file',
    'Share a file or folder with a person',
    'Files (Workspace): shares a file or folder with one person of the workspace – `role` view (default) or edit; they find it under „Geteilt“. Sharing again changes the role. Only when the person asked for it.',
    {
      item: { type: 'string', description: 'A file or folder id.' },
      person: { type: 'string', description: 'Name, e-mail address or id.' },
      role: { type: 'string', enum: ['view', 'edit'] },
    },
    ['item', 'person'],
  ),
  tool(
    'unshare_file',
    'Stop sharing with a person',
    'Files (Workspace): ends a share with one person at once (file_details shows the shares). Links for people outside are the person’s own to end, in the app „Workspace“.',
    {
      item: { type: 'string', description: 'A file or folder id.' },
      person: { type: 'string', description: 'Name, e-mail address or id.' },
    },
    ['item', 'person'],
    { idempotentHint: true, openWorldHint: false },
  ),
  tool(
    'list_deleted',
    'List what was deleted',
    'Files (Workspace): what lies in the „Papierkorb“ – id, name, when it went and how many days it stays.',
    {},
    [],
    read,
  ),
  tool(
    'restore_files',
    'Bring deleted files back',
    'Files (Workspace): brings files and folders back from the „Papierkorb“ to where they were – or, with that folder gone, to the top of its area.',
    { items: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 200 } },
    ['items'],
  ),
  tool(
    'copy_files',
    'Copy files or folders',
    'Files (Workspace): copies files and folders, as „Kopieren“ does – into a folder (`folder`), the top of an area (`area`) or of the person’s own files (`own: true`); a copy beside another of its name gets a free one.',
    {
      items: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 200 },
      folder: { type: 'string' },
      area: { type: 'string' },
      own: { type: 'boolean' },
    },
    ['items'],
  ),
  tool(
    'set_color',
    'Colour a folder',
    'Files (Workspace): gives a folder or file a colour – an accent (red, yellow, green, cyan, blue, violet) or #rrggbb; null takes it off.',
    { item: { type: 'string' }, color: { type: ['string', 'null'] } },
    ['item', 'color'],
  ),
  tool(
    'pin_folder',
    'Pin a folder to the side bar',
    'Files (Workspace): pins a folder to the person’s side bar under „Angeheftet“, or takes it off (`pinned: false`).',
    { item: { type: 'string' }, pinned: { type: 'boolean' } },
    ['item', 'pinned'],
  ),
  tool(
    'share_link',
    'Make a link for anyone',
    'Files (Workspace): a link that opens a file or folder to anyone who has it, without signing in – viewing only; `expires` (YYYY-MM-DD) ends it, null never. Asking again changes when it ends. Only when the person asked for it.',
    { item: { type: 'string' }, expires: { type: ['string', 'null'] } },
    ['item'],
    { destructiveHint: true, openWorldHint: true },
  ),
  tool(
    'end_link',
    'End the link for anyone',
    'Files (Workspace): ends a file’s or folder’s link for anyone at once – who has it can no longer open it.',
    { item: { type: 'string' } },
    ['item'],
    { idempotentHint: true, openWorldHint: false },
  ),
  tool(
    'label_version',
    'Name a version',
    'Files (Workspace): gives one of a file’s versions a name („Fassung für Kunde“), kept apart from the automatic ones; null takes it off.',
    {
      item: { type: 'string', description: 'The file’s id.' },
      version: { type: 'string', description: 'The version’s id (file_details).' },
      label: { type: ['string', 'null'] },
    },
    ['item', 'version', 'label'],
  ),
  tool(
    'delete_version',
    'Delete a version',
    'Files (Workspace): deletes one earlier version of a file for good (never its newest).',
    {
      item: { type: 'string', description: 'The file’s id.' },
      version: { type: 'string', description: 'The version’s id (file_details).' },
    },
    ['item', 'version'],
    { destructiveHint: true, openWorldHint: false },
  ),
  tool(
    'delete_area',
    'Delete an area',
    'Files (Workspace): deletes an area with its files, for good – only one without areas under it, by whoever made it or an admin.',
    { area: { type: 'string', description: 'The area’s id.' } },
    ['area'],
    { destructiveHint: true, openWorldHint: false },
  ),
  tool(
    'restore_version',
    'Bring an earlier version back',
    'Files (Workspace): makes an earlier version of a file its newest again (file_details lists a file’s versions). Nothing is overwritten: the one it replaces stays among the versions. Works for a page too.',
    {
      item: { type: 'string', description: 'The file’s id.' },
      version: { type: 'string', description: 'The version’s id.' },
    },
    ['item', 'version'],
  ),
  tool(
    'read_document',
    'Read a text document',
    'Pages and documents: a page’s whole text, a paragraph a line – `<p id kind …>` with **bold**, *italic*, <u>underlined</u> and [links](…), tables with their cells. The ids are what edit_document names.',
    { document: { type: 'string', description: 'The document’s id (list_documents).' } },
    ['document'],
    read,
  ),
  tool(
    'edit_document',
    'Change a text document',
    `Pages and documents: changes a page’s text, all changes in one call, written at once as a version of its own – people who have it open see it, the version before stays (file_details, restore_version). Paragraphs are named by their id (read_document, read it first): "replace" gives one a new text, "insert" puts a new paragraph after the one named (or before it, \`before: true\`), "delete" removes one. Everything not named stays. A paragraph marked locked cannot be changed. In a Markdown file (.md) a paragraph is one line as written.`,
    {
      document: { type: 'string', description: 'The document’s id.' },
      changes: {
        type: 'array',
        minItems: 1,
        maxItems: MAX_CHANGES,
        items: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['replace', 'insert', 'delete'] },
            id: { type: 'string', description: 'The paragraph’s id.' },
            before: { type: 'boolean' },
            text: { type: 'string' },
            kind: { type: 'string', enum: [...WRITER_KINDS] },
            level: { type: 'integer', minimum: 1, maximum: 6 },
            list: { type: 'string', enum: ['none', 'bullet', 'number'] },
          },
          required: ['action', 'id'],
        },
      },
    },
    ['document', 'changes'],
  ),
  tool(
    'list_todos',
    'List to-dos',
    'To-dos: the person’s own (only they see them) and each area’s they see – an area’s list is its project plan. With area: that area’s only. Each with id, number, status, priority, who does it, start and due date, place, project and milestone – in the order they stand in, what is under way first.',
    {
      area: { type: 'string', description: 'An area id: only its to-dos.' },
      open_only: { type: 'boolean', description: 'true: without done and canceled ones.' },
    },
    [],
    read,
  ),
  tool(
    'read_todo',
    'Read a to-do',
    'One to-do in full – with its description, where it came from, its sub-tasks and its thread (who made it, each change, the comments) – by its id or its number („12“ for #12).',
    { todo: { type: 'string' } },
    ['todo'],
    read,
  ),
  tool(
    'create_todo',
    'Create a to-do',
    'Makes a to-do. With area: in that area, seen by its people (needs edit rights there); without: the person’s own, only they see it. It goes into the backlog unless status says otherwise (todo: „Zu tun“). Only when the person asks for to-dos or for planning work as tasks.',
    {
      title: { type: 'string', description: 'Short, as a task: what is to be done.' },
      area: { type: 'string', description: 'An area id; left out: the person’s own.' },
      ...todoProperties,
      parent: {
        type: 'string',
        description:
          'Makes it a sub-task of this to-do (id or number) – one of the same place, itself no sub-task.',
      },
    },
    ['title'],
  ),
  tool(
    'update_todo',
    'Change a to-do',
    'Changes a to-do (by id or number): only the fields given. status moves it between the columns (backlog, todo …) – one waiting in the person’s Eingang is taken in by that. area moves it to another place – an area id, or null for the person’s own; whoever would not see it there is no longer the one doing it.',
    {
      todo: { type: 'string' },
      title: { type: 'string' },
      area: { type: ['string', 'null'] },
      ...todoProperties,
      before: {
        type: ['string', 'null'],
        description:
          'Its place on the timeline: before this to-do (id or number) of the milestone and place it ends up in; null: last there. list_todos lists them in that order. Put into another milestone or place without it: last.',
      },
      blocked_by: {
        type: 'array',
        items: { type: 'string' },
        description:
          'What it waits on („Wartet auf“): to-dos (id or number) of its own place and project, the whole list as it should stand – [] waits on nothing. Itself or a loop is refused.',
      },
      parent: {
        type: ['string', 'null'],
        description:
          'The to-do it is a sub-task of (id or number) – one of the same place, itself no sub-task; null: none.',
      },
      inbox: {
        type: 'string',
        enum: ['accept', 'decline', 'put_back'],
        description:
          'For one „in triage“ (in the Eingang: made by an agent, or for someone else): accept takes it in, into the backlog; decline gives one a person wrote back to them with your reason, and cancels any other. put_back: any to-do into the Eingang (again). Only when the person says so.',
      },
      reason: {
        type: 'string',
        description:
          'With inbox: decline – why, politely and in the person’s language: whoever wrote it reads it. Needed when it goes back to them.',
      },
    },
    ['todo'],
  ),
  tool(
    'comment_todo',
    'Comment on a to-do',
    'Writes a comment under a to-do (id or number), under the person’s name – everyone who sees the to-do reads it. Only when the person asks for it; write as they would, in their language.',
    { todo: { type: 'string' }, text: { type: 'string' } },
    ['todo', 'text'],
  ),
  tool(
    'send_todo',
    'Send the agent on a to-do',
    'Sends the agent given a to-do (id or number) to work on it („Losschicken“) – with agent: gives it that one first. It works on the server with the person’s rights and says in the to-do’s thread how it goes (read_todo, read_agent). Sent again, it goes on where it was. Only when the person asks for it.',
    {
      todo: { type: 'string' },
      agent: { type: 'string', description: 'An agent’s id (list_agents) or name.' },
    },
    ['todo'],
  ),
  tool(
    'delete_todo_comment',
    'Delete a comment on a to-do',
    'Deletes one of the person’s own comments under a to-do, for good (its id: read_todo). Only when the person asks for it.',
    { comment: { type: 'string' } },
    ['comment'],
    { destructiveHint: true, openWorldHint: false },
  ),
  tool(
    'delete_todo',
    'Delete a to-do',
    'Deletes a to-do (id or number) with its thread and files, for good; its sub-tasks stay, on their own. Only when the person asks to delete it – one merely dropped gets the status canceled.',
    { todo: { type: 'string' } },
    ['todo'],
    { destructiveHint: true, openWorldHint: false },
  ),
  tool(
    'list_projects',
    'List projects',
    'The projects the to-dos stand in: the person’s own and those of the areas they see (with area: that area’s only) – id, name, place, its page if it has one.',
    { area: { type: 'string', description: 'An area id: only its projects.' } },
    [],
    read,
  ),
  tool(
    'create_project',
    'Create a project',
    'Makes a project for to-dos: in an area, or (without area) among the person’s own. create_todo and update_todo make one too, by naming it.',
    {
      name: { type: 'string' },
      area: { type: 'string', description: 'An area id; left out: the person’s own.' },
      page: PROJECT_PAGE,
    },
    ['name'],
  ),
  tool(
    'update_project',
    'Change a project',
    'Renames a project (its page with it), or makes its page. To move to-dos into one: update_todo’s project.',
    { project: planRef('project'), name: { type: 'string' }, page: PROJECT_PAGE },
    ['project'],
  ),
  tool(
    'delete_project',
    'Delete a project',
    'Deletes a project: its to-dos and milestones stay, without it; its page goes to the „Papierkorb“. Only when the person asks for it.',
    { project: planRef('project') },
    ['project'],
    { destructiveHint: true, openWorldHint: false },
  ),
  tool(
    'list_milestones',
    'List milestones',
    'The milestones to-dos lead to: the person’s own and those of the areas they see (with area: that area’s only) – id, name, when due, place, project.',
    { area: { type: 'string', description: 'An area id: only its milestones.' } },
    [],
    read,
  ),
  tool(
    'create_milestone',
    'Create a milestone',
    'Makes a milestone: in an area, or (without area) among the person’s own; in a project of that place if one is named. create_todo and update_todo make one too, by naming it.',
    {
      name: { type: 'string' },
      area: { type: 'string', description: 'An area id; left out: the person’s own.' },
      project: {
        type: 'string',
        description: 'A project of that place, by name (made if there is none of that name yet).',
      },
      due: todoProperties.due,
    },
    ['name'],
  ),
  tool(
    'update_milestone',
    'Change a milestone',
    'Renames a milestone or moves when it is due: only the fields given.',
    {
      milestone: planRef('milestone'),
      name: { type: 'string' },
      due: todoProperties.due,
    },
    ['milestone'],
  ),
  tool(
    'delete_milestone',
    'Delete a milestone',
    'Deletes a milestone; its to-dos stay, without it. Only when the person asks for it.',
    { milestone: planRef('milestone') },
    ['milestone'],
    { destructiveHint: true, openWorldHint: false },
  ),
];

/**
 * The person's own beyond the files: their conversations (posted under their name), their
 * mailboxes and mail, their agents, their settings – each as the person may, nothing more.
 */
const PERSON_INPUTS = {
  list_conversations: z.object({}),
  read_conversation: z.object({ conversation: id }),
  post_message: z.object({
    conversation: id,
    text: chatPostSchema.shape.text.default(''),
    files: z.array(id).max(MAX_ATTACHMENTS).optional(),
    reply_to: id.optional(),
    send_at: z.iso.datetime({ offset: true }).optional(),
  }),
  list_agents: z.object({}),
  read_agent: z.object({ agent: id, chat: id.optional() }),
  message_agent: z.object({
    agent: id.optional(),
    text: cloudAgentInputSchema.shape.text,
    area: id.optional(),
  }),
};
type PersonName = keyof typeof PERSON_INPUTS;

const personTool = (
  name: PersonName,
  title: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[],
  annotations: McpTool['annotations'] = { openWorldHint: false },
): McpTool => ({
  name,
  title,
  description,
  inputSchema: {
    type: 'object',
    properties: { ...properties, ...workspaceProperty },
    ...(required.length ? { required } : {}),
  },
  annotations,
});

/** An agent's tool (`Anthropic` form) as an app's – the mail's and the settings'. */
const asAppTool = (
  each: { name: string; description?: string; input_schema: unknown },
  title: string,
  annotations: McpTool['annotations'],
): McpTool => {
  const schema = each.input_schema as { properties?: Record<string, unknown>; required?: string[] };
  return {
    name: each.name,
    title,
    description: each.description ?? title,
    inputSchema: {
      type: 'object',
      properties: { ...(schema.properties ?? {}), ...workspaceProperty },
      ...(schema.required?.length ? { required: schema.required } : {}),
    },
    annotations,
  };
};

const MAIL_TITLES: Record<MailToolName, string> = {
  list_mailboxes: 'List the mailboxes',
  prepare_mailbox: 'Prepare a mailbox to connect',
  update_mailbox: 'Change a mailbox',
  check_mailbox: 'Check a mailbox',
  search_mail: 'Search the mail',
  read_mail_thread: 'Read a mail conversation',
  draft_mail_reply: 'Draft a reply',
  draft_mail: 'Draft a new mail',
  find_mail_address: 'Find a mail address',
  mark_mail: 'Mark a mail read, unread or spam',
  delete_mail: 'Delete a mail conversation',
  send_mail: 'Send a drafted mail',
  file_mail_attachment: 'Put an attachment into the files',
  list_mail_rules: 'List the sender rules',
  add_mail_rule: 'Block or trust a sender',
  delete_mail_rule: 'Delete a sender rule',
  unsubscribe_mail: 'Unsubscribe from a newsletter',
};
const MAIL_READING = new Set<string>([
  'list_mailboxes',
  'list_mail_rules',
  'search_mail',
  'find_mail_address',
  'read_mail_thread',
]);

const PERSON_TOOLS: McpTool[] = [
  personTool(
    'list_conversations',
    'List the conversations',
    "The workspace's messages: the conversations the person sees – each area's channel and the channels in it, their groups and direct conversations – with id, kind and name.",
    {},
    [],
    read,
  ),
  personTool(
    'read_conversation',
    'Read a conversation',
    'The latest messages of a conversation, by its id (from list_conversations).',
    { conversation: { type: 'string' } },
    ['conversation'],
    read,
  ),
  personTool(
    'post_message',
    'Write in a conversation',
    `Writes a message (at most ${MAX_MESSAGE_LENGTH} characters, Markdown as the chat shows it – **bold**, lists, links –, „@first name“ names someone) into a conversation under the person's name – everyone there reads it at once. Only when the person asks for exactly this message.`,
    {
      conversation: { type: 'string' },
      text: { type: 'string', description: 'Its words – may be empty when files go.' },
      files: {
        type: 'array',
        items: { type: 'string' },
        description: `Cloud files to send along (file ids from list_folder or search_files, at most ${MAX_ATTACHMENTS}) – pointed to, not copied: who may not open one there does not see it.`,
      },
      reply_to: {
        type: 'string',
        description:
          'A message of this conversation (its id from read_conversation) answered – quoted above it, as „Antworten“ does.',
      },
      send_at: {
        type: 'string',
        description:
          'Optional: when it goes instead of now – an ISO date-time with its offset (2026-12-01T09:00:00+01:00), later than now and at most a year ahead. Until then only the person sees it, above their field (they can send it at once or delete it); then it is posted as if sent that moment.',
      },
    },
    ['conversation'],
  ),
  personTool(
    'list_agents',
    'List the agents',
    'The agents the person sees: their own and those shared with them – id, name, what it is about, whether it works right now, whose it is and where it is shared.',
    {},
    [],
    read,
  ),
  personTool(
    'read_agent',
    'Read an agent’s chat',
    "An agent's latest messages – what it was asked and what it answered, whether it still works – by its id (from list_agents): in its first chat, or in an order's (chat: the id message_agent gave).",
    { agent: { type: 'string' }, chat: { type: 'string' } },
    ['agent'],
    read,
  ),
  personTool(
    'message_agent',
    'Give an agent an order',
    'Sends an order to one of the agents (agent: its id) – or, without agent, to the person’s own agent, as an order of its own (area: the id of the area it is about). It works on the server with the person’s rights; read_agent shows how far it is.',
    {
      agent: { type: 'string' },
      text: { type: 'string', description: 'The order, as the person would write it.' },
      area: { type: 'string' },
    },
    ['text'],
  ),
  ...MAIL_TOOLS.map((each) =>
    asAppTool(
      // No card in an app: its client asks before a destructive tool.
      each.name === 'unsubscribe_mail'
        ? { ...each, description: each.description!.replace(UNSUBSCRIBE_ON_CARD, '') }
        : each,
      MAIL_TITLES[each.name as MailToolName],
      MAIL_READING.has(each.name)
        ? read
        : ['delete_mail', 'send_mail', 'unsubscribe_mail'].includes(each.name)
          ? { destructiveHint: true, openWorldHint: true }
          : { openWorldHint: true },
    ),
  ),
  // Reading only: an app does not change the person's settings – they do, in Slider.
  ...SETTINGS_TOOLS.filter((each) => each.name === 'read_settings').map((each) =>
    asAppTool(each, 'Read the settings', read),
  ),
];
const PERSON_NAMES = new Set<string>(Object.keys(PERSON_INPUTS));
const MAIL_NAMES = new Set<string>(Object.keys(MAIL_INPUTS));
const SETTINGS_NAMES = new Set<string>(['read_settings']);
const ALL_PERSON = new Set<string>(PERSON_TOOLS.map((each) => each.name));

/** All an app gets: Cloud's tools for the files and pages, the chats' for messages and mail. */
export const APP_TOOLS: McpTool[] = [
  ...MCP_TOOLS,
  ...CLOUD_MCP_TOOLS,
  ...MORE_TOOLS,
  ...PERSON_TOOLS,
  // The to-dos once more, in the shape every app of a cell offers its tasks in.
  ...TASK_CONTRACT_TOOLS,
  // The calendars (`calendar/agent-tools.ts`), as the person may.
  ...CALENDAR_TOOLS.map((each): McpTool => ({
    name: each.name,
    title: each.title,
    description: each.description,
    inputSchema: {
      type: 'object',
      properties: { ...each.properties, ...workspaceProperty },
      ...(each.required.length ? { required: each.required } : {}),
    },
    annotations: each.reads
      ? read
      : each.name.startsWith('delete_')
        ? { destructiveHint: true, openWorldHint: false }
        : { openWorldHint: false },
  })),
];
const CLOUD_NAMES = new Set(CLOUD_MCP_TOOLS.map((tool) => tool.name));
const MORE_NAMES = new Set<string>(MORE_TOOLS.map((each) => each.name));
const CALENDAR_NAMES = new Set<string>(CALENDAR_TOOL_NAMES);

/** One call: who, where it may reach, and who hears a document change. */
interface Call {
  deps: AppDeps;
  caller: McpCaller;
  userId: string;
  /** The workspace named, or the connection's – `null`: any of the person's. */
  held: string | null;
  /** The workspace to list and make things in: the one named, else the first. */
  workspaceId: () => Promise<string>;
  live: DocumentLive;
}

/** Only where the call may reach: a thing elsewhere is not there. */
function within(call: Call, workspaceId: string, what: string): void {
  if (call.held && call.held !== workspaceId) throw new ToolChatError(`Nothing with id ${what}.`);
}

async function nodeOf(call: Call, nodeId: string, min: 'view' | 'edit' = 'view') {
  const loaded = await loadNode(call.deps, call.userId, nodeId, min);
  within(call, loaded.node.workspaceId, nodeId);
  return loaded;
}

async function personNamed(call: Call, workspaceId: string, wanted: string) {
  const all = await listPeople(call.deps, call.userId, workspaceId);
  const key = searchFold(wanted);
  const exact = all.filter((each) => each.id === wanted || searchFold(each.email) === key);
  const found = exact.length > 0 ? exact : all.filter((each) => searchFold(each.name) === key);
  if (found.length === 1 && found[0]) return found[0];
  if (found.length > 1)
    throw new ToolChatError(
      `${found.length} people are called "${wanted}" – name one by e-mail address: ${found.map((each) => each.email).join(', ')}.`,
    );
  throw new ToolChatError(
    `Nobody "${wanted}" in the workspace. Its people: ${all.map((each) => `${each.name} (${each.email})`).join(', ')}.`,
  );
}

const day = (iso: string) => iso.slice(0, 10);
const areaLine = (area: CloudArea) =>
  `area ${area.id} „${area.name}“ – ${area.visibility === 'workspace' ? 'everyone in the workspace sees it' : area.visibility === 'parent' ? 'whoever sees the area above sees it, and its people' : 'only its people see it'}; people: ${area.members.map((each) => each.name).join(', ') || 'none named'}; ${area.fileCount} files; the person may ${area.access}`;
/** An area the call may reach, as the person sees it. */
async function areaOf(call: Call, areaId: string): Promise<CloudArea> {
  const workspaceId = call.held ?? (await call.workspaceId());
  const ctx = await cloudContext(call.deps.db, workspaceId, call.userId);
  const found = (await listAreas(call.deps, ctx)).find((each) => each.id === areaId);
  if (!found) throw new ToolChatError(`No area with id ${areaId} – list_areas shows them.`);
  return found;
}

// ── Pages ────────────────────────────────────────────────────────────────────

/** A place's Startseite: an area's own page (its tab „Seite“), one's own pages', a folder's. */
const HOME_PAGE = 'Startseite.md';
/** The folder at the top of one's own files one's own pages lie in. */
const NOTES_FOLDER = 'Notizen';
const isPage = (node: { kind: string; name: string }) =>
  node.kind === 'file' && /\.(md|markdown)$/i.test(node.name);
const pageTitle = (name: string) => name.replace(/\.(md|markdown)$/i, '');
const isHome = (name: string) => name.toLowerCase() === HOME_PAGE.toLowerCase();
const pageLink = (deps: AppDeps, workspaceId: string, pageId: string) =>
  `${deps.config.webOrigin}/w/${workspaceId}/dateien/seite/${pageId}`;
/** A page under another: its link on a line of its own, as the editor writes it. */
const subPageLine = (page: { id: string; name: string }) =>
  `[[file:${page.id}|${page.name.replace(/[\]|\n]/g, ' ')}]]`;
/** A title as a page's file name: what a name may not hold becomes a dash. */
const pageFileName = (title: string) =>
  // eslint-disable-next-line no-control-regex
  `${title.replace(/[\\/\u0000-\u001f\u007f]/g, '-').trim() || 'Neue Seite'}.md`;

/** Where a page tool works: an area's top, a folder, or one's own pages („Notizen“). */
interface PagePlace {
  workspaceId: string;
  areaId?: string;
  parentId?: string;
  /** One's own: the folder „Notizen“, made with the first page. */
  own: boolean;
}

async function pagePlace(
  call: Call,
  input: { folder?: string; area?: string; own?: boolean },
): Promise<PagePlace> {
  if ([input.folder, input.area, input.own].filter((each) => each !== undefined).length > 1)
    throw new ToolChatError('Say one place: folder, area or own.');
  const workspaceId = await call.workspaceId();
  if (input.area) {
    const area = await areaOf(call, input.area);
    return { workspaceId: area.workspaceId, areaId: area.id, own: false };
  }
  if (input.folder) {
    const { node } = await nodeOf(call, input.folder);
    if (node.kind !== 'folder') throw new ToolChatError(`No folder with id ${input.folder}.`);
    return { workspaceId: node.workspaceId, parentId: node.id, own: false };
  }
  return { workspaceId, own: true };
}

/** The pages lying in a place (own: in „Notizen“, none yet if it is not there). */
async function pagesIn(call: Call, place: PagePlace) {
  const list = (query: { folder?: string; area?: string }) =>
    listNodes(call.deps, call.userId, place.workspaceId, {
      scope: 'folder',
      ...query,
      app: 'pages',
    });
  if (!place.own) {
    const { nodes } = await list(
      place.areaId ? { area: place.areaId } : { folder: place.parentId! },
    );
    return { nodes: nodes.filter(isPage), parentId: place.parentId };
  }
  const top = await list({});
  const notes = top.nodes.find((each) => each.kind === 'folder' && each.name === NOTES_FOLDER);
  if (!notes) return { nodes: [], parentId: undefined };
  const { nodes } = await list({ folder: notes.id });
  return { nodes: nodes.filter(isPage), parentId: notes.id };
}

/** A page's Markdown as it stands. */
async function pageText(call: Call, pageId: string, min: 'view' | 'edit' = 'view') {
  const { node } = await nodeOf(call, pageId, min);
  if (!isPage(node)) throw new ToolChatError(`${pageId} is no page – list_pages shows them.`);
  const [version] = node.currentVersionId
    ? await call.deps.db
        .select({ storageKey: cloudVersions.storageKey })
        .from(cloudVersions)
        .where(eq(cloudVersions.id, node.currentVersionId))
    : [];
  const bytes = version ? await call.deps.storage.get(version.storageKey) : null;
  return { node, text: bytes ? new TextDecoder().decode(bytes) : '' };
}

/** Bytes as an upload: a page made, or its next version. */
const pageBytes = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  return {
    data: (async function* () {
      yield bytes;
    })(),
    size: bytes.byteLength,
    mimeType: 'text/markdown',
  };
};

/** A page's next version: who has it open gets it read in (`page-live.ts`). */
async function writePageText(
  call: Call,
  page: { id: string; name: string; workspaceId: string },
  text: string,
) {
  await storeUpload(
    call.deps,
    call.userId,
    page.workspaceId,
    { name: page.name, nodeId: page.id },
    pageBytes(text),
  );
}

async function runPageTool(
  call: Call,
  name: 'list_pages' | 'create_page' | 'write_page',
  raw: unknown,
): Promise<string> {
  const { deps } = call;
  if (name === 'list_pages') {
    const place = await pagePlace(call, INPUTS.list_pages.parse(raw));
    const { nodes } = await pagesIn(call, place);
    const sorted = [...nodes].sort((a, b) => Number(isHome(b.name)) - Number(isHome(a.name)));
    return (
      sorted
        .map(
          (each) =>
            `page ${each.id} „${pageTitle(each.name)}“${isHome(each.name) ? ' (Startseite)' : ''}: ${pageLink(deps, place.workspaceId, each.id)}`,
        )
        .join('\n') || 'No pages here yet – create_page makes the first.'
    );
  }
  if (name === 'write_page') {
    const input = INPUTS.write_page.parse(raw);
    const { node, text } = await pageText(call, input.page, 'edit');
    // Its front matter stays: the AI writes the page's words.
    await writePageText(call, node, textWithPlainLinks(keepFrontMatter(text, input.content), text));
    return `Written: „${pageTitle(node.name)}“ (page id ${node.id}): ${pageLink(deps, node.workspaceId, node.id)}`;
  }
  const input = INPUTS.create_page.parse(raw);
  const home = input.title.toLowerCase() === pageTitle(HOME_PAGE).toLowerCase();
  if (input.under && (input.folder || input.area || input.own !== undefined))
    throw new ToolChatError('A sub-page lies beside its page: say under or a place, not both.');
  if (input.under && home)
    throw new ToolChatError('„Startseite“ is a place’s own page, not a sub-page.');
  // Where it lies and which page links it: the page named, else the place's Startseite.
  let parent: { id: string; name: string; workspaceId: string } | null = null;
  let at: { workspaceId: string; areaId?: string; parentId?: string; path?: string };
  if (input.under) {
    const { node } = await pageText(call, input.under, 'edit');
    parent = node;
    at = node.parentId
      ? { workspaceId: node.workspaceId, parentId: node.parentId }
      : { workspaceId: node.workspaceId, areaId: node.areaId ?? undefined };
  } else {
    const place = await pagePlace(call, input);
    const { nodes, parentId } = await pagesIn(call, place);
    at = place.own
      ? parentId
        ? { workspaceId: place.workspaceId, parentId }
        : { workspaceId: place.workspaceId, path: NOTES_FOLDER }
      : { workspaceId: place.workspaceId, areaId: place.areaId, parentId: place.parentId };
    const existing = nodes.find((each) => isHome(each.name));
    if (home && existing)
      throw new ToolChatError(
        `This place has its Startseite already (page ${existing.id}) – change it with write_page or edit_document.`,
      );
    if (!home) {
      if (existing) parent = { ...existing, workspaceId: place.workspaceId };
      else {
        // None yet: the place's Startseite is made, so the new page is reached from it.
        const title = place.areaId ? (await areaOf(call, place.areaId)).name : 'Seiten';
        const { node } = await storeUpload(
          deps,
          call.userId,
          at.workspaceId,
          { name: HOME_PAGE, ifVersion: 'none', app: 'pages', ...placeOf(at) },
          pageBytes(`# ${title}\n`),
        );
        parent = { ...node, workspaceId: at.workspaceId };
        if (at.path) at = { workspaceId: at.workspaceId, parentId: node.parentId ?? undefined };
      }
    }
  }
  const { node: made } = await storeUpload(
    deps,
    call.userId,
    at.workspaceId,
    {
      name: home ? HOME_PAGE : pageFileName(input.title),
      app: 'pages',
      ...(home ? { ifVersion: 'none' } : { keepBoth: true }),
      ...placeOf(at),
    },
    pageBytes(textWithPlainLinks(input.content ?? '')),
  );
  if (parent) {
    // As a line added (`edit_document`): its other lines, their comments and who has it open
    // stay as they are.
    const last = (await openDocument(deps, call.userId, parent.id)).content.blocks.at(-1);
    if (last)
      await writeChanges(call, parent.id, [
        { action: 'insert', id: last.id, text: subPageLine(made) },
      ]);
    else await writePageText(call, parent, `${subPageLine(made)}\n`);
  }
  return [
    `Created „${pageTitle(made.name)}“ (page id ${made.id}): ${pageLink(deps, at.workspaceId, made.id)}`,
    parent
      ? `Linked at the end of „${pageTitle(parent.name)}“ (page id ${parent.id}).`
      : 'It is the place’s Startseite.',
  ].join('\n');
}

/** An upload's place: a folder, an area's top, or folders made on the way (`path`). */
const placeOf = (at: { areaId?: string; parentId?: string; path?: string }) => ({
  ...(at.parentId ? { parentId: at.parentId } : at.areaId ? { areaId: at.areaId } : {}),
  ...(at.path ? { path: at.path } : {}),
});

/** Writes changes into a document as one step of its own; what does not fit is said. */
async function writeChanges(
  call: Call,
  documentId: string,
  changes: z.infer<typeof changeSchema>[],
): Promise<number> {
  const opened = await openDocument(call.deps, call.userId, documentId);
  let plan: ReturnType<typeof planChanges>;
  try {
    plan = planChanges(opened.content.blocks, changes);
  } catch (error) {
    if (error instanceof PlanError) throw new ToolChatError(error.message);
    throw error;
  }
  if (plan.operations.length === 0) return 0;
  await editDocument(
    call.deps,
    call.live,
    call.userId,
    documentId,
    { operations: plan.operations, clientEditId: crypto.randomUUID() },
    { apart: true, byAi: true },
  );
  return plan.operations.length;
}

const TODO_TOOL_NAMES = [
  'list_todos',
  'read_todo',
  'create_todo',
  'update_todo',
  'comment_todo',
  'send_todo',
  'delete_todo_comment',
  'delete_todo',
  'list_projects',
  'create_project',
  'update_project',
  'delete_project',
  'list_milestones',
  'create_milestone',
  'update_milestone',
  'delete_milestone',
] as const satisfies readonly MoreName[];
type TodoToolName = (typeof TODO_TOOL_NAMES)[number];
const isTodoTool = (name: MoreName): name is TodoToolName =>
  (TODO_TOOL_NAMES as readonly string[]).includes(name);

/** The project, milestone or agent an app names, among those listed: by id, else by a name only one has. */
function planNamed<T extends { id: string; name: string }>(
  kind: 'project' | 'milestone' | 'agent',
  all: readonly T[],
  ref: string,
): T {
  const byId = all.filter((each) => each.id === ref);
  const found = byId.length
    ? byId
    : all.filter((each) => searchFold(each.name) === searchFold(ref));
  if (found.length === 1 && found[0]) return found[0];
  throw new ToolChatError(
    found.length
      ? `${found.length} ${kind}s are called "${ref}" – name it by id (list_${kind}s).`
      : `No ${kind} "${ref}" (list_${kind}s).`,
  );
}

/** To-dos as the person may (`services/todos.ts`) – an app works as them, under their name. */
async function runTodoTool(call: Call, name: TodoToolName, raw: unknown): Promise<string> {
  const { deps, userId } = call;
  const workspaceId = await call.workspaceId();
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  const line = (todo: Parameters<typeof todoLine>[0], around?: Parameters<typeof todoLine>[2]) =>
    todoLine(todo, (areaId) => ctx.areas.get(areaId)?.row.name, around);
  const who = async (assignee: string | null | undefined) =>
    assignee ? (await personNamed(call, workspaceId, assignee)).id : assignee;
  const whichAgent = async (agent: string | null | undefined) => {
    if (!agent) return agent;
    const all = await listCloudAgents(deps, userId, workspaceId);
    return planNamed(
      'agent',
      all.map((each) => ({ id: each.id, name: each.title })),
      agent,
    ).id;
  };
  const placeName = (areaId: string | null) =>
    areaId ? `area „${ctx.areas.get(areaId)?.row.name}“` : 'own';
  const projects = (area?: string) => listProjects(deps, userId, workspaceId, { areaId: area });
  const milestones = (area?: string) => listMilestones(deps, userId, workspaceId, { areaId: area });
  switch (name) {
    case 'list_todos': {
      const input = INPUTS.list_todos.parse(raw);
      const list = await listTodos(deps, userId, workspaceId, { areaId: input.area });
      return (
        list
          .filter((todo) => !input.open_only || isOpenTodo(todo.status))
          // As on the timeline: each milestone's lines in their order.
          .sort((a, b) => a.position - b.position || a.number - b.number)
          .map((todo) => line(todo, list))
          .join('\n') || 'No to-dos.'
      );
    }
    case 'read_todo': {
      const todo = await todoByRef(deps, userId, workspaceId, INPUTS.read_todo.parse(raw).todo);
      const around = await listTodos(deps, userId, workspaceId, {
        areaId: todo.areaId ?? undefined,
      });
      const waiting = waitingOn(todo, around);
      return [
        line(todo, around),
        waiting ? `\nWaiting on it: ${waiting}` : '',
        todo.description ? `\n${todo.description}` : '',
        todo.source?.url ? `\nFrom a mail; where it is done: ${todo.source.url}` : '',
        todo.attachments?.length
          ? `\nFiles on it:\n${todo.attachments.map((file) => `- ${file.id}: ${file.name}`).join('\n')}`
          : '',
        await todoThreadText(deps, userId, todo, around),
        `\n${deps.config.webOrigin}/w/${workspaceId}/dateien/${todo.areaId ? `bereich/${todo.areaId}/aufgaben` : 'aufgaben'}`,
      ].join('');
    }
    case 'create_todo': {
      const input = INPUTS.create_todo.parse(raw);
      const projectId = await projectNamed(
        deps,
        userId,
        workspaceId,
        input.area ?? null,
        input.project,
      );
      const todo = await createTodo(
        deps,
        userId,
        workspaceId,
        {
          title: input.title,
          description: input.description,
          areaId: input.area ?? null,
          projectId,
          // Planned, not begun, unless it is said (the user, 2026-12-24).
          status: input.status ?? 'backlog',
          priority: input.priority as TodoPriority | undefined,
          assigneeId: await who(input.assignee),
          assigneeAgentId: await whichAgent(input.agent),
          startOn: input.start,
          dueOn: input.due,
          milestoneId: input.milestone
            ? await milestoneNamed(
                deps,
                userId,
                workspaceId,
                input.area ?? null,
                input.milestone,
                projectId,
              )
            : undefined,
          parentId: input.parent
            ? (await todoByRef(deps, userId, workspaceId, input.parent)).id
            : undefined,
          attachments: input.files,
        },
        { ai: true, viewer: call.caller.viewer },
      );
      return `Made: ${line(todo)}`;
    }
    case 'update_todo': {
      const input = INPUTS.update_todo.parse(raw);
      const todo = await todoByRef(deps, userId, workspaceId, input.todo);
      // One it may only see is refused before a project or milestone is made for it.
      if (!todo.canEdit) throw forbidden('In diesem Bereich darfst du nur ansehen.');
      // Its place after the change – a milestone named is looked for (or made) there.
      const areaId = input.area !== undefined ? input.area : todo.areaId;
      const projectId =
        input.project !== undefined
          ? await projectNamed(deps, userId, workspaceId, areaId, input.project)
          : areaId !== todo.areaId
            ? null
            : (todo.project?.id ?? null);
      if (input.inbox === 'decline')
        await declineTodo(deps, userId, todo.id, input.reason, { ai: true });
      const changed = await updateTodo(
        deps,
        userId,
        todo.id,
        {
          title: input.title,
          description: input.description,
          areaId: input.area,
          projectId: input.project !== undefined ? projectId : undefined,
          // Declining says what becomes of it: back in its writer's „Eingang“, or dropped.
          status: input.inbox === 'decline' ? undefined : input.status,
          priority: input.priority as TodoPriority | undefined,
          assigneeId: await who(input.assignee),
          assigneeAgentId: await whichAgent(input.agent),
          startOn: input.start,
          dueOn: input.due,
          milestoneId: input.milestone
            ? await milestoneNamed(deps, userId, workspaceId, areaId, input.milestone, projectId)
            : input.milestone,
          blockedBy: input.blocked_by
            ? await blockersByRef(deps, userId, workspaceId, input.blocked_by)
            : undefined,
          // Moved to a column out of the person's „Eingang“, it is taken in, as on the board.
          ...(input.status && !input.inbox && waitsFor(todo, userId) && { triage: false }),
          attachments: input.files,
          ...(input.inbox === 'put_back'
            ? {
                triage: true,
                // Done or dropped, it is open again there.
                ...(!input.status && !isOpenTodo(todo.status) && { status: 'todo' as const }),
                ...(await threadChange(deps, userId, workspaceId, todo, { parent: input.parent })),
              }
            : await threadChange(deps, userId, workspaceId, todo, {
                ...input,
                inbox: input.inbox,
              })),
        },
        { ai: true, viewer: call.caller.viewer },
      );
      // What it waits on by number: the to-dos of its place.
      const around = input.blocked_by?.length
        ? await listTodos(deps, userId, workspaceId, { areaId: changed.areaId ?? undefined })
        : undefined;
      if (input.before === undefined) return `Changed: ${line(changed, around)}`;
      const placed = await updateTodo(deps, userId, todo.id, {
        position: await positionBefore(deps, userId, changed, input.before),
      });
      return `Changed: ${line(placed, around)}`;
    }
    case 'comment_todo': {
      const input = INPUTS.comment_todo.parse(raw);
      const todo = await todoByRef(deps, userId, workspaceId, input.todo);
      await addTodoComment(deps, userId, todo.id, input.text);
      return `Commented on #${todo.number}.`;
    }
    case 'send_todo': {
      const input = INPUTS.send_todo.parse(raw);
      const todo = await todoByRef(deps, userId, workspaceId, input.todo);
      const { viewer } = call.caller;
      if (input.agent)
        await updateTodo(
          deps,
          userId,
          todo.id,
          { assigneeAgentId: await whichAgent(input.agent) },
          { ai: true, viewer },
        );
      // Its order is the to-do's words, never taken for the person's own (`orderOnTodo`).
      const sent = await sendTodoAgent(deps, viewer, todo.id);
      return `„${sent.assigneeAgent?.title}“ works on #${sent.number} now (read_agent ${sent.assigneeAgent?.id}).`;
    }
    case 'delete_todo_comment': {
      const { comment } = INPUTS.delete_todo_comment.parse(raw);
      await deleteTodoComment(deps, userId, comment);
      return 'Deleted.';
    }
    case 'delete_todo': {
      const todo = await todoByRef(deps, userId, workspaceId, INPUTS.delete_todo.parse(raw).todo);
      await deleteTodo(deps, userId, todo.id);
      return `Deleted: #${todo.number} ${todo.title}.`;
    }
    case 'list_projects': {
      const list = await projects(INPUTS.list_projects.parse(raw).area);
      return (
        list
          .map(
            (one) =>
              `${one.id}: ${one.name} – ${placeName(one.areaId)}${one.pageId ? `, page id ${one.pageId}` : ''}`,
          )
          .join('\n') || 'No projects.'
      );
    }
    case 'create_project': {
      const input = INPUTS.create_project.parse(raw);
      const made = await createProject(deps, userId, workspaceId, {
        name: input.name,
        areaId: input.area ?? null,
      });
      const page = input.page && (await writeProjectPage(deps, userId, made.id, input.page));
      return `Made: ${made.id}: ${made.name} – ${placeName(made.areaId)}${page ? `, page id ${page.id}` : ''}.`;
    }
    case 'update_project': {
      const input = INPUTS.update_project.parse(raw);
      const one = planNamed('project', await projects(), input.project);
      if (input.page && one.pageId)
        throw new ToolChatError(
          `It has a page already (${one.pageId}) – edit_document or write_page.`,
        );
      const changed = input.name
        ? await updateProject(deps, userId, one.id, { name: input.name })
        : one;
      const page = input.page && (await writeProjectPage(deps, userId, one.id, input.page));
      return `Changed: ${changed.name}${page ? `, page id ${page.id}` : ''}.`;
    }
    case 'delete_project': {
      const input = INPUTS.delete_project.parse(raw);
      const one = planNamed('project', await projects(), input.project);
      await deleteProject(deps, userId, one.id);
      return `Deleted: ${one.name}.`;
    }
    case 'list_milestones': {
      const { area } = INPUTS.list_milestones.parse(raw);
      const [list, around] = await Promise.all([milestones(area), projects(area)]);
      return (
        list
          .map((one) => {
            const project = around.find((each) => each.id === one.projectId);
            return `${one.id}: ${one.name}${one.dueOn ? ` (due ${one.dueOn})` : ''} – ${placeName(one.areaId)}${project ? `, project „${project.name}“` : ''}`;
          })
          .join('\n') || 'No milestones.'
      );
    }
    case 'create_milestone': {
      const input = INPUTS.create_milestone.parse(raw);
      const areaId = input.area ?? null;
      const made = await createMilestone(deps, userId, workspaceId, {
        name: input.name,
        areaId,
        projectId: await projectNamed(deps, userId, workspaceId, areaId, input.project),
        dueOn: input.due,
      });
      return `Made: ${made.id}: ${made.name} – ${placeName(made.areaId)}.`;
    }
    case 'update_milestone': {
      const input = INPUTS.update_milestone.parse(raw);
      const one = planNamed('milestone', await milestones(), input.milestone);
      const changed = await updateMilestone(deps, userId, one.id, {
        name: input.name,
        dueOn: input.due,
      });
      return `Changed: ${changed.name}${changed.dueOn ? ` (due ${changed.dueOn})` : ''}.`;
    }
    case 'delete_milestone': {
      const input = INPUTS.delete_milestone.parse(raw);
      const one = planNamed('milestone', await milestones(), input.milestone);
      await deleteMilestone(deps, userId, one.id);
      return `Deleted: ${one.name}.`;
    }
  }
}

async function runMore(call: Call, name: MoreName, raw: unknown): Promise<string> {
  const { deps, userId } = call;
  if (isTodoTool(name)) return runTodoTool(call, name, raw);
  switch (name) {
    case 'list_areas': {
      const ctx = await cloudContext(deps.db, await call.workspaceId(), userId);
      const areas = await listAreas(deps, ctx);
      const top = topPlaceOf(ctx);
      return [
        ...areas.map(areaLine),
        ...(top
          ? [
              `No area, but the workspace's files in none, for files and folders alone: area ${top.row.id} „${top.row.name}“ – everyone in the workspace sees it.`,
            ]
          : []),
      ].join('\n');
    }
    case 'create_area': {
      const input = INPUTS.create_area.parse(raw);
      const workspaceId = await call.workspaceId();
      const members = [];
      for (const each of input.members ?? [])
        members.push(await personNamed(call, workspaceId, each));
      const ctx = await cloudContext(deps.db, workspaceId, userId);
      let made = await createArea(deps, userId, workspaceId, {
        name: input.name,
        description: '',
        // The brand colour fewest areas wear, as the field offers it.
        color: freeBrandColor([...ctx.areas.values()].map((each) => each.row.color)),
        // Not people only: the workspace's, under an area as that one (`parent`).
        visibility: input.people_only ? 'members' : undefined,
        parentId: input.parent ? (await areaOf(call, input.parent)).id : null,
      });
      const others = members.filter((each) => each.id !== userId);
      if (others.length > 0)
        made = await setAreaMembers(deps, userId, made.id, [
          { userId, title: null },
          ...others.map((each) => ({ userId: each.id, title: null })),
        ]);
      return `Made: ${areaLine(made)}.`;
    }
    case 'list_pages':
    case 'create_page':
    case 'write_page':
      return runPageTool(call, name, raw);
    case 'update_area': {
      const input = INPUTS.update_area.parse(raw);
      if (
        input.name === undefined &&
        input.people_only === undefined &&
        input.members === undefined
      )
        throw new ToolChatError('Say what to change: `name`, `people_only` or `members`.');
      let area = await areaOf(call, input.area);
      // Named before anything is changed: a name that fits nobody changes nothing.
      const members = [];
      for (const each of input.members ?? [])
        members.push(await personNamed(call, area.workspaceId, each));
      if (input.name !== undefined || input.people_only !== undefined)
        area = await updateArea(deps, userId, area.id, {
          ...(input.name !== undefined && { name: input.name }),
          ...(input.people_only !== undefined && {
            visibility: input.people_only ? ('members' as const) : ('workspace' as const),
          }),
        });
      if (input.members !== undefined) {
        // What someone does there stays with them.
        const titles = new Map(area.members.map((each) => [each.id, each.title]));
        area = await setAreaMembers(
          deps,
          userId,
          area.id,
          [...new Map(members.map((each) => [each.id, each])).values()].map((each) => ({
            userId: each.id,
            title: titles.get(each.id) ?? null,
          })),
        );
      }
      return `Now: ${areaLine(area)}.`;
    }
    case 'file_details': {
      const { item } = INPUTS.file_details.parse(raw);
      await nodeOf(call, item);
      const detail = await nodeDetail(deps, userId, item);
      const { node } = detail;
      const where = [
        detail.area
          ? `area „${detail.area.name}“`
          : node.owner.id === userId
            ? ownPlaceName(await cloudContext(deps.db, node.workspaceId, userId))
            : node.owner.name,
        ...detail.path.slice(0, -1).map((each) => each.name),
      ].join(' › ');
      const reach =
        detail.audience.kind === 'owner'
          ? 'its owner alone'
          : detail.audience.kind === 'workspace'
            ? `everyone in the workspace (${detail.audience.count})`
            : `the area’s people (${detail.audience.count})`;
      return [
        `${node.kind} ${node.id} „${node.name}“ in ${where} – changed ${day(node.updatedAt)}; the person may ${node.access}.`,
        `Reached there by ${reach}.`,
        `Shared with: ${
          detail.shares
            .map((share) =>
              share.user ? `${share.user.name} (${share.role})` : 'people outside, by a link',
            )
            .join(', ') || 'nobody besides'
        }.`,
        ...(node.kind === 'file'
          ? [
              'Versions:',
              ...detail.versions.map(
                (version) =>
                  `- version ${version.id}: no. ${version.number}, ${day(version.createdAt)} by ${version.createdBy.name}${version.label ? `, „${version.label}“` : ''}${version.current ? ' (current)' : ''}`,
              ),
            ]
          : []),
      ].join('\n');
    }
    case 'share_file': {
      const input = INPUTS.share_file.parse(raw);
      const { node } = await nodeOf(call, input.item, 'edit');
      const person = await personNamed(call, node.workspaceId, input.person);
      if (person.id === userId) throw new ToolChatError('That is the person themselves.');
      const role = input.role ?? 'view';
      await createShare(deps, userId, node.id, { userId: person.id, role });
      return `Shared „${node.name}“ with ${person.name} (${role}).`;
    }
    case 'unshare_file': {
      const input = INPUTS.unshare_file.parse(raw);
      const { node } = await nodeOf(call, input.item, 'edit');
      const person = await personNamed(call, node.workspaceId, input.person);
      const { shares } = await nodeDetail(deps, userId, node.id);
      const share = shares.find((each) => each.user?.id === person.id);
      if (!share) return `„${node.name}“ is not shared with ${person.name}.`;
      await removeShare(deps, userId, share.id);
      return `„${node.name}“ is no longer shared with ${person.name}.`;
    }
    case 'list_deleted': {
      const { nodes } = await listNodes(deps, userId, await call.workspaceId(), {
        scope: 'trash',
      });
      return (
        nodes
          .map(
            (node: CloudNode) =>
              `${node.kind} ${node.id} „${node.name}“${node.deleted ? ` – deleted ${day(node.deleted.at)} by ${node.deleted.by.name}, ${node.deleted.daysLeft} days left` : ''}`,
          )
          .join('\n') || 'Nothing in the „Papierkorb“.'
      );
    }
    case 'restore_files': {
      const { items } = INPUTS.restore_files.parse(raw);
      for (const each of items) {
        const loaded = await loadNode(deps, userId, each, 'view', { deleted: true });
        within(call, loaded.node.workspaceId, each);
      }
      const result = await restoreNodes(deps, userId, items);
      return [
        `Back: ${result.nodes.length}${result.nodes.length ? ` (${result.nodes.map((node) => `„${node.name}“`).join(', ')})` : ''}.`,
        ...result.skipped.map((each) => `Not „${each.name}“: ${each.reason}`),
      ].join('\n');
    }
    case 'copy_files': {
      const input = INPUTS.copy_files.parse(raw);
      const places = [input.folder, input.area, input.own ? 'own' : undefined].filter(Boolean);
      if (places.length !== 1)
        throw new ToolChatError('Say where to: exactly one of folder, area or own.');
      for (const each of input.items) await nodeOf(call, each);
      if (input.folder) await nodeOf(call, input.folder, 'edit');
      const result = await copyNodes(deps, userId, {
        ids: input.items,
        parentId: input.folder ?? null,
        areaId: input.folder ? undefined : (input.area ?? null),
      });
      return [
        `Copied: ${result.nodes.length}${result.nodes.length ? ` (${result.nodes.map((node) => `${node.id} „${node.name}“`).join(', ')})` : ''}.`,
        ...result.skipped.map((each) => `Not „${each.name}“: ${each.reason}`),
      ].join('\n');
    }
    case 'set_color': {
      const input = INPUTS.set_color.parse(raw);
      await nodeOf(call, input.item, 'edit');
      let color = null;
      if (input.color !== null) {
        const parsed = cloudAreaColorSchema.safeParse(input.color);
        if (!parsed.success)
          throw new ToolChatError(`No colour "${input.color}": an accent or #rrggbb.`);
        color = parsed.data;
      }
      const node = await setNodeColor(deps, userId, input.item, color);
      return color ? `„${node.name}“ is ${color} now.` : `„${node.name}“ has no colour now.`;
    }
    case 'pin_folder': {
      const input = INPUTS.pin_folder.parse(raw);
      await nodeOf(call, input.item);
      const node = await setPin(deps, userId, input.item, input.pinned);
      return input.pinned ? `„${node.name}“ is pinned.` : `„${node.name}“ is no longer pinned.`;
    }
    case 'share_link': {
      const input = INPUTS.share_link.parse(raw);
      const { node } = await nodeOf(call, input.item, 'edit');
      const share = await createShare(deps, userId, node.id, {
        link: true,
        expiresAt: input.expires ? `${input.expires}T23:59:59.000Z` : null,
      });
      return `The link for anyone to „${node.name}“${share.expiresAt ? ` (until ${input.expires})` : ''}: ${share.url}`;
    }
    case 'end_link': {
      const input = INPUTS.end_link.parse(raw);
      const { node } = await nodeOf(call, input.item, 'edit');
      const { shares } = await nodeDetail(deps, userId, node.id);
      const link = shares.find((each) => each.kind === 'link');
      if (!link) return `„${node.name}“ has no link for anyone.`;
      await removeShare(deps, userId, link.id);
      return `„${node.name}“: the link for anyone is ended.`;
    }
    case 'label_version':
    case 'delete_version': {
      const input = INPUTS.delete_version.parse(raw);
      await nodeOf(call, input.item, 'edit');
      const { versions } = await nodeDetail(deps, userId, input.item);
      if (!versions.some((each) => each.id === input.version))
        throw new ToolChatError(
          `That file has no version with id ${input.version} – file_details lists them.`,
        );
      if (name === 'delete_version') {
        await deleteVersion(deps, userId, input.version);
        return 'That version is deleted.';
      }
      const { label } = INPUTS.label_version.parse(raw);
      const version = await labelVersion(deps, userId, input.version, label);
      return label
        ? `Version ${version.number} is „${label}“ now.`
        : `Version ${version.number} has no name now.`;
    }
    case 'delete_area': {
      const input = INPUTS.delete_area.parse(raw);
      const ctx = await cloudContext(deps.db, await call.workspaceId(), userId);
      const area = ctx.areas.get(input.area);
      if (!area) throw new ToolChatError(`No area ${input.area} – list_areas.`);
      await deleteArea(deps, userId, input.area);
      return `The area „${area.row.name}“ is deleted.`;
    }
    case 'restore_version': {
      const { item, version } = INPUTS.restore_version.parse(raw);
      await nodeOf(call, item, 'edit');
      // The file's own version: none of another file, or of another workspace.
      const { versions } = await nodeDetail(deps, userId, item);
      if (!versions.some((each) => each.id === version))
        throw new ToolChatError(
          `That file has no version with id ${version} – file_details lists them.`,
        );
      const node = await restoreVersion(deps, userId, version);
      return `„${node.name}“: that version is its newest again.`;
    }
    case 'read_document': {
      const { document } = INPUTS.read_document.parse(raw);
      const { workspaceId } = await documentOf(deps, userId, document);
      within(call, workspaceId, document);
      const opened = await openDocument(deps, userId, document);
      // A Markdown page as the document AI reads it: its drawings' strokes left out.
      const whole = documentForPrompt(
        opened.content.blocks,
        isWriterMarkdown(opened.document.fileName),
      );
      return [
        `„${opened.document.title}“ (document id ${opened.document.id}) in ${opened.document.place}${opened.document.permissions.canEdit ? '' : ', read only'}: ${pageLink(deps, workspaceId, document)}`,
        whole.length > DOCUMENT_CHARS
          ? `${whole.slice(0, DOCUMENT_CHARS)}\n… the text goes on (${whole.length} characters in all).`
          : whole,
      ].join('\n\n');
    }
    case 'edit_document': {
      const input = INPUTS.edit_document.parse(raw);
      const document = await documentOf(deps, userId, input.document);
      within(call, document.workspaceId, input.document);
      if (!document.permissions.canEdit)
        throw new ToolChatError('The person may read this document, not change it.');
      const written = await writeChanges(call, input.document, input.changes);
      return written === 0
        ? 'Nothing to change.'
        : `Written into „${document.title}“: ${pageLink(deps, document.workspaceId, input.document)}`;
    }
  }
}

async function writeFile(
  deps: AppDeps,
  caller: McpCaller,
  workspaceId: string,
  raw: unknown,
): Promise<string> {
  const input = writeInput.parse(raw);
  const userId = caller.viewer.author.id;
  if (!TEXT_EXTENSIONS.has(cloudExtension(input.name)))
    throw new ToolChatError(`Only text files (${writable}) can be written.`);
  if (!atLeast((await cloudContext(deps.db, workspaceId, userId)).role, 'member'))
    throw new ToolChatError('Not done: writing files is for members and admins of the workspace.');
  const into = target(input);
  if (input.folder) {
    const { node } = await loadNode(deps, userId, input.folder, 'edit');
    if (node.workspaceId !== workspaceId || node.kind !== 'folder')
      throw new ToolChatError(`No folder with id ${input.folder}.`);
  }
  const bytes = new TextEncoder().encode(
    isWriterMarkdown(input.name) ? textWithPlainLinks(input.content) : input.content,
  );
  const { node } = await storeUpload(
    deps,
    userId,
    workspaceId,
    { name: input.name, keepBoth: true, ...into },
    {
      data: (async function* () {
        yield bytes;
      })(),
      size: bytes.byteLength,
      mimeType: mimeOf(input.name),
    },
  );
  return `Wrote „${node.name}“ (file id ${node.id}): ${deps.config.webOrigin}/w/${workspaceId}/dateien?datei=${node.id}`;
}

/**
 * What a conversation's message reads as for an app: when, who, what – its files named, a voice
 * message or video with what was said in it (`spokenWords`).
 */
const messageLine = (each: ChatMessage, spoken: ReadonlyMap<string, string>) =>
  `[${each.id}] ${each.createdAt} ${each.ai ? 'the workspace AI' : each.agent ? `${each.agent.title} (agent)` : (each.author?.name ?? 'someone gone')}: ${each.threadId ? `(in the thread of [${each.threadId}]) ` : ''}${each.replyTo ? `(answering [${each.replyTo.id}]) ` : ''}${withSpokenWords(each.text, each.attachments ?? [], spoken)}`;

/**
 * Runs one of the person's own tools: the chats, mail, agents, settings – as the person, within the
 * workspace the call may reach (`held`).
 */
async function runPerson(
  deps: AppDeps,
  caller: McpCaller,
  held: string | null,
  workspaceOf: () => Promise<string>,
  name: string,
  raw: unknown,
): Promise<string> {
  const { viewer } = caller;
  const userId = viewer.author.id;
  if (viewer.kind !== 'owner') throw new ToolChatError('Only for a signed-in person.');
  if (SETTINGS_NAMES.has(name)) return runSettingsTool(deps, viewer, name as SettingsToolName, raw);
  if (MAIL_NAMES.has(name))
    return (await runMailTool(deps, userId, await workspaceOf(), name as MailToolName, raw))
      .content;
  if (!PERSON_NAMES.has(name)) throw new ToolChatError(`No tool "${name}".`);
  /** A conversation the person sees, in the workspace the call may reach. */
  const conversationIn = async (conversation: string) => {
    const [row] = await deps.db
      .select({ workspaceId: chatChannels.workspaceId })
      .from(chatChannels)
      .where(eq(chatChannels.id, conversation));
    if (!row || (held && held !== row.workspaceId))
      throw new ToolChatError(`Nothing with id ${conversation}.`);
  };
  switch (name as PersonName) {
    case 'list_conversations': {
      const home = await chatHome(deps, userId, await workspaceOf());
      const lines = [
        ...home.areas.flatMap((area) =>
          area.channels.map(
            (each) =>
              `${each.id} ${each.kind === 'area' ? `channel of the area „${area.name}“` : `#${each.name} in „${area.name}“`}${each.canWrite ? '' : ' (read only)'}`,
          ),
        ),
        ...home.groups.map((each) => `${each.id} group „${each.name}“`),
        ...home.direct.map(
          (each) => `${each.id} direct with ${each.person?.name ?? 'someone gone'}`,
        ),
      ];
      return lines.join('\n') || 'No conversations.';
    }
    case 'read_conversation': {
      const input = PERSON_INPUTS.read_conversation.parse(raw);
      await conversationIn(input.conversation);
      const page = await listMessages(deps, userId, input.conversation, undefined, {
        threads: true,
      });
      const shown = page.messages.filter((each) => !each.deleted);
      const spoken = await spokenOnMessages(deps, shown);
      return (
        shown.map((each) => messageLine(each, spoken)).join('\n') || 'Nothing written there yet.'
      );
    }
    case 'post_message': {
      const input = PERSON_INPUTS.post_message.parse(raw);
      await conversationIn(input.conversation);
      if (input.send_at) {
        return scheduleForTool(deps, userId, input.conversation, {
          text: input.text,
          attachments: input.files,
          replyTo: input.reply_to,
          sendAt: input.send_at,
        });
      }
      const posted = await postMessage(
        deps,
        userId,
        input.conversation,
        input.text,
        viewer,
        input.files,
        input.reply_to,
        undefined,
        undefined,
        { plainLinks: true },
      );
      return `Posted (${posted.id}).`;
    }
    case 'list_agents': {
      const agents = await listCloudAgents(deps, userId, await workspaceOf());
      return (
        agents
          .map(
            (each) =>
              `${each.id} „${each.title}“${each.summary ? ` – ${each.summary}` : ''}${each.running ? ' (working)' : ''}${each.mine ? '' : ` (${each.owner.name}'s)`}${each.shared ? ' (shared)' : ''}`,
          )
          .join('\n') || 'No agents.'
      );
    }
    case 'read_agent': {
      const input = PERSON_INPUTS.read_agent.parse(raw);
      const row = await agentFor(deps, userId, input.agent);
      if (held && held !== row.workspaceId)
        throw new ToolChatError(`Nothing with id ${input.agent}.`);
      const agent = await getCloudAgent(deps, viewer.author, input.agent, input.chat);
      const chat = input.chat ? agent.chats.find((each) => each.id === input.chat) : agent.chats[0];
      if (!chat) throw new ToolChatError(`No chat with id ${input.chat} at this agent.`);
      const said = chat.messages
        .slice(-12)
        .map(
          (each) =>
            `${each.role === 'user' ? (each.author?.name ?? 'someone') : agent.title}: ${each.text}`,
        );
      return [
        `„${input.chat ? chat.title : agent.title}“${chat.running ? ' – working now' : ''}`,
        ...said,
        `${deps.config.webOrigin}/w/${row.workspaceId}/dateien/agenten/${row.id}${input.chat ? `?auftrag=${chat.id}` : ''}`,
      ].join('\n');
    }
    case 'message_agent': {
      const input = PERSON_INPUTS.message_agent.parse(raw);
      if (input.agent) {
        const row = await agentFor(deps, userId, input.agent);
        if (held && held !== row.workspaceId)
          throw new ToolChatError(`Nothing with id ${input.agent}.`);
        // An app's words, not the person's own: no mail, connections or what only they open.
        await messageCloudAgent(
          deps,
          viewer,
          row.id,
          input.text,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          true,
        );
        return `Sent to „${row.title}“ – it works on it now (read_agent ${row.id}).`;
      }
      const workspaceId = await workspaceOf();
      // The person's own agent, never the area's: an app's order was theirs alone until now.
      const area = input.area
        ? requireArea(await cloudContext(deps.db, workspaceId, userId), input.area, 'edit')
        : null;
      const { agent, chatId } = await orderOwnAgent(deps, viewer, workspaceId, {
        text: area
          ? `${input.text}\n\n(Es geht um den Bereich „${area.row.name}“, Bereichs-ID ${area.row.id}.)`
          : input.text,
        from: { kind: 'app' },
        foreign: true,
      });
      return `„${agent.title}“ works on it now (read_agent agent ${agent.id}, chat ${chatId}).`;
    }
  }
}

/** Runs one of an app's tools for the caller. */
export async function runAppTool(
  deps: AppDeps,
  caller: McpCaller,
  name: string,
  args: Record<string, unknown> = {},
  /**
   * Who has a page open hears a change through this (`routes/documents.ts`) –
   * the app's own one, the Cloud chat's and the agents' the app-wide one.
   */
  live: DocumentLive = deps.documentLive ?? new DocumentLive(),
): Promise<McpToolResult> {
  if (TASK_CONTRACT_NAMES.has(name)) return runTaskContractTool(deps, caller, name, args);
  if (
    !CLOUD_NAMES.has(name) &&
    !MORE_NAMES.has(name) &&
    !ALL_PERSON.has(name) &&
    !CALENDAR_NAMES.has(name)
  )
    return runMcpTool(deps, caller, name, args);
  try {
    const { workspace, ...input } = args;
    const named = typeof workspace === 'string' ? workspace : undefined;
    const workspaceOf = async () => (await findWorkspace(deps, caller, named)).id;
    let said: string;
    if (CALENDAR_NAMES.has(name)) {
      said = await runCalendarTool(
        deps,
        caller.viewer.author.id,
        await workspaceOf(),
        name as CalendarToolName,
        input,
      );
    } else if (ALL_PERSON.has(name)) {
      said = await runPerson(
        deps,
        caller,
        named ? await workspaceOf() : caller.workspaceId,
        workspaceOf,
        name,
        input,
      );
    } else if (MORE_NAMES.has(name)) {
      said = await runMore(
        {
          deps,
          caller,
          userId: caller.viewer.author.id,
          held: named ? await workspaceOf() : caller.workspaceId,
          workspaceId: workspaceOf,
          live,
        },
        name as MoreName,
        input,
      );
    } else {
      const workspaceId = await workspaceOf();
      said =
        name === 'write_file'
          ? await writeFile(deps, caller, workspaceId, input)
          : (
              await runTool(
                deps,
                { userId: caller.viewer.author.id, workspaceId, viewer: caller.viewer },
                NAMES[name]!,
                input,
              )
            ).content;
    }
    return { content: [{ type: 'text', text: said }] };
  } catch (error) {
    const message =
      error instanceof ToolChatError || error instanceof McpToolError || error instanceof ApiError
        ? error.message
        : error instanceof z.ZodError
          ? z.prettifyError(error)
          : null;
    if (message === null) deps.log.error(`MCP tool ${name} failed`, error);
    return {
      content: [{ type: 'text', text: message ?? 'That did not work – a problem on the server.' }],
      isError: true,
    };
  }
}
