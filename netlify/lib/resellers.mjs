
import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";
import { getCustomer } from "./customers.mjs";

const db = getStore({
  name: "kavxy-v6-resellers",
  consistency: "strong"
});

// Admin permission
function requireAdmin(userId) {
  if (
    !process.env.ADMIN_ID ||
    String(userId) !== String(process.env.ADMIN_ID)
  ) {
    throw new Error("Access denied");
  }
}

// Validate Telegram ID
function resellerKey(userId) {
  const id = String(userId);

  if (!/^[1-9]\d{0,19}$/.test(id)) {
    throw new Error("Invalid user ID");
  }

  return `reseller-${id}`;
}

// Validate application text
function cleanText(value, maxLength) {
  return String(value || "")
    .trim()
    .slice(0, maxLength);
}

// Get reseller application
export async function getReseller(userId) {
  return await db.get(
    resellerKey(userId),
    { type: "json" }
  );
}

// Submit application
export async function applyReseller(
  userId,
  data
) {
  const customer = await getCustomer(userId);

  if (!customer || customer.status !== "ACTIVE") {
    throw new Error("Active customer required");
  }

  const existing = await getReseller(userId);

  if (
    existing &&
    ["PENDING", "APPROVED", "SUSPENDED"]
      .includes(existing.status)
  ) {
    throw new Error(
      "Application already exists"
    );
  }

  const shopName = cleanText(
    data.shopName,
    80
  );

  if (shopName.length < 2) {
    throw new Error("Invalid shop name");
  }

  if (data.consent !== true) {
    throw new Error("Consent required");
  }

  const now = new Date().toISOString();

  const application = {
    applicationId:
      `RS-${randomUUID().slice(0, 12)}`,

    userId: String(userId),
    shopName,

    experience: cleanText(
      data.experience,
      100
    ),

    reason: cleanText(
      data.reason,
      300
    ),

    status: "PENDING",
    mode: "DEMO",
    consent: true,
    createdAt: now,
    updatedAt: now
  };

  await db.setJSON(
    resellerKey(userId),
    application
  );

  return application;
}

// Check reseller access
export async function isReseller(userId) {
  const customer = await getCustomer(userId);
  const reseller = await getReseller(userId);

  return (
    customer?.status === "ACTIVE" &&
    reseller?.status === "APPROVED"
  );
}

// Get effective account role
export async function getAccountRole(userId) {
  if (
    process.env.ADMIN_ID &&
    String(userId) === String(process.env.ADMIN_ID)
  ) {
    return "ADMIN";
  }

  if (await isReseller(userId)) {
    return "RESELLER";
  }

  return "CUSTOMER";
}

// Update application status
async function changeStatus(
  userId,
  adminId,
  allowedStatuses,
  newStatus,
  reason = ""
) {
  requireAdmin(adminId);

  const application =
    await getReseller(userId);

  if (!application) {
    throw new Error("Application not found");
  }

  if (!allowedStatuses.includes(
    application.status
  )) {
    throw new Error("Invalid status change");
  }

  application.status = newStatus;

  application.reviewedBy =
    String(adminId);

  application.reviewReason =
    cleanText(reason, 300);

  application.updatedAt =
    new Date().toISOString();

  await db.setJSON(
    resellerKey(userId),
    application
  );

  return application;
}

// Approve reseller
export async function approveReseller(
  userId,
  adminId
) {
  return await changeStatus(
    userId,
    adminId,
    ["PENDING"],
    "APPROVED"
  );
}

// Reject application
export async function rejectReseller(
  userId,
  adminId,
  reason = ""
) {
  return await changeStatus(
    userId,
    adminId,
    ["PENDING"],
    "REJECTED",
    reason
  );
}

// Suspend reseller
export async function suspendReseller(
  userId,
  adminId,
  reason = ""
) {
  return await changeStatus(
    userId,
    adminId,
    ["APPROVED"],
    "SUSPENDED",
    reason
  );
}

// Restore reseller
export async function restoreReseller(
  userId,
  adminId
) {
  return await changeStatus(
    userId,
    adminId,
    ["SUSPENDED"],
    "APPROVED"
  );
}

// List reseller applications
export async function listResellers(
  adminId,
  status = "ALL"
) {
  requireAdmin(adminId);

  const applications = [];

  for await (
    const page of db.list({
      paginate: true
    })
  ) {
    for (const blob of page.blobs) {
      const application = await db.get(
        blob.key,
        { type: "json" }
      );

      if (!application) continue;

      if (
        status === "ALL" ||
        application.status === status
      ) {
        applications.push(application);
      }
    }
  }

  return applications.sort(
    (a, b) =>
      new Date(b.createdAt) -
      new Date(a.createdAt)
  );
}

// Reseller statistics
export async function getResellerStats(
  adminId
) {
  const applications =
    await listResellers(adminId);

  return {
    total: applications.length,

    pending: applications.filter(
      a => a.status === "PENDING"
    ).length,

    approved: applications.filter(
      a => a.status === "APPROVED"
    ).length,

    rejected: applications.filter(
      a => a.status === "REJECTED"
    ).length,

    suspended: applications.filter(
      a => a.status === "SUSPENDED"
    ).length
  };
}

// Customer reseller menu
export function buildResellerMenu() {
  return {
    inline_keyboard: [
      [{
        text: "📝 Apply Reseller Account",
        callback_data: "R:APPLY"
      }],
      [{
        text: "📋 Application Status",
        callback_data: "R:STATUS"
      }],
      [{
        text: "🏪 Reseller Dashboard",
        callback_data: "R:DASHBOARD"
      }],
      [{
        text: "⬅️ Back",
        callback_data: "HOME"
      }]
    ]
  };
}

// Admin reseller menu
export function buildResellerAdminMenu(
  adminId
) {
  requireAdmin(adminId);

  return {
    inline_keyboard: [
      [{
        text: "⏳ Pending Applications",
        callback_data: "RA:LIST:PENDING"
      }],
      [{
        text: "✅ Approved Resellers",
        callback_data: "RA:LIST:APPROVED"
      }],
      [{
        text: "❌ Rejected Applications",
        callback_data: "RA:LIST:REJECTED"
      }],
      [{
        text: "🚫 Suspended Resellers",
        callback_data: "RA:LIST:SUSPENDED"
      }],
      [{
        text: "📊 Reseller Statistics",
        callback_data: "RA:STATS"
      }],
      [{
        text: "⬅️ Back to Admin",
        callback_data: "RA:BACK"
      }]
    ]
  };
    }
