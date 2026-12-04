import { Router } from "express";

import {
  connectWhatsAppController,
  completeEmbeddedSignupController,
  updateWhatsAppStatusController,
  disconnectWhatsAppController,
  getWhatsAppAccountsController,
  getWhatsAppAccountByIdController,
  getWhatsAppConfigStatusController,
  sendWhatsAppMessage,
  sendWhatsAppTemplateMessageController,
  getWhatsAppMediaStreamController,
  sendWhatsAppMediaMessageController,
} from "./whatsapp.controller.js";

import {
  listContactsController,
  getContactByIdController,
  createContactController,
  updateContactController,
  deleteContactController,
  reportContactController,
  listConversationsController,
  getConversationByIdController,
  updateConversationStatusController,
  updateConversationController,
  deleteConversationController,
  clearConversationMessagesController,
  deleteConversationMessagesController,
  listConversationMessagesController,
  createConversationController,
  markConversationAsReadController,
} from "./whatsapp-chat.controller.js";

import {
  listTemplatesController,
  getTemplateByIdController,
  syncTemplatesController,
  createTemplateController,
  deleteTemplateController,
} from "./template.controller.js";

import { authenticate } from "../../middlewares/authenticate.js";
import { requireWorkspaceMembership } from "../../middlewares/require-workspace-membership.js";
import { requireRole } from "../../middlewares/require-role.js";
import {
  verifyWhatsAppWebhook,
  receiveWhatsAppWebhook,
  recordInternalWebhookAuditController,
} from "../controllers/whatsapp-webhook.controller.js";
import { requireInternalIngressAuth } from "../../middlewares/internal-ingress-auth.js";

const whatsappRoutes = Router();

// Public Meta WhatsApp Webhook Routes
whatsappRoutes.get("/webhook", verifyWhatsAppWebhook);
whatsappRoutes.post("/webhook", receiveWhatsAppWebhook);

// Internal Webhook Ingress Protected Routes
whatsappRoutes.post(
  "/internal/webhook-verified",
  requireInternalIngressAuth,
  recordInternalWebhookAuditController,
);

whatsappRoutes.post(
  "/internal/webhook",
  requireInternalIngressAuth,
  receiveWhatsAppWebhook,
);

// Protected Account Routes
whatsappRoutes.get(
  "/:workspaceId/config-status",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  getWhatsAppConfigStatusController,
);

whatsappRoutes.get(
  "/:workspaceId/accounts",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN"),
  getWhatsAppAccountsController,
);

whatsappRoutes.post(
  "/:workspaceId/accounts",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN"),
  connectWhatsAppController,
);

// WhatsApp Cloud API Embedded Signup Completion
whatsappRoutes.post(
  "/embedded-signup/complete",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN"),
  completeEmbeddedSignupController,
);

whatsappRoutes.post(
  "/:workspaceId/embedded-signup/complete",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN"),
  completeEmbeddedSignupController,
);

whatsappRoutes.get(
  "/:workspaceId/accounts/:accountId",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN"),
  getWhatsAppAccountByIdController,
);

whatsappRoutes.patch(
  "/:workspaceId/accounts/:accountId/status",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN"),
  updateWhatsAppStatusController,
);

whatsappRoutes.delete(
  "/:workspaceId/accounts/:accountId",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN"),
  disconnectWhatsAppController,
);

// Contacts Routes
whatsappRoutes.get(
  "/:workspaceId/contacts",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  listContactsController,
);

whatsappRoutes.post(
  "/:workspaceId/contacts",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  createContactController,
);

whatsappRoutes.get(
  "/:workspaceId/contacts/:contactId",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  getContactByIdController,
);

whatsappRoutes.patch(
  "/:workspaceId/contacts/:contactId",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  updateContactController,
);

whatsappRoutes.delete(
  "/:workspaceId/contacts/:contactId",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN"),
  deleteContactController,
);

whatsappRoutes.post(
  "/:workspaceId/contacts/:contactId/report",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  reportContactController,
);

// Conversations Routes
whatsappRoutes.get(
  "/:workspaceId/conversations",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  listConversationsController,
);

whatsappRoutes.post(
  "/:workspaceId/conversations",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  createConversationController,
);

whatsappRoutes.get(
  "/:workspaceId/conversations/:conversationId",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  getConversationByIdController,
);

whatsappRoutes.patch(
  "/:workspaceId/conversations/:conversationId/status",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  updateConversationStatusController,
);

whatsappRoutes.patch(
  "/:workspaceId/conversations/:conversationId",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  updateConversationController,
);

whatsappRoutes.delete(
  "/:workspaceId/conversations/:conversationId",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  deleteConversationController,
);

// Messages History Route
whatsappRoutes.get(
  "/:workspaceId/conversations/:conversationId/messages",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  listConversationMessagesController,
);

// Clear All Messages in Conversation
whatsappRoutes.delete(
  "/:workspaceId/conversations/:conversationId/messages",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  clearConversationMessagesController,
);

// Bulk Delete Selected Messages in Conversation
whatsappRoutes.post(
  "/:workspaceId/conversations/:conversationId/messages/bulk-delete",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  deleteConversationMessagesController,
);

whatsappRoutes.delete(
  "/:workspaceId/conversations/:conversationId/messages/bulk",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  deleteConversationMessagesController,
);

// Mark Conversation As Read Route (Read Receipts / Double Blue Ticks)
whatsappRoutes.post(
  "/:workspaceId/conversations/:conversationId/read",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  markConversationAsReadController,
);

// Outbound Message Route
whatsappRoutes.post(
  "/:workspaceId/messages",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  sendWhatsAppMessage,
);

// Outbound Template Message Route
whatsappRoutes.post(
  "/:workspaceId/messages/template",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  sendWhatsAppTemplateMessageController,
);

// Outbound Media Message Route (Images / Videos)
whatsappRoutes.post(
  "/:workspaceId/messages/media",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  sendWhatsAppMediaMessageController,
);

// Media Streaming Proxy Route (Audio / Images / Videos stream directly from Meta Cloud CDN)
whatsappRoutes.get(
  "/media/:mediaId",
  authenticate,
  getWhatsAppMediaStreamController,
);

whatsappRoutes.get(
  "/:workspaceId/media/:mediaId",
  authenticate,
  getWhatsAppMediaStreamController,
);

// Template Routes
whatsappRoutes.get(
  "/:workspaceId/templates",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  listTemplatesController,
);

whatsappRoutes.post(
  "/:workspaceId/templates",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN"),
  createTemplateController,
);

whatsappRoutes.post(
  "/:workspaceId/templates/sync",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  syncTemplatesController,
);

whatsappRoutes.get(
  "/:workspaceId/templates/:templateId",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN", "AGENT"),
  getTemplateByIdController,
);

whatsappRoutes.delete(
  "/:workspaceId/templates/:templateId",
  authenticate,
  requireWorkspaceMembership,
  requireRole("OWNER", "ADMIN"),
  deleteTemplateController,
);

export default whatsappRoutes;
