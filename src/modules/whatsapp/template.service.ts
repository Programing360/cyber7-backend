import { Types } from "mongoose";
import { z } from "zod";
import { AppError } from "../../utils/app-error.js";
import { decrypt } from "../../utils/encryption.js";
import { whatsappConfig } from "../config/whatsapp.config.js";
import WhatsAppAccount from "./whatsapp.model.js";
import WhatsAppTemplate, {
  IWhatsAppTemplate,
  MetaTemplateCategory,
  MetaTemplateStatus,
  IWhatsAppTemplateComponent,
} from "./template.model.js";

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractVariables(text: string): string[] {
  const matches = text.match(/\{\{\d+\}\}/g);
  if (!matches) return [];
  return Array.from(new Set(matches)).sort((a, b) => {
    const numA = parseInt(a.replace(/\D/g, ""), 10);
    const numB = parseInt(b.replace(/\D/g, ""), 10);
    return numA - numB;
  });
}

export interface ListTemplatesParams {
  workspaceId: string;
  search?: string;
  category?: string;
  status?: string;
  page?: number;
  limit?: number;
}

export interface ListTemplatesResult {
  templates: IWhatsAppTemplate[];
  counts: {
    total: number;
    approved: number;
    pending: number;
    rejected: number;
    draft: number;
    paused: number;
  };
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export async function listWorkspaceTemplates({
  workspaceId,
  search,
  category,
  status,
  page = 1,
  limit = 50,
}: ListTemplatesParams): Promise<ListTemplatesResult> {
  if (!Types.ObjectId.isValid(workspaceId)) {
    throw new AppError("A valid workspace ID is required", 400);
  }

  const targetWorkspaceId = new Types.ObjectId(workspaceId);

  // Lazy auto-sync: If no templates exist in DB for this workspace, but a connected account exists, trigger sync!
  const existingCount = await WhatsAppTemplate.countDocuments({
    workspaceId: targetWorkspaceId,
    status: { $ne: "DELETED" },
  });

  if (existingCount === 0) {
    const hasConnectedAccount = await WhatsAppAccount.exists({
      workspaceId: targetWorkspaceId,
      status: "CONNECTED",
    });

    if (hasConnectedAccount) {
      try {
        await syncWorkspaceTemplates(workspaceId);
      } catch (syncErr) {
        console.warn(
          `[Auto-Sync Templates] Lazy auto-sync failed for workspace ${workspaceId}:`,
          syncErr,
        );
      }
    }
  }

  const filter: Record<string, unknown> = {
    workspaceId: targetWorkspaceId,
  };

  if (category && category !== "All") {
    filter.category = category.toUpperCase();
  }

  if (status && status !== "All") {
    filter.status = status.toUpperCase();
  } else {
    filter.status = { $ne: "DELETED" };
  }

  if (search && search.trim()) {
    const escaped = escapeRegex(search.trim());
    filter.$or = [
      { name: { $regex: escaped, $options: "i" } },
      { body: { $regex: escaped, $options: "i" } },
    ];
  }

  const [
    totalFiltered,
    templates,
    totalAll,
    approvedCount,
    pendingCount,
    rejectedCount,
    draftCount,
    pausedCount,
  ] = await Promise.all([
    WhatsAppTemplate.countDocuments(filter),
    WhatsAppTemplate.find(filter)
      .sort({ updatedAt: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    WhatsAppTemplate.countDocuments({
      workspaceId: targetWorkspaceId,
      status: { $ne: "DELETED" },
    }),
    WhatsAppTemplate.countDocuments({
      workspaceId: targetWorkspaceId,
      status: "APPROVED",
    }),
    WhatsAppTemplate.countDocuments({
      workspaceId: targetWorkspaceId,
      status: "PENDING",
    }),
    WhatsAppTemplate.countDocuments({
      workspaceId: targetWorkspaceId,
      status: "REJECTED",
    }),
    WhatsAppTemplate.countDocuments({
      workspaceId: targetWorkspaceId,
      status: "DRAFT",
    }),
    WhatsAppTemplate.countDocuments({
      workspaceId: targetWorkspaceId,
      status: "PAUSED",
    }),
  ]);

  const totalPages = Math.ceil(totalFiltered / limit) || 1;

  return {
    templates: templates as unknown as IWhatsAppTemplate[],
    counts: {
      total: totalAll,
      approved: approvedCount,
      pending: pendingCount,
      rejected: rejectedCount,
      draft: draftCount,
      paused: pausedCount,
    },
    pagination: {
      page,
      limit,
      total: totalFiltered,
      totalPages,
    },
  };
}

interface GetTemplateByIdParams {
  workspaceId: string;
  templateId: string;
}

export async function getWorkspaceTemplateById({
  workspaceId,
  templateId,
}: GetTemplateByIdParams): Promise<IWhatsAppTemplate> {
  if (!Types.ObjectId.isValid(workspaceId)) {
    throw new AppError("A valid workspace ID is required", 400);
  }

  const targetWorkspaceId = new Types.ObjectId(workspaceId);
  const query: Record<string, unknown> = {
    workspaceId: targetWorkspaceId,
  };

  if (Types.ObjectId.isValid(templateId)) {
    query._id = new Types.ObjectId(templateId);
  } else {
    query.metaTemplateId = templateId;
  }

  const template = await WhatsAppTemplate.findOne(query).lean();
  if (!template) {
    throw new AppError("Template not found", 404);
  }

  return template as unknown as IWhatsAppTemplate;
}

export interface MetaRawTemplate {
  id: string;
  name: string;
  category: MetaTemplateCategory;
  language: string;
  status: MetaTemplateStatus;
  components?: IWhatsAppTemplateComponent[];
  quality_score?: {
    score?: string;
  };
  rejected_reason?: string;
}

export async function fetchMetaTemplatesForWaba(
  businessAccountId: string,
  accessToken: string,
): Promise<MetaRawTemplate[]> {
  const allTemplates: MetaRawTemplate[] = [];
  let nextUrl: string | null =
    `${whatsappConfig.graphApiBaseUrl}/${businessAccountId}/message_templates?fields=id,name,status,category,language,components,quality_score,rejected_reason&limit=100`;

  while (nextUrl) {
    let response: globalThis.Response;
    try {
      response = await fetch(nextUrl, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(15000),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Network error";
      throw new AppError(`Failed to reach Meta Graph API: ${msg}`, 502);
    }

    const data = (await response.json().catch(() => null)) as {
      data?: MetaRawTemplate[];
      paging?: { next?: string };
      error?: {
        message?: string;
        code?: number;
        error_subcode?: number;
      };
    } | null;

    if (!response.ok) {
      console.error("[Meta Templates Error]:", data?.error);
      const errorCode = data?.error?.code;

      if (errorCode === 190) {
        throw new AppError(
          "WhatsApp access token is invalid or expired. Please re-authenticate your WhatsApp account.",
          401,
        );
      }

      // Never expose raw Meta internal errors to the client
      throw new AppError(
        data?.error?.message ||
          "Failed to fetch templates from Meta. Please check your WhatsApp Business account credentials and permissions.",
        502,
      );
    }

    if (data?.data && Array.isArray(data.data)) {
      allTemplates.push(...data.data);
    }

    nextUrl = data?.paging?.next || null;
  }

  return allTemplates;
}

export async function syncWorkspaceTemplates(
  workspaceId: string,
): Promise<{ syncedCount: number; templates: IWhatsAppTemplate[] }> {
  if (!Types.ObjectId.isValid(workspaceId)) {
    throw new AppError("A valid workspace ID is required", 400);
  }

  const targetWorkspaceId = new Types.ObjectId(workspaceId);

  // 1. Locate all CONNECTED accounts for this workspace
  const connectedAccounts = await WhatsAppAccount.find({
    workspaceId: targetWorkspaceId,
    status: "CONNECTED",
  }).select("+accessTokenEncrypted");

  if (connectedAccounts.length === 0) {
    throw new AppError(
      "No connected WhatsApp Business account found in this workspace. Please connect an account first.",
      400,
    );
  }

  // Deduplicate by businessAccountId so we don't query the same WABA repeatedly
  const processedWabaIds = new Set<string>();
  const syncedTemplates: IWhatsAppTemplate[] = [];
  const errors: Array<{ message: string; statusCode: number }> = [];

  for (const account of connectedAccounts) {
    if (processedWabaIds.has(account.businessAccountId)) {
      continue;
    }
    processedWabaIds.add(account.businessAccountId);

    let accessToken: string;
    try {
      if (account.accessTokenEncrypted) {
        accessToken = decrypt(account.accessTokenEncrypted);
      } else if (whatsappConfig.systemUserAccessToken) {
        accessToken = whatsappConfig.systemUserAccessToken;
      } else {
        throw new Error("No access token found");
      }
    } catch {
      if (whatsappConfig.systemUserAccessToken) {
        accessToken = whatsappConfig.systemUserAccessToken;
      } else {
        errors.push({
          message: `Failed to decrypt WhatsApp access token for account ${account.businessName}`,
          statusCode: 500,
        });
        continue;
      }
    }

    let metaTemplates: MetaRawTemplate[];
    try {
      metaTemplates = await fetchMetaTemplatesForWaba(
        account.businessAccountId,
        accessToken,
      );
    } catch (err: unknown) {
      if (err instanceof AppError) {
        errors.push({ message: err.message, statusCode: err.statusCode });
      } else {
        errors.push({
          message: `Failed to fetch templates from Meta for account ${account.businessName}`,
          statusCode: 502,
        });
      }
      continue;
    }

    const syncedMetaIds: string[] = [];

    for (const item of metaTemplates) {
      let header: { format?: string; text?: string } | undefined;
      let bodyText = "";
      let footerText = "";
      const buttons: Array<{
        type: string;
        text?: string;
        url?: string;
        phoneNumber?: string;
      }> = [];

      if (item.components && Array.isArray(item.components)) {
        for (const comp of item.components) {
          if (comp.type === "HEADER") {
            header = {
              format: comp.format,
              text: comp.text,
            };
          } else if (comp.type === "BODY") {
            bodyText = comp.text || "";
          } else if (comp.type === "FOOTER") {
            footerText = comp.text || "";
          } else if (comp.type === "BUTTONS" && Array.isArray(comp.buttons)) {
            for (const btn of comp.buttons) {
              const rawBtn = btn as Record<string, unknown>;
              buttons.push({
                type: (rawBtn.type as string) || "QUICK_REPLY",
                text: (rawBtn.text as string) || undefined,
                url: (rawBtn.url as string) || undefined,
                phoneNumber:
                  (rawBtn.phoneNumber as string) ||
                  (rawBtn.phone_number as string) ||
                  undefined,
              });
            }
          }
        }
      }

      const safeBodyText = bodyText.trim() || item.name || "Template message";
      const validStatuses = new Set([
        "APPROVED",
        "PENDING",
        "REJECTED",
        "PAUSED",
        "DISABLED",
        "IN_APPEAL",
        "DELETED",
        "DRAFT",
      ]);
      const rawStatusUpper = (item.status || "").toUpperCase();
      const normalizedStatus = (validStatuses.has(rawStatusUpper)
        ? rawStatusUpper
        : "PENDING") as MetaTemplateStatus;

      const validCategories = new Set(["MARKETING", "UTILITY", "AUTHENTICATION"]);
      const rawCategoryUpper = (item.category || "").toUpperCase();
      const normalizedCategory = (validCategories.has(rawCategoryUpper)
        ? rawCategoryUpper
        : "MARKETING") as MetaTemplateCategory;

      const variables = extractVariables(safeBodyText);

      const updated = await WhatsAppTemplate.findOneAndUpdate(
        {
          workspaceId: targetWorkspaceId,
          metaTemplateId: item.id,
        },
        {
          $set: {
            whatsappAccountId: account._id,
            name: item.name,
            category: normalizedCategory,
            language: item.language,
            status: normalizedStatus,
            header,
            body: safeBodyText,
            footer: footerText,
            buttons,
            variables,
            components: item.components || [],
            qualityScore: item.quality_score?.score,
            rejectedReason: item.rejected_reason,
            syncedAt: new Date(),
          },
        },
        {
          upsert: true,
          returnDocument: "after",
          setDefaultsOnInsert: true,
        },
      );

      syncedTemplates.push(updated);
      syncedMetaIds.push(item.id);
    }

    // Mark any templates for this account not returned in the current sync as DELETED
    await WhatsAppTemplate.updateMany(
      {
        workspaceId: targetWorkspaceId,
        whatsappAccountId: account._id,
        metaTemplateId: { $nin: syncedMetaIds },
      },
      {
        $set: { status: "DELETED", syncedAt: new Date() },
      },
    );
  }

  // If all accounts failed and no templates were synced, throw the error
  if (syncedTemplates.length === 0 && errors.length > 0) {
    const primaryError = errors[0];
    throw new AppError(primaryError.message, primaryError.statusCode);
  }

  return {
    syncedCount: syncedTemplates.length,
    templates: syncedTemplates,
  };
}

export const createTemplateButtonSchema = z
  .object({
    type: z.enum(["QUICK_REPLY", "URL", "PHONE_NUMBER"]),
    text: z
      .string()
      .trim()
      .min(1, "Button label is required")
      .max(25, "Button label cannot exceed 25 characters"),
    url: z.string().trim().url("Button URL must be a valid URL").optional(),
    phoneNumber: z.string().trim().min(5).max(30).optional(),
  })
  .superRefine((btn, ctx) => {
    if (btn.type === "URL" && !btn.url) {
      ctx.addIssue({
        code: "custom",
        message: "URL is required for URL buttons",
        path: ["url"],
      });
    }
    if (btn.type === "PHONE_NUMBER" && !btn.phoneNumber) {
      ctx.addIssue({
        code: "custom",
        message: "Phone number is required for Call buttons",
        path: ["phoneNumber"],
      });
    }
  });

export const createTemplateSchema = z.object({
  whatsappAccountId: z.string().trim().optional(),
  name: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9_]{2,512}$/,
      "Template name must be 2+ chars using only lowercase letters, numbers, and underscores (_)",
    ),
  category: z.enum(["MARKETING", "UTILITY", "AUTHENTICATION"]),
  language: z.string().trim().min(2, "Language code is required").max(20),
  headerText: z
    .string()
    .trim()
    .max(60, "Header text cannot exceed 60 characters")
    .optional(),
  bodyText: z
    .string()
    .trim()
    .min(1, "Template body is required")
    .max(1024, "Template body cannot exceed 1024 characters"),
  bodyExamples: z.array(z.string().trim()).optional(),
  headerExamples: z.array(z.string().trim()).optional(),
  footerText: z
    .string()
    .trim()
    .max(60, "Footer text cannot exceed 60 characters")
    .optional(),
  buttons: z
    .array(createTemplateButtonSchema)
    .max(3, "At most 3 buttons are allowed")
    .optional(),
});

export type CreateWorkspaceTemplateInput = z.infer<typeof createTemplateSchema>;

async function resolveAccountAndToken(
  workspaceObjectId: Types.ObjectId,
  whatsappAccountId?: string,
) {
  const accountQuery: Record<string, unknown> = {
    workspaceId: workspaceObjectId,
    status: "CONNECTED",
  };

  if (whatsappAccountId && Types.ObjectId.isValid(whatsappAccountId)) {
    accountQuery._id = new Types.ObjectId(whatsappAccountId);
  }

  const account = await WhatsAppAccount.findOne(accountQuery).select(
    "+accessTokenEncrypted",
  );

  if (!account) {
    throw new AppError(
      "No connected WhatsApp Business account found in this workspace. Please connect an account first.",
      400,
    );
  }

  let accessToken: string | undefined;
  if (account.accessTokenEncrypted) {
    try {
      accessToken = decrypt(account.accessTokenEncrypted);
    } catch {
      accessToken = undefined;
    }
  }

  if (!accessToken) {
    accessToken = whatsappConfig.systemUserAccessToken;
  }

  if (!accessToken) {
    throw new AppError(
      "WhatsApp access token is missing. Please reconnect your WhatsApp Business account.",
      400,
    );
  }

  return { account, accessToken };
}

export async function createWorkspaceTemplate({
  workspaceId,
  input,
}: {
  workspaceId: string;
  input: CreateWorkspaceTemplateInput;
}): Promise<IWhatsAppTemplate> {
  if (!Types.ObjectId.isValid(workspaceId)) {
    throw new AppError("A valid workspace ID is required", 400);
  }

  const targetWorkspaceId = new Types.ObjectId(workspaceId);
  const { account, accessToken } = await resolveAccountAndToken(
    targetWorkspaceId,
    input.whatsappAccountId,
  );

  const savedComponents: IWhatsAppTemplateComponent[] = [];
  const cleanHeader = input.headerText?.trim();
  if (cleanHeader) {
    const headerVars = extractVariables(cleanHeader);
    const headerComp: IWhatsAppTemplateComponent = {
      type: "HEADER",
      format: "TEXT",
      text: cleanHeader,
    };
    if (headerVars.length > 0) {
      headerComp.example = {
        header_text: headerVars.map(
          (_, idx) => input.headerExamples?.[idx]?.trim() || `Sample ${idx + 1}`,
        ),
      };
    }
    savedComponents.push(headerComp);
  }

  const cleanBody = input.bodyText.trim();
  const bodyVars = extractVariables(cleanBody);
  const bodyComp: IWhatsAppTemplateComponent = {
    type: "BODY",
    text: cleanBody,
  };
  if (bodyVars.length > 0) {
    bodyComp.example = {
      body_text: [
        bodyVars.map(
          (_, idx) => input.bodyExamples?.[idx]?.trim() || `Sample ${idx + 1}`,
        ),
      ],
    };
  }
  savedComponents.push(bodyComp);

  const cleanFooter = input.footerText?.trim();
  if (cleanFooter) {
    savedComponents.push({
      type: "FOOTER",
      text: cleanFooter,
    });
  }

  const buttons = input.buttons ?? [];
  if (buttons.length > 0) {
    savedComponents.push({
      type: "BUTTONS",
      buttons: buttons.map((btn) => {
        if (btn.type === "URL") {
          return { type: "URL", text: btn.text, url: btn.url };
        }
        if (btn.type === "PHONE_NUMBER") {
          return {
            type: "PHONE_NUMBER",
            text: btn.text,
            phoneNumber: btn.phoneNumber,
          };
        }
        return { type: "QUICK_REPLY", text: btn.text };
      }),
    });
  }

  const metaComponents = savedComponents.map((comp) => {
    if (comp.type !== "BUTTONS" || !comp.buttons) {
      return comp;
    }
    return {
      type: "BUTTONS",
      buttons: comp.buttons.map((btn) =>
        btn.type === "PHONE_NUMBER"
          ? {
              type: "PHONE_NUMBER",
              text: btn.text,
              phone_number: btn.phoneNumber,
            }
          : btn,
      ),
    };
  });

  const endpoint = `${whatsappConfig.graphApiBaseUrl}/${account.businessAccountId}/message_templates`;

  let response: globalThis.Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: input.name,
        category: input.category,
        language: input.language,
        components: metaComponents,
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Network error";
    throw new AppError(`Failed to reach Meta Graph API: ${msg}`, 502);
  }

  const data = (await response.json().catch(() => null)) as {
    id?: string;
    status?: string;
    category?: string;
    error?: {
      message?: string;
      error_user_msg?: string;
      error_user_title?: string;
      code?: number;
    };
  } | null;

  if (!response.ok || !data?.id) {
    console.error("[Meta Template Create Error]:", data?.error || data);
    if (data?.error?.code === 190) {
      throw new AppError(
        "WhatsApp access token is invalid or expired. Please re-authenticate your WhatsApp account.",
        401,
      );
    }
    const metaErrMsg =
      data?.error?.error_user_msg ||
      data?.error?.message ||
      "Failed to create template on Meta WhatsApp Business API.";
    throw new AppError(metaErrMsg, response.status >= 400 && response.status < 500 ? 400 : 502);
  }

  const validStatuses = new Set([
    "APPROVED",
    "PENDING",
    "REJECTED",
    "PAUSED",
    "DISABLED",
    "IN_APPEAL",
    "DELETED",
    "DRAFT",
  ]);
  const rawStatus = (data.status || "PENDING").toUpperCase();
  const normalizedStatus = (validStatuses.has(rawStatus)
    ? rawStatus
    : "PENDING") as MetaTemplateStatus;

  const saved = await WhatsAppTemplate.findOneAndUpdate(
    {
      workspaceId: targetWorkspaceId,
      metaTemplateId: data.id,
    },
    {
      $set: {
        whatsappAccountId: account._id,
        name: input.name,
        category: (data.category?.toUpperCase() as MetaTemplateCategory) || input.category,
        language: input.language,
        status: normalizedStatus,
        header: cleanHeader ? { format: "TEXT", text: cleanHeader } : undefined,
        body: cleanBody,
        footer: cleanFooter || "",
        buttons: buttons.map((b) => ({
          type: b.type,
          text: b.text,
          url: b.url,
          phoneNumber: b.phoneNumber,
        })),
        variables: bodyVars,
        components: savedComponents,
        syncedAt: new Date(),
      },
    },
    {
      upsert: true,
      returnDocument: "after",
      setDefaultsOnInsert: true,
    },
  );

  if (!saved) {
    throw new AppError("Failed to persist created template", 500);
  }

  return saved;
}

export async function deleteWorkspaceTemplate({
  workspaceId,
  templateId,
}: {
  workspaceId: string;
  templateId: string;
}): Promise<{ deletedId: string }> {
  if (!Types.ObjectId.isValid(workspaceId)) {
    throw new AppError("A valid workspace ID is required", 400);
  }

  const targetWorkspaceId = new Types.ObjectId(workspaceId);
  const query: Record<string, unknown> = { workspaceId: targetWorkspaceId };
  if (Types.ObjectId.isValid(templateId)) {
    query._id = new Types.ObjectId(templateId);
  } else {
    query.metaTemplateId = templateId;
  }

  const template = await WhatsAppTemplate.findOne(query);
  if (!template) {
    throw new AppError("Template not found", 404);
  }

  const { account, accessToken } = await resolveAccountAndToken(
    targetWorkspaceId,
    template.whatsappAccountId?.toString(),
  );

  const deleteUrl = new URL(
    `${whatsappConfig.graphApiBaseUrl}/${account.businessAccountId}/message_templates`,
  );
  deleteUrl.searchParams.set("name", template.name);
  if (template.metaTemplateId) {
    deleteUrl.searchParams.set("hsm_id", template.metaTemplateId);
  }

  try {
    const response = await fetch(deleteUrl.toString(), {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const errData = (await response.json().catch(() => null)) as {
        error?: { message?: string; error_user_msg?: string; code?: number };
      } | null;

      // Ignore "template not found on Meta" (error code 100 / subcode) and still clean up locally
      if (errData?.error?.code !== 100) {
        throw new AppError(
          errData?.error?.error_user_msg ||
            errData?.error?.message ||
            "Failed to delete template on Meta.",
          502,
        );
      }
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    const msg = err instanceof Error ? err.message : "Network error";
    throw new AppError(`Failed to reach Meta Graph API: ${msg}`, 502);
  }

  template.status = "DELETED";
  template.syncedAt = new Date();
  await template.save();

  return { deletedId: template._id.toString() };
}
