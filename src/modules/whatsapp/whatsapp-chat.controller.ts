import type { Response, NextFunction } from "express";
import type { WorkspaceRequest } from "../../middlewares/require-workspace-membership.js";
import { AppError } from "../../utils/app-error.js";
import {
  listWorkspaceContacts,
  getWorkspaceContactById,
  createOrUpsertWorkspaceContact,
  updateWorkspaceContact,
  deleteWorkspaceContact,
  reportWorkspaceContact,
  listWorkspaceConversations,
  getWorkspaceConversationById,
  updateWorkspaceConversationStatus,
  updateWorkspaceConversation,
  deleteWorkspaceConversation,
  clearWorkspaceConversationMessages,
  deleteWorkspaceConversationMessages,
  listWorkspaceConversationMessages,
  createOrGetWorkspaceConversation,
  markWorkspaceConversationAsRead,
} from "./whatsapp-chat.service.js";
import {
  createContactSchema,
  updateContactSchema,
  reportContactSchema,
  bulkDeleteMessagesSchema,
  updateConversationStatusSchema,
  updateConversationSchema,
  createConversationSchema,
} from "./whatsapp.validation.js";

// Helper to parse pagination params
function parsePagination(
  rawPage: unknown,
  rawLimit: unknown,
  defaultLimit = 20,
  maxLimit = 100,
) {
  const pageStr = typeof rawPage === "string" ? rawPage : "1";
  const limitStr =
    typeof rawLimit === "string" ? rawLimit : String(defaultLimit);

  if (!/^\d+$/.test(pageStr) || !/^\d+$/.test(limitStr)) {
    throw new AppError("Invalid pagination parameters", 400);
  }

  const page = Number(pageStr);
  const limit = Number(limitStr);

  if (
    !Number.isSafeInteger(page) ||
    !Number.isSafeInteger(limit) ||
    page < 1 ||
    limit < 1 ||
    limit > maxLimit
  ) {
    throw new AppError(
      `Page must be positive and limit must be between 1 and ${maxLimit}`,
      400,
    );
  }

  return { page, limit };
}

// ─── Contacts Controllers ────────────────────────────────────────────────────

/**
 * GET /:workspaceId/contacts
 */
export async function listContactsController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const { page, limit } = parsePagination(req.query.page, req.query.limit, 20);
    const search =
      typeof req.query.search === "string" ? req.query.search : undefined;

    const result = await listWorkspaceContacts({
      workspaceId,
      page,
      limit,
      search,
    });

    res.status(200).json({
      success: true,
      message: "Contacts retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /:workspaceId/contacts/:contactId
 */
export async function getContactByIdController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const contactId = req.params.contactId as string;

    const contact = await getWorkspaceContactById({
      workspaceId,
      contactId,
    });

    res.status(200).json({
      success: true,
      message: "Contact retrieved successfully",
      data: contact,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /:workspaceId/contacts
 */
export async function createContactController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;

    const parsed = createContactSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message ?? "Invalid contact data",
        400,
      );
    }

    const contact = await createOrUpsertWorkspaceContact({
      workspaceId,
      input: parsed.data,
    });

    res.status(201).json({
      success: true,
      message: "Contact saved successfully",
      data: contact,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /:workspaceId/contacts/:contactId
 */
export async function updateContactController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const contactId = req.params.contactId as string;

    const parsed = updateContactSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message ?? "Invalid contact data",
        400,
      );
    }

    const contact = await updateWorkspaceContact({
      workspaceId,
      contactId,
      input: parsed.data,
    });

    res.status(200).json({
      success: true,
      message: "Contact updated successfully",
      data: contact,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /:workspaceId/contacts/:contactId
 */
export async function deleteContactController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const contactId = req.params.contactId as string;

    const result = await deleteWorkspaceContact({
      workspaceId,
      contactId,
    });

    res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /:workspaceId/contacts/:contactId/report
 */
export async function reportContactController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const contactId = req.params.contactId as string;

    const parsed = reportContactSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message ?? "Invalid report payload",
        400,
      );
    }

    const contact = await reportWorkspaceContact({
      workspaceId,
      contactId,
      reportedBy: req.user?.id,
      reason: parsed.data.reason,
      blockContact: parsed.data.blockContact,
    });

    res.status(200).json({
      success: true,
      message: "Contact reported successfully",
      data: contact,
    });
  } catch (error) {
    next(error);
  }
}

