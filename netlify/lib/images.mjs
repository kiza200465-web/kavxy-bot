
import { getStore } from "@netlify/blobs";

import {
  getGames,
  getPackages
} from "./catalog.mjs";

const db = getStore({
  name: "kavxy-v6-images",
  consistency: "strong"
});

// Admin permission
function requireAdmin(userId) {
  const adminId = process.env.ADMIN_ID;

  if (
    !adminId ||
    String(userId) !== String(adminId)
  ) {
    throw new Error("Access denied");
  }
}

// Validate catalog ID
function validateId(value) {
  const id = String(value || "");

  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    throw new Error("Invalid ID");
  }

  return id;
}

// Validate Telegram file ID
function validateFileId(value) {
  if (
    typeof value !== "string" ||
    !value.length ||
    value.length > 2048 ||
    /\s/.test(value)
  ) {
    throw new Error("Invalid file ID");
  }

  return value;
}

// Extract Telegram photo
export function extractPhoto(message) {
  if (
    !Array.isArray(message?.photo) ||
    !message.photo.length
  ) {
    return null;
  }

  const photo = message.photo.reduce(
    (best, current) => {
      const a =
        (best.width || 0) *
        (best.height || 0);

      const b =
        (current.width || 0) *
        (current.height || 0);

      return b > a ? current : best;
    }
  );

  return {
    fileId: validateFileId(photo.file_id),
    fileUniqueId: photo.file_unique_id || "",
    width: photo.width || 0,
    height: photo.height || 0,
    fileSize: photo.file_size || 0
  };
}

// Save image record
async function saveImage(
  key,
  photo,
  adminId
) {
  requireAdmin(adminId);

  const record = {
    fileId: validateFileId(photo.fileId),
    fileUniqueId: photo.fileUniqueId || "",
    width: photo.width || 0,
    height: photo.height || 0,
    fileSize: photo.fileSize || 0,
    updatedBy: String(adminId),
    updatedAt: new Date().toISOString()
  };

  await db.setJSON(key, record);

  return record;
}

// ========================
// GAME IMAGES
// ========================

export async function getGameImage(gameId) {
  const id = validateId(gameId);

  return await db.get(`game-${id}`, {
    type: "json"
  });
}

export async function setGameImage(
  gameId,
  photo,
  adminId
) {
  requireAdmin(adminId);

  const id = validateId(gameId);
  const games = await getGames();

  if (!games.some(g => g.id === id)) {
    throw new Error("Game not found");
  }

  return await saveImage(
    `game-${id}`,
    photo,
    adminId
  );
}

export async function deleteGameImage(
  gameId,
  adminId
) {
  requireAdmin(adminId);

  const id = validateId(gameId);

  await db.delete(`game-${id}`);

  return true;
}

// ========================
// PACKAGE IMAGES
// ========================

function packageKey(gameId, packageId) {
  return (
    `package-${validateId(gameId)}` +
    `:${validateId(packageId)}`
  );
}

export async function getPackageImage(
  gameId,
  packageId
) {
  return await db.get(
    packageKey(gameId, packageId),
    { type: "json" }
  );
}

export async function setPackageImage(
  gameId,
  packageId,
  photo,
  adminId
) {
  requireAdmin(adminId);

  const gid = validateId(gameId);
  const pid = validateId(packageId);

  const packages = await getPackages(gid);

  if (!packages.some(p => p.id === pid)) {
    throw new Error("Package not found");
  }

  return await saveImage(
    packageKey(gid, pid),
    photo,
    adminId
  );
}

export async function deletePackageImage(
  gameId,
  packageId,
  adminId
) {
  requireAdmin(adminId);

  await db.delete(
    packageKey(gameId, packageId)
  );

  return true;
}

// ========================
// WELCOME BANNER
// ========================

export async function getWelcomeImage() {
  return await db.get("welcome-banner", {
    type: "json"
  });
}

export async function setWelcomeImage(
  photo,
  adminId
) {
  return await saveImage(
    "welcome-banner",
    photo,
    adminId
  );
}

export async function deleteWelcomeImage(
  adminId
) {
  requireAdmin(adminId);

  await db.delete("welcome-banner");

  return true;
}

// ========================
// IMAGE MANAGEMENT MENU
// ========================

export function buildImageAdminMenu(adminId) {
  requireAdmin(adminId);

  return {
    inline_keyboard: [
      [{
        text: "🎮 Manage Game Images",
        callback_data: "I:GAME"
      }],
      [{
        text: "💎 Manage Package Images",
        callback_data: "I:PACKAGE"
      }],
      [{
        text: "🖼 Set Welcome Banner",
        callback_data: "I:WELCOME:SET"
      }],
      [{
        text: "👁 Preview Welcome Banner",
        callback_data: "I:WELCOME:VIEW"
      }],
      [{
        text: "🗑 Delete Welcome Banner",
        callback_data: "I:WELCOME:DELETE"
      }],
      [{
        text: "⬅️ Back to Admin Panel",
        callback_data: "I:BACK"
      }]
    ]
  };
}
