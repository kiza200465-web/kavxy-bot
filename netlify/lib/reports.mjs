
import { getStore } from "@netlify/blobs";

import {
  getBusinessDayPeriod,
  generateSalesReport,
  formatSalesReport
} from "./accounting.mjs";

const db = getStore({
  name: "kavxy-v6-reports",
  consistency: "strong"
});

function requireAdmin(userId) {
  if (
    !process.env.ADMIN_ID ||
    String(userId) !== String(process.env.ADMIN_ID)
  ) {
    throw new Error("Access denied");
  }
}

// Generate report ID
function reportIdFor(endTime) {
  const date = new Date(endTime);

  if (!Number.isFinite(date.getTime())) {
    throw new Error("Invalid report date");
  }

  return `DR-${date.toISOString().slice(0, 10)}`;
}

function reportKey(reportId) {
  if (!/^DR-\d{4}-\d{2}-\d{2}$/.test(reportId)) {
    throw new Error("Invalid report ID");
  }

  return `report-${reportId}`;
}

// Read report
export async function getReport(
  reportId,
  adminId
) {
  requireAdmin(adminId);

  return await db.get(
    reportKey(reportId),
    { type: "json" }
  );
}

// Save report
async function saveReport(record) {
  record.updatedAt = new Date().toISOString();

  await db.setJSON(
    reportKey(record.reportId),
    record
  );

  return record;
}

// Generate daily report snapshot
export async function prepareDailyReport(
  adminId,
  reference = new Date()
) {
  requireAdmin(adminId);

  const period =
    getBusinessDayPeriod(reference);

  const reportId =
    reportIdFor(period.endTime);

  const existing = await getReport(
    reportId,
    adminId
  );

  if (existing) {
    return existing;
  }

  const report = await generateSalesReport(
    adminId,
    period.startTime,
    period.endTime
  );

  const record = {
    reportId,
    report,
    mode: "DEMO",

    deliveryStatus: "READY",
    attempts: 0,
    sentAt: null,

    createdAt: new Date().toISOString()
  };

  return await saveReport(record);
}

// Split long Telegram messages
function splitMessage(text, limit = 3500) {
  const characters = Array.from(text);
  const parts = [];

  for (
    let i = 0;
    i < characters.length;
    i += limit
  ) {
    parts.push(
      characters.slice(i, i + limit).join("")
    );
  }

  return parts;
}

// Send report to admin only
export async function deliverDailyReport(
  reportId,
  adminId
) {
  requireAdmin(adminId);

  const record = await getReport(
    reportId,
    adminId
  );

  if (!record) {
    throw new Error("Report not found");
  }

  // Prevent ordinary repeat delivery
  if (record.deliveryStatus === "SENT") {
    return {
      success: true,
      skipped: true,
      reason: "ALREADY_SENT",
      reportId
    };
  }

  // Do not automatically resend uncertain deliveries
  if (
    ["SENDING", "DELIVERY_UNKNOWN", "PARTIAL"]
      .includes(record.deliveryStatus)
  ) {
    return {
      success: false,
      skipped: true,
      reason: "MANUAL_REVIEW_REQUIRED",
      reportId
    };
  }

  const token = process.env.BOT_TOKEN;

  if (!token) {
    throw new Error("Bot token not configured");
  }

  const text = formatSalesReport(
    record.report
  );

  const parts = splitMessage(text);

  record.deliveryStatus = "SENDING";
  record.attempts++;
  record.sentParts = 0;

  await saveReport(record);

  for (let i = 0; i < parts.length; i++) {
    let response;
    let data;

    try {
      response = await fetch(
        `https://api.telegram.org/bot${token}/sendMessage`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json"
          },

          body: JSON.stringify({
            chat_id: String(adminId),

            text: parts.length > 1
              ? `[${i + 1}/${parts.length}]\n${parts[i]}`
              : parts[i]
          }),

          signal: AbortSignal.timeout(8000)
        }
      );

      data = await response.json();

    } catch {
      record.deliveryStatus =
        "DELIVERY_UNKNOWN";

      await saveReport(record);

      return {
        success: false,
        reportId,
        reason: "DELIVERY_UNKNOWN"
      };
    }

    if (!response.ok || !data.ok) {
      record.deliveryStatus =
        record.sentParts > 0
          ? "PARTIAL"
          : response.status >= 500
            ? "DELIVERY_UNKNOWN"
            : "FAILED";

      record.lastErrorCode =
        data.error_code || response.status;

      await saveReport(record);

      return {
        success: false,
        reportId,
        reason: record.deliveryStatus
      };
    }

    record.sentParts++;

    await saveReport(record);
  }

  record.deliveryStatus = "SENT";
  record.sentAt = new Date().toISOString();

  await saveReport(record);

  return {
    success: true,
    reportId,
    sentAt: record.sentAt
  };
}

// Generate and deliver daily report
export async function runDailyReport(
  adminId,
  reference = new Date()
) {
  requireAdmin(adminId);

  const record = await prepareDailyReport(
    adminId,
    reference
  );

  return await deliverDailyReport(
    record.reportId,
    adminId
  );
}

// Admin report history
export async function listReports(adminId) {
  requireAdmin(adminId);

  const reports = [];

  for await (
    const page of db.list({
      prefix: "report-",
      paginate: true
    })
  ) {
    for (const blob of page.blobs) {
      const record = await db.get(
        blob.key,
        { type: "json" }
      );

      if (!record) continue;

      reports.push({
        reportId: record.reportId,

        totalSales:
          record.report.totalSales,

        netProfit:
          record.report.netProfit,

        totalOrders:
          record.report.totalOrders,

        deliveryStatus:
          record.deliveryStatus,

        createdAt: record.createdAt,
        sentAt: record.sentAt
      });
    }
  }

  return reports
    .sort(
      (a, b) =>
        new Date(b.createdAt) -
        new Date(a.createdAt)
    )
    .slice(0, 90);
}

// Admin report menu
export function buildReportMenu(adminId) {
  requireAdmin(adminId);

  return {
    inline_keyboard: [
      [{
        text: "📊 Generate Daily Report",
        callback_data: "RP:GENERATE"
      }],
      [{
        text: "📋 Report History",
        callback_data: "RP:HISTORY"
      }],
      [{
        text: "⏰ Auto Report Settings",
        callback_data: "RP:SETTINGS"
      }],
      [{
        text: "⬅️ Back to Accounting",
        callback_data: "RP:BACK"
      }]
    ]
  };
}
  