// ─── Conversations Controllers ───────────────────────────────────────────────

/**
 * GET /:workspaceId/conversations
 */
export async function listConversationsController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const { page, limit } = parsePagination(req.query.page, req.query.limit, 20);
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;
    const search =
      typeof req.query.search === "string" ? req.query.search : undefined;

    const result = await listWorkspaceConversations({
      workspaceId,
      page,
      limit,
      status,
      search,
    });
// console.log(result);
    res.status(200).json({
      success: true,
      message: "Conversations retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /:workspaceId/conversations/:conversationId
 */
export async function getConversationByIdController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const conversationId = req.params.conversationId as string;

    const conversation = await getWorkspaceConversationById({
      workspaceId,
      conversationId,
    });

    // console.log(conversation);

    res.status(200).json({
      success: true,
      message: "Conversation retrieved successfully",
      data: conversation,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /:workspaceId/conversations/:conversationId/status
 */
export async function updateConversationStatusController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const conversationId = req.params.conversationId as string;

    const parsed = updateConversationStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message ?? "Invalid status data",
        400,
      );
    }

    const conversation = await updateWorkspaceConversationStatus({
      workspaceId,
      conversationId,
      status: parsed.data.status,
    });

    res.status(200).json({
      success: true,
      message: "Conversation status updated successfully",
      data: conversation,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /:workspaceId/conversations/:conversationId
 */
export async function updateConversationController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const conversationId = req.params.conversationId as string;

    const parsed = updateConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message ?? "Invalid conversation update",
        400,
      );
    }

    const conversation = await updateWorkspaceConversation({
      workspaceId,
      conversationId,
      input: parsed.data,
    });

    res.status(200).json({
      success: true,
      message: "Conversation updated successfully",
      data: conversation,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /:workspaceId/conversations/:conversationId
 */
export async function deleteConversationController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const conversationId = req.params.conversationId as string;

    const result = await deleteWorkspaceConversation({
      workspaceId,
      conversationId,
    });

    res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /:workspaceId/conversations/:conversationId/messages
 * Clears all messages inside a conversation without deleting the conversation or contact.
 */
export async function clearConversationMessagesController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const conversationId = req.params.conversationId as string;

    const result = await clearWorkspaceConversationMessages({
      workspaceId,
      conversationId,
    });

    res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /:workspaceId/conversations/:conversationId/messages/bulk-delete
 * DELETE /:workspaceId/conversations/:conversationId/messages/bulk
 * Deletes selected messages in a conversation.
 */
export async function deleteConversationMessagesController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const conversationId = req.params.conversationId as string;

    const parsed = bulkDeleteMessagesSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message ?? "Invalid message selection payload",
        400,
      );
    }

    const result = await deleteWorkspaceConversationMessages({
      workspaceId,
      conversationId,
      messageIds: parsed.data.messageIds,
    });

    res.status(200).json({
      success: true,
      message: "Selected messages deleted successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

// ─── Messages History Controller ─────────────────────────────────────────────

/**
 * GET /:workspaceId/conversations/:conversationId/messages
 */
export async function listConversationMessagesController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const conversationId = req.params.conversationId as string;
    const { page, limit } = parsePagination(
      req.query.page,
      req.query.limit,
      50,
      100,
    );

    const result = await listWorkspaceConversationMessages({
      workspaceId,
      conversationId,
      page,
      limit,
    });

    res.status(200).json({
      success: true,
      message: "Messages retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /:workspaceId/conversations
 */
export async function createConversationController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;

    const parsed = createConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message ?? "Invalid conversation input",
        400,
      );
    }

    const conversation = await createOrGetWorkspaceConversation({
      workspaceId,
      contactId: parsed.data.contactId,
      phoneNumber: parsed.data.phoneNumber,
      profileName: parsed.data.profileName,
    });

    res.status(201).json({
      success: true,
      message: "Conversation created successfully",
      data: conversation,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /:workspaceId/conversations/:conversationId/read
 */
export async function markConversationAsReadController(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const workspaceId = (req.workspace?.id ?? req.params.workspaceId) as string;
    const conversationId = req.params.conversationId as string;

    const result = await markWorkspaceConversationAsRead({
      workspaceId,
      conversationId,
      userId: req.user?.id,
    });

    res.status(200).json({
      success: true,
      message: "Conversation marked as read",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
