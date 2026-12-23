-- „Sender“ is no app of its own any more (the user, 2026-12-23): its tables are the chats'.
-- Names only, every row stays. What is sealed in them keeps its old label (`encryptedText('sender_…')`
-- in schema.ts): it is part of each sealed value, another one would not open it.
ALTER TABLE "sender_channel_agents" RENAME TO "chat_channel_agents";--> statement-breakpoint
ALTER TABLE "sender_channels" RENAME TO "chat_channels";--> statement-breakpoint
ALTER TABLE "sender_drafts" RENAME TO "chat_drafts";--> statement-breakpoint
ALTER TABLE "sender_files" RENAME TO "chat_files";--> statement-breakpoint
ALTER TABLE "sender_members" RENAME TO "chat_members";--> statement-breakpoint
ALTER TABLE "sender_messages" RENAME TO "chat_messages";--> statement-breakpoint
ALTER TABLE "sender_pins" RENAME TO "chat_pins";--> statement-breakpoint
ALTER TABLE "sender_reactions" RENAME TO "chat_reactions";--> statement-breakpoint
ALTER TABLE "sender_scheduled" RENAME TO "chat_scheduled";--> statement-breakpoint
ALTER TABLE "agent_transcripts" RENAME CONSTRAINT "agent_transcripts_chat_id_sender_channels_id_fk" TO "agent_transcripts_chat_id_chat_channels_id_fk";--> statement-breakpoint
ALTER TABLE "calendar_events" RENAME CONSTRAINT "calendar_events_call_channel_id_sender_channels_id_fk" TO "calendar_events_call_channel_id_chat_channels_id_fk";--> statement-breakpoint
ALTER TABLE "call_records" RENAME CONSTRAINT "call_records_channel_id_sender_channels_id_fk" TO "call_records_channel_id_chat_channels_id_fk";--> statement-breakpoint
ALTER TABLE "cloud_agent_asks" RENAME CONSTRAINT "cloud_agent_asks_chat_id_sender_channels_id_fk" TO "cloud_agent_asks_chat_id_chat_channels_id_fk";--> statement-breakpoint
ALTER TABLE "mail_messages" RENAME COLUMN "sender_message_id" TO "chat_message_id";--> statement-breakpoint
ALTER TABLE "mail_messages" RENAME CONSTRAINT "mail_messages_sender_message_id_sender_messages_id_fk" TO "mail_messages_chat_message_id_chat_messages_id_fk";--> statement-breakpoint
ALTER TABLE "chat_channel_agents" RENAME CONSTRAINT "sender_channel_agents_channel_id_sender_channels_id_fk" TO "chat_channel_agents_channel_id_chat_channels_id_fk";--> statement-breakpoint
ALTER TABLE "chat_channel_agents" RENAME CONSTRAINT "sender_channel_agents_agent_id_cloud_agents_id_fk" TO "chat_channel_agents_agent_id_cloud_agents_id_fk";--> statement-breakpoint
ALTER TABLE "chat_channel_agents" RENAME CONSTRAINT "sender_channel_agents_added_by_users_id_fk" TO "chat_channel_agents_added_by_users_id_fk";--> statement-breakpoint
ALTER TABLE "chat_channel_agents" RENAME CONSTRAINT "sender_channel_agents_channel_id_agent_id_pk" TO "chat_channel_agents_channel_id_agent_id_pk";--> statement-breakpoint
ALTER INDEX "sender_channel_agents_agent_idx" RENAME TO "chat_channel_agents_agent_idx";--> statement-breakpoint
ALTER TABLE "chat_channels" RENAME CONSTRAINT "sender_channels_pkey" TO "chat_channels_pkey";--> statement-breakpoint
ALTER TABLE "chat_channels" RENAME CONSTRAINT "sender_channels_workspace_id_workspaces_id_fk" TO "chat_channels_workspace_id_workspaces_id_fk";--> statement-breakpoint
ALTER TABLE "chat_channels" RENAME CONSTRAINT "sender_channels_area_id_cloud_areas_id_fk" TO "chat_channels_area_id_cloud_areas_id_fk";--> statement-breakpoint
ALTER TABLE "chat_channels" RENAME CONSTRAINT "sender_channels_created_by_users_id_fk" TO "chat_channels_created_by_users_id_fk";--> statement-breakpoint
ALTER TABLE "chat_channels" RENAME CONSTRAINT "sender_channels_agent_id_cloud_agents_id_fk" TO "chat_channels_agent_id_cloud_agents_id_fk";--> statement-breakpoint
ALTER INDEX "sender_channels_workspace_idx" RENAME TO "chat_channels_workspace_idx";--> statement-breakpoint
ALTER INDEX "sender_channels_area_idx" RENAME TO "chat_channels_area_idx";--> statement-breakpoint
ALTER INDEX "sender_channels_direct_idx" RENAME TO "chat_channels_direct_idx";--> statement-breakpoint
ALTER TABLE "chat_drafts" RENAME CONSTRAINT "sender_drafts_pkey" TO "chat_drafts_pkey";--> statement-breakpoint
ALTER TABLE "chat_drafts" RENAME CONSTRAINT "sender_drafts_user_id_users_id_fk" TO "chat_drafts_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "chat_drafts" RENAME CONSTRAINT "sender_drafts_workspace_id_workspaces_id_fk" TO "chat_drafts_workspace_id_workspaces_id_fk";--> statement-breakpoint
ALTER INDEX "sender_drafts_person_key_idx" RENAME TO "chat_drafts_person_key_idx";--> statement-breakpoint
ALTER TABLE "chat_files" RENAME CONSTRAINT "sender_files_workspace_id_workspaces_id_fk" TO "chat_files_workspace_id_workspaces_id_fk";--> statement-breakpoint
ALTER TABLE "chat_files" RENAME CONSTRAINT "sender_files_channel_id_sender_channels_id_fk" TO "chat_files_channel_id_chat_channels_id_fk";--> statement-breakpoint
ALTER TABLE "chat_files" RENAME CONSTRAINT "sender_files_message_id_sender_messages_id_fk" TO "chat_files_message_id_chat_messages_id_fk";--> statement-breakpoint
ALTER TABLE "chat_files" RENAME CONSTRAINT "sender_files_user_id_users_id_fk" TO "chat_files_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "chat_files" RENAME CONSTRAINT "sender_files_node_id_cloud_nodes_id_fk" TO "chat_files_node_id_cloud_nodes_id_fk";--> statement-breakpoint
ALTER TABLE "chat_files" RENAME CONSTRAINT "sender_files_message_id_attachment_id_pk" TO "chat_files_message_id_attachment_id_pk";--> statement-breakpoint
ALTER INDEX "sender_files_channel_idx" RENAME TO "chat_files_channel_idx";--> statement-breakpoint
ALTER INDEX "sender_files_node_idx" RENAME TO "chat_files_node_idx";--> statement-breakpoint
ALTER TABLE "chat_members" RENAME CONSTRAINT "sender_members_channel_id_sender_channels_id_fk" TO "chat_members_channel_id_chat_channels_id_fk";--> statement-breakpoint
ALTER TABLE "chat_members" RENAME CONSTRAINT "sender_members_user_id_users_id_fk" TO "chat_members_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "chat_members" RENAME CONSTRAINT "sender_members_channel_id_user_id_pk" TO "chat_members_channel_id_user_id_pk";--> statement-breakpoint
ALTER INDEX "sender_members_user_idx" RENAME TO "chat_members_user_idx";--> statement-breakpoint
ALTER TABLE "chat_messages" RENAME CONSTRAINT "sender_messages_pkey" TO "chat_messages_pkey";--> statement-breakpoint
ALTER TABLE "chat_messages" RENAME CONSTRAINT "sender_messages_channel_id_sender_channels_id_fk" TO "chat_messages_channel_id_chat_channels_id_fk";--> statement-breakpoint
ALTER TABLE "chat_messages" RENAME CONSTRAINT "sender_messages_user_id_users_id_fk" TO "chat_messages_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "chat_messages" RENAME CONSTRAINT "sender_messages_agent_id_cloud_agents_id_fk" TO "chat_messages_agent_id_cloud_agents_id_fk";--> statement-breakpoint
ALTER TABLE "chat_messages" RENAME CONSTRAINT "sender_messages_call_id_call_records_id_fk" TO "chat_messages_call_id_call_records_id_fk";--> statement-breakpoint
ALTER TABLE "chat_messages" RENAME CONSTRAINT "sender_messages_reply_to_sender_messages_id_fk" TO "chat_messages_reply_to_chat_messages_id_fk";--> statement-breakpoint
ALTER TABLE "chat_messages" RENAME CONSTRAINT "sender_messages_thread_id_sender_messages_id_fk" TO "chat_messages_thread_id_chat_messages_id_fk";--> statement-breakpoint
ALTER TABLE "chat_messages" RENAME CONSTRAINT "sender_messages_pinned_by_users_id_fk" TO "chat_messages_pinned_by_users_id_fk";--> statement-breakpoint
ALTER INDEX "sender_messages_channel_seq_idx" RENAME TO "chat_messages_channel_seq_idx";--> statement-breakpoint
ALTER INDEX "sender_messages_thread_idx" RENAME TO "chat_messages_thread_idx";--> statement-breakpoint
ALTER TABLE "chat_pins" RENAME CONSTRAINT "sender_pins_pkey" TO "chat_pins_pkey";--> statement-breakpoint
ALTER TABLE "chat_pins" RENAME CONSTRAINT "sender_pins_user_id_users_id_fk" TO "chat_pins_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "chat_pins" RENAME CONSTRAINT "sender_pins_channel_id_sender_channels_id_fk" TO "chat_pins_channel_id_chat_channels_id_fk";--> statement-breakpoint
ALTER TABLE "chat_pins" RENAME CONSTRAINT "sender_pins_agent_id_cloud_agents_id_fk" TO "chat_pins_agent_id_cloud_agents_id_fk";--> statement-breakpoint
ALTER TABLE "chat_pins" RENAME CONSTRAINT "sender_pins_thread_id_mail_threads_id_fk" TO "chat_pins_thread_id_mail_threads_id_fk";--> statement-breakpoint
ALTER TABLE "chat_pins" RENAME CONSTRAINT "sender_pins_message_id_mail_messages_id_fk" TO "chat_pins_message_id_mail_messages_id_fk";--> statement-breakpoint
ALTER TABLE "chat_pins" RENAME CONSTRAINT "sender_pins_target_check" TO "chat_pins_target_check";--> statement-breakpoint
ALTER INDEX "sender_pins_channel_idx" RENAME TO "chat_pins_channel_idx";--> statement-breakpoint
ALTER INDEX "sender_pins_agent_idx" RENAME TO "chat_pins_agent_idx";--> statement-breakpoint
ALTER INDEX "sender_pins_thread_idx" RENAME TO "chat_pins_thread_idx";--> statement-breakpoint
ALTER INDEX "sender_pins_message_idx" RENAME TO "chat_pins_message_idx";--> statement-breakpoint
ALTER TABLE "chat_reactions" RENAME CONSTRAINT "sender_reactions_message_id_sender_messages_id_fk" TO "chat_reactions_message_id_chat_messages_id_fk";--> statement-breakpoint
ALTER TABLE "chat_reactions" RENAME CONSTRAINT "sender_reactions_user_id_users_id_fk" TO "chat_reactions_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "chat_reactions" RENAME CONSTRAINT "sender_reactions_message_id_user_id_pk" TO "chat_reactions_message_id_user_id_pk";--> statement-breakpoint
ALTER INDEX "sender_reactions_user_idx" RENAME TO "chat_reactions_user_idx";--> statement-breakpoint
ALTER TABLE "chat_scheduled" RENAME CONSTRAINT "sender_scheduled_pkey" TO "chat_scheduled_pkey";--> statement-breakpoint
ALTER TABLE "chat_scheduled" RENAME CONSTRAINT "sender_scheduled_workspace_id_workspaces_id_fk" TO "chat_scheduled_workspace_id_workspaces_id_fk";--> statement-breakpoint
ALTER TABLE "chat_scheduled" RENAME CONSTRAINT "sender_scheduled_channel_id_sender_channels_id_fk" TO "chat_scheduled_channel_id_chat_channels_id_fk";--> statement-breakpoint
ALTER TABLE "chat_scheduled" RENAME CONSTRAINT "sender_scheduled_user_id_users_id_fk" TO "chat_scheduled_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "chat_scheduled" RENAME CONSTRAINT "sender_scheduled_agent_id_cloud_agents_id_fk" TO "chat_scheduled_agent_id_cloud_agents_id_fk";--> statement-breakpoint
ALTER TABLE "chat_scheduled" RENAME CONSTRAINT "sender_scheduled_reply_to_sender_messages_id_fk" TO "chat_scheduled_reply_to_chat_messages_id_fk";--> statement-breakpoint
ALTER INDEX "sender_scheduled_due_idx" RENAME TO "chat_scheduled_due_idx";--> statement-breakpoint
ALTER INDEX "sender_scheduled_person_idx" RENAME TO "chat_scheduled_person_idx";
