import { z } from "zod";

export const connectWhatsAppSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(100),

  businessAccountId: z
    .string()
    .trim()
    .min(5, "Invalid WhatsApp Business Account ID")
    .regex(/^\d+$/, "WhatsApp Business Account ID must contain only digits"),

  phoneNumberId: z.string().trim().min(5, "Invalid Phone Number ID"),

  displayPhoneNumber: z.string().trim().min(5, "Invalid phone number"),

  accessToken: z.string().trim().min(20, "Invalid access token"),
});

export type ConnectWhatsAppInput = z.infer<typeof connectWhatsAppSchema>;

export const embeddedSignupCompleteSchema = z.object({
  code: z.string().trim().min(1, "Authorization code is required"),
  wabaId: z.string().trim().optional(),
  phoneNumberId: z.string().trim().optional(),
  workspaceId: z.string().trim().optional(),
});

export type EmbeddedSignupCompleteInput = z.infer<
  typeof embeddedSignupCompleteSchema
>;

const WHATSAPP_STATUSES = [
  "CONNECTED",
  "DISCONNECTED",
  "PENDING",
  "ERROR",
] as const;

export const updateWhatsAppStatusSchema = z.object({
  status: z.enum(WHATSAPP_STATUSES, {
    error: "Invalid status value",
  }),
});

export type UpdateWhatsAppStatusInput = z.infer<
  typeof updateWhatsAppStatusSchema
>;

export const sendWhatsAppTextMessageSchema = z.object({
  conversationId: z.string().regex(/^[0-9a-fA-F]{24}$/, {
    message: "Invalid conversation ID",
  }),
  text: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(4096, "Message cannot exceed 4096 characters"),
});

export type SendWhatsAppTextMessageInput = z.infer<
  typeof sendWhatsAppTextMessageSchema
>;

export const createContactSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .min(7, "Phone number must be at least 7 characters")
    .max(25, "Phone number cannot exceed 25 characters"),
  profileName: z
    .string()
    .trim()
    .max(100, "Profile name cannot exceed 100 characters")
    .optional(),
});

export type CreateContactInput = z.infer<typeof createContactSchema>;

export const updateContactSchema = z
  .object({
    phoneNumber: z
      .string()
      .trim()
      .min(7, "Phone number must be at least 7 characters")
      .max(25, "Phone number cannot exceed 25 characters")
      .optional(),
    profileName: z
      .string()
      .trim()
      .max(100, "Profile name cannot exceed 100 characters")
      .optional(),
    isOptedOut: z.boolean().optional(),
    isBlocked: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.phoneNumber !== undefined ||
      data.profileName !== undefined ||
      data.isOptedOut !== undefined ||
      data.isBlocked !== undefined,
    {
      message: "At least one field must be provided to update the contact",
    },
  );

export type UpdateContactInput = z.infer<typeof updateContactSchema>;

export const reportContactSchema = z.object({
  reason: z.string().trim().max(500).optional(),
  blockContact: z.boolean().optional().default(true),
});

export type ReportContactInput = z.infer<typeof reportContactSchema>;

export const bulkDeleteMessagesSchema = z.object({
  messageIds: z
    .array(
      z.string().regex(/^[0-9a-fA-F]{24}$/, { message: "Invalid message ID" }),
    )
    .min(1, "At least one message ID is required")
    .max(100, "Cannot delete more than 100 messages at once"),
});

export type BulkDeleteMessagesInput = z.infer<typeof bulkDeleteMessagesSchema>;

const CONVERSATION_STATUSES = ["OPEN", "CLOSED", "PENDING"] as const;

export const updateConversationStatusSchema = z.object({
  status: z.enum(CONVERSATION_STATUSES, {
    error: "Invalid status value. Must be OPEN, CLOSED, or PENDING",
  }),
});

export type UpdateConversationStatusInput = z.infer<
  typeof updateConversationStatusSchema
>;

export const updateConversationSchema = z
  .object({
    status: z.enum(CONVERSATION_STATUSES).optional(),
    isFavorite: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) => data.status !== undefined || data.isFavorite !== undefined,
    {
      message: "At least one field must be provided to update the conversation",
    },
  );

export type UpdateConversationInput = z.infer<typeof updateConversationSchema>;

export const createConversationSchema = z
  .object({
    contactId: z
      .string()
      .regex(/^[0-9a-fA-F]{24}$/, { message: "Invalid contact ID" })
      .optional(),
    phoneNumber: z
      .string()
      .trim()
      .min(7, "Phone number must be at least 7 characters")
      .max(25, "Phone number cannot exceed 25 characters")
      .optional(),
    profileName: z.string().trim().max(100).optional(),
  })
  .refine(
    (data) => data.contactId !== undefined || data.phoneNumber !== undefined,
    {
      message: "Either contactId or phoneNumber must be provided",
    },
  );

export type CreateConversationInput = z.infer<typeof createConversationSchema>;
export const sendWhatsAppTemplateMessageSchema = z.object({
  conversationId: z.string().regex(/^[0-9a-fA-F]{24}$/, {
    message: "Invalid conversation ID",
  }),
  templateId: z.string().regex(/^[0-9a-fA-F]{24}$/, {
    message: "Invalid template ID",
  }),
  language: z.string().trim().min(2).max(10).optional(),
  components: z
    .array(
      z.object({
        type: z.enum(["header", "body", "button"]),
        sub_type: z.string().optional(),
        index: z.number().optional(),
        parameters: z.array(
          z.object({
            type: z.string(),
            text: z.string().optional(),
            image: z.record(z.string(), z.unknown()).optional(),
            document: z.record(z.string(), z.unknown()).optional(),
            video: z.record(z.string(), z.unknown()).optional(),
          }),
        ),
      }),
    )
    .optional(),
});

export type SendWhatsAppTemplateMessageInput = z.infer<
  typeof sendWhatsAppTemplateMessageSchema
>;
