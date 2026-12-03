
import {
  getCustomer,
  getCustomerSettings,
  updateCustomerSettings
} from "./customers.mjs";

export const DEFAULT_SETTINGS = Object.freeze({
  language: "my",
  announcements: true,
  promotions: false,
  priceUpdates: false,
  orderUpdates: true,
  showGameImages: true,
  showPackageImages: true
});

const NOTIFICATION_KEYS = [
  "announcements",
  "promotions",
  "priceUpdates",
  "orderUpdates"
];

const TOGGLE_KEYS = [
  ...NOTIFICATION_KEYS,
  "showGameImages",
  "showPackageImages"
];

// Get all settings
export async function getSettings(userId) {
  const settings =
    await getCustomerSettings(userId);

  return {
    ...DEFAULT_SETTINGS,
    ...(settings || {})
  };
}

// Toggle individual setting
export async function toggleSetting(
  userId,
  key
) {
  if (!TOGGLE_KEYS.includes(key)) {
    throw new Error("Invalid setting");
  }

  const settings = await getSettings(userId);

  const customer =
    await updateCustomerSettings(userId, {
      [key]: !settings[key]
    });

  return customer.settings;
}

// Change language
export async function setLanguage(
  userId,
  language
) {
  if (!["my", "en"].includes(language)) {
    throw new Error("Invalid language");
  }

  const customer =
    await updateCustomerSettings(userId, {
      language
    });

  return customer.settings;
}

// Mute all optional notifications
export async function muteAllNotifications(
  userId
) {
  const customer =
    await updateCustomerSettings(userId, {
      announcements: false,
      promotions: false,
      priceUpdates: false,
      orderUpdates: false
    });

  return customer.settings;
}

// Enable all notifications
export async function enableAllNotifications(
  userId
) {
  const customer =
    await updateCustomerSettings(userId, {
      announcements: true,
      promotions: true,
      priceUpdates: true,
      orderUpdates: true
    });

  return customer.settings;
}

// Reset settings
export async function resetSettings(userId) {
  const customer =
    await updateCustomerSettings(
      userId,
      { ...DEFAULT_SETTINGS }
    );

  return customer.settings;
}

// Check notification permission
export async function canNotify(
  userId,
  type
) {
  if (!NOTIFICATION_KEYS.includes(type)) {
    return false;
  }

  const customer = await getCustomer(userId);

  if (!customer) return false;

  if (customer.status !== "ACTIVE") {
    return false;
  }

  const settings = await getSettings(userId);

  return settings[type] === true;
}

// Check game image preference
export async function canShowGameImage(
  userId
) {
  const settings = await getSettings(userId);

  return settings.showGameImages === true;
}

// Check package image preference
export async function canShowPackageImage(
  userId
) {
  const settings = await getSettings(userId);

  return settings.showPackageImages === true;
}

// Generate settings keyboard
export async function buildSettingsMenu(
  userId
) {
  const s = await getSettings(userId);

  const state = (value) =>
    value ? "🟢 ON" : "🔴 OFF";

  return {
    inline_keyboard: [
      [{
        text:
          `📢 Announcements: ${state(s.announcements)}`,
        callback_data: "S:TOGGLE:announcements"
      }],
      [{
        text:
          `🎁 Promotions: ${state(s.promotions)}`,
        callback_data: "S:TOGGLE:promotions"
      }],
      [{
        text:
          `💰 Price Updates: ${state(s.priceUpdates)}`,
        callback_data: "S:TOGGLE:priceUpdates"
      }],
      [{
        text:
          `📦 Order Updates: ${state(s.orderUpdates)}`,
        callback_data: "S:TOGGLE:orderUpdates"
      }],
      [{
        text:
          `🎮 Game Images: ${state(s.showGameImages)}`,
        callback_data: "S:TOGGLE:showGameImages"
      }],
      [{
        text:
          `🖼 Package Images: ${state(s.showPackageImages)}`,
        callback_data: "S:TOGGLE:showPackageImages"
      }],
      [{
        text: s.language === "my"
          ? "🌐 Language: မြန်မာ"
          : "🌐 Language: English",
        callback_data: "S:LANGUAGE"
      }],
      [{
        text: "🔕 Mute All Notifications",
        callback_data: "S:MUTE"
      }],
      [{
        text: "🔔 Enable All Notifications",
        callback_data: "S:ENABLE"
      }],
      [{
        text: "🔄 Reset Settings",
        callback_data: "S:RESET"
      }],
      [{
        text: "⬅️ Back to Main Menu",
        callback_data: "HOME"
      }]
    ]
  };
                                     }
        
