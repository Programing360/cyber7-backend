import "dotenv/config";

import { server } from "./app.js";
import connectDatabase from "./config/database.js";
import { loadCampaignEnv } from "./config/env.js";
import { processScheduledCampaignBatch } from "./modules/campaign/campaign.worker.js";

const PORT = Number(process.env.PORT) || 5000;
const CAMPAIGN_POLL_INTERVAL_MS = 30_000;

const startServer = async (): Promise<void> => {
  try {
    loadCampaignEnv();
    await connectDatabase();

    let isProcessingCampaigns = false;
    const campaignTimer = setInterval(() => {
      if (isProcessingCampaigns) return;
      isProcessingCampaigns = true;
      processScheduledCampaignBatch()
        .catch((err) => {
          console.error("[Campaign Worker] Scheduled batch error:", err);
        })
        .finally(() => {
          isProcessingCampaigns = false;
        });
    }, CAMPAIGN_POLL_INTERVAL_MS);
    campaignTimer.unref();

    server.listen(PORT, () => {
    });
  } catch (error) {
    console.error("Failed to start VexChat server:", error);
    process.exit(1);
  }
};

void startServer();
