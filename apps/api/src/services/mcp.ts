import { PRODUCT_NAME, searchFold, type Viewer, type WorkspaceMember } from '@slider/shared';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import { ApiError } from '../http/errors';
import { listWorkspaces } from './workspaces';

/*
 * The MCP server's base (`routes/mcp.ts`): who calls, the tools' shape, the
 * instructions an AI app reads, and the workspaces of the person. Cloud's tools
 * are `mcp-cloud.ts`.
 */

/** Who is calling: the person, and the workspace the connection is held to (`null`: all). */
export interface McpCaller {
  viewer: Viewer;
  workspaceId: string | null;
}

export type McpContent =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }
  /** A file handed over: its bytes, base64. */
  | { type: 'resource'; resource: { uri: string; mimeType: string; blob: string } }
  /** Text for the app rather than the model. */
  | { type: 'resource'; resource: { uri: string; mimeType: string; text: string } };

export interface McpToolResult {
  content: McpContent[];
  /** Data for an MCP App page. */
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface McpTool {
  name: string;
  title: string;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
  annotations: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
}

export const MCP_INSTRUCTIONS = `${PRODUCT_NAME} is a team's suite of apps in workspaces: files, pages, to-dos and agents (the app „Workspace“ – the app, not one of the workspaces), messages and mail.

How to work with it:
- Files (Workspace): every workspace has its files – each person's own files (their own area) and areas („Bereiche“) shared by a team, with folders in both. list_folder looks around (without a place: the own files and the areas), list_tree shows everything below a folder or an area in one call, search_files finds by name, read_file reads PDFs, documents and text (CSV too). write_file writes a new text file; create_folder, move_files, rename_file and delete_files order them; a whole new order – many folders, moves and names – goes to reorganize_files in one call, after list_tree. A Markdown file (.md) opens in the app „Workspace“ as a page – headings, lists, check lists, tables.
- Areas and sharing: list_areas shows the areas with their people; create_area makes one (open to the workspace, or people_only with its members; with parent an area under another, „Unterbereich“), update_area renames it, opens or closes it and says who its people are.
- Pages („Seiten“, as Notion's): each area has its pages, the person their own. list_pages lists a place's pages, its Startseite first; create_page makes one in Markdown – tables, check lists, callouts, columns, links, live blocks – titled „Startseite“ the area's own page (its tab „Seite“), with under a sub-page of another page (linked at its end); read_document reads one, edit_document changes paragraphs, write_page writes it whole anew. file_details shows where a file lies, who reaches it, its shares and versions; share_file shares a file or folder with one person of the workspace (view or edit), unshare_file ends that – only when the person asked for it. Links for people outside are made in the app „Workspace“ by the person.
- Deleted and versions: delete_files only moves to the „Papierkorb“ – list_deleted shows what lies there, restore_files brings it back; restore_version makes an earlier version of a file its newest again, nothing is lost by it.
- To-dos („Aufgaben“ in the app „Workspace“ – call them so to the person): list_todos shows the person's own to-dos (only they see them) and each area's they see – an area's list is its project plan, with status, priority, who does it, start and due date, as in Linear; a place's to-dos stand in projects (or in none – a place starts without one) and milestones, in the order put by hand (update_todo's before); update_todo's blocked_by says what one waits on („Wartet auf“). read_todo reads one (by id or number) with its sub-tasks and its thread (each change, the comments), create_todo makes one (into the backlog unless a status is given; with area: in that area; parent: a sub-task), update_todo changes and moves it – to another column (status), place, project or milestone; set its status as the work goes on; its inbox accepts (into the backlog) or declines one in the Eingang („in triage“; one a person wrote goes back to them, with a reason), only when the person says so. comment_todo writes a comment under the person's name and delete_todo deletes one for good, only when asked. Files of the workspace go on one with files; its agent (list_agents) is given with agent and set to work with send_todo, only when asked. list_projects, create_project, update_project, delete_project and the same for milestones keep the plans they stand in.
- Messages: list_conversations shows the person's conversations (areas' channels, groups, direct ones), read_conversation reads one (files named, a voice message or video with what was said in it), post_message writes there under the person's name – Markdown, files of the workspace along, an answer to a message (reply_to) – only a message they asked for.
- Mail („Post“): list_mailboxes, search_mail and read_mail_thread read the person's own mail; draft_mail_reply leaves a reply and draft_mail a new mail as their draft (find_mail_address finds whom it goes to – never guess one), file_mail_attachment puts an attachment into the files, mark_mail marks read, unread or spam. These act at once, only on the person's own word: send_mail sends a draft they could see (it waits a minute in the outbox), delete_mail deletes a conversation for good, unsubscribe_mail leaves a newsletter's list; list_mail_rules, add_mail_rule and delete_mail_rule block or trust senders; prepare_mailbox, update_mailbox and check_mailbox set up and look after a mailbox – passwords the person types in themselves.
- Agents: list_agents shows the agents the person sees, read_agent what one said last; message_agent gives one an order – without agent the person's own – which then works on the server with the person's rights.
- Settings: read_settings shows the person's own (name, colour, the voice in calls, how often mail is checked) and what only their browser keeps. Changing them is the person's own, in ${PRODUCT_NAME} under „Einstellungen“.
Files are named by their ids; links to open them come with the answers – give them to the person.`;

const read = { readOnlyHint: true, openWorldHint: false } as const;

export const MCP_TOOLS: McpTool[] = [
  {
    name: 'list_workspaces',
    title: 'List workspaces',
    description: "The person's workspaces (id, name, their role).",
    inputSchema: { type: 'object', properties: {} },
    annotations: read,
  },
];

const TOOL_NAMES = new Set(MCP_TOOLS.map((tool) => tool.name));

/** A mistake the AI can fix by calling again – told as the tool's error. */
export class McpToolError extends Error {}
const ToolError = McpToolError;

const text = (value: string): McpToolResult => ({ content: [{ type: 'text', text: value }] });

// ── Who may see what ───────────────────────────────────────────────────────

/** The caller's workspaces – not blocked ones (BER-167), only the connection's when held to one. */
export async function workspacesOf(deps: AppDeps, caller: McpCaller) {
  const all = await listWorkspaces(deps, caller.viewer.author.id);
  return all.filter(
    (each) => !each.blocked && (!caller.workspaceId || each.id === caller.workspaceId),
  );
}

export async function findWorkspace(deps: AppDeps, caller: McpCaller, wanted: string | undefined) {
  const mine = await workspacesOf(deps, caller);
  if (!wanted) {
    if (!mine[0])
      throw new ToolError(`The person has no workspace ${PRODUCT_NAME} lets this app into.`);
    return mine[0];
  }
  const key = wanted.trim();
  const found =
    mine.find((each) => each.id === key) ??
    mine.find((each) => searchFold(each.name) === searchFold(key));
  if (!found)
    throw new ToolError(
      `No workspace "${key}". The person's: ${mine.map((each) => `${each.name} (${each.id})`).join(', ') || 'none'}.`,
    );
  return found;
}

/** The member a name, address or id means – exactly one, else the app is told whom it could mean. */
export function memberNamed(members: WorkspaceMember[], wanted: string): WorkspaceMember {
  const key = searchFold(wanted);
  const byId = members.filter(
    (member) => member.userId === wanted || searchFold(member.email) === key,
  );
  const found =
    byId.length > 0 ? byId : members.filter((member) => searchFold(member.name) === key);
  if (found.length === 1) return found[0]!;
  throw new ToolError(
    found.length > 1
      ? `${found.length} members are called "${wanted}" – name them by id: ${found.map((member) => `${member.name} (${member.userId})`).join(', ')}.`
      : `"${wanted}" is not in the workspace. Its members: ${members.map((member) => member.name).join(', ')}.`,
  );
}

// ── Reading ────────────────────────────────────────────────────────────────

async function listWorkspacesTool(deps: AppDeps, caller: McpCaller): Promise<McpToolResult> {
  const mine = await workspacesOf(deps, caller);
  if (mine.length === 0) return text('No workspace.');
  return text(
    mine
      .map((workspace) => `- ${workspace.name} (id ${workspace.id}) – role ${workspace.role}`)
      .join('\n'),
  );
}

// ── Dispatch ───────────────────────────────────────────────────────────────

/** Runs a tool for the caller; mistakes and refusals come back as the tool's error. */
export async function runMcpTool(
  deps: AppDeps,
  caller: McpCaller,
  name: string,
  _args: Record<string, unknown> = {},
): Promise<McpToolResult> {
  if (!TOOL_NAMES.has(name))
    return { content: [{ type: 'text', text: `Unknown tool ${name}.` }], isError: true };
  try {
    switch (name) {
      case 'list_workspaces':
        return await listWorkspacesTool(deps, caller);
      default:
        return { content: [{ type: 'text', text: `Unknown tool ${name}.` }], isError: true };
    }
  } catch (error) {
    return toolFailure(deps, name, error);
  }
}

/** A tool's error as its answer – what the app or the AI may read of it. */
function toolFailure(deps: AppDeps, name: string, error: unknown): McpToolResult {
  const message =
    error instanceof ToolError || error instanceof ApiError
      ? error.message
      : error instanceof z.ZodError
        ? z.prettifyError(error)
        : null;
  // Anything else (the database, a bug) is logged here and told without its text: an app
  // gets no SQL or paths to read.
  if (message === null) deps.log.error(`MCP tool ${name} failed`, error);
  return {
    content: [{ type: 'text', text: message ?? 'That did not work – a problem on the server.' }],
    isError: true,
  };
}
