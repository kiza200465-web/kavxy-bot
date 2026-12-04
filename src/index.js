
/* ========================================
   KAVXY V6 - CLOUDFLARE BACKEND
   Version 6.2.10 - Game Management
   DEMO ONLY
======================================== */

const VERSION = "6.2.10";

const SETTING_FIELDS = {
  announcements: "📢 Announcements",
  promotions: "🎁 Promotions",
  price_updates: "💰 Price Updates",
  order_updates: "📦 Order Updates",
  show_game_images: "🖼 Game Images",
  show_package_images: "🖼 Package Images"
};

// TELEGRAM API

async function telegram(env, method, data = {}) {
  const response = await fetch(
    `https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
    }
  );

  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error("Telegram API request failed");
  }

  return result.result;
}

function button(text, callback_data) {
  return { text, callback_data };
}

function sendMessage(env, chatId, text, keyboard) {
  return telegram(env, "sendMessage", {
    chat_id: chatId,
    text,
    ...(keyboard ? {
      reply_markup: {
        inline_keyboard: keyboard
      }
    } : {})
  });
}

function sendPhoto(env, chatId, photo, caption, keyboard) {
  return telegram(env, "sendPhoto", {
    chat_id: chatId,
    photo,
    caption,
    ...(keyboard ? {
      reply_markup: {
        inline_keyboard: keyboard
      }
    } : {})
  });
}

function isAdmin(env, userId) {
  return Boolean(env.ADMIN_ID) &&
    String(userId) === String(env.ADMIN_ID);
}

function forceReply(env, chatId, text) {
  return telegram(env, "sendMessage", {
    chat_id: chatId,
    text,
    reply_markup: {
      force_reply: true,
      selective: true
    }
  });
}

// CUSTOMER DATABASE

async function registerCustomer(env, user) {
  const userId = String(user.id);

  await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO customers (
        user_id, first_name, username,
        role, status
      )
      VALUES (?, ?, ?, 'CUSTOMER', 'ACTIVE')
      ON CONFLICT(user_id) DO UPDATE SET
        first_name = excluded.first_name,
        username = excluded.username,
        updated_at = CURRENT_TIMESTAMP
    `).bind(
      userId,
      user.first_name || "",
      user.username || null
    ),

    env.DB.prepare(`
      INSERT INTO customer_settings (user_id)
      VALUES (?)
      ON CONFLICT(user_id) DO NOTHING
    `).bind(userId)
  ]);

  return getCustomer(env, userId);
}

async function getCustomer(env, userId) {
  return env.DB.prepare(`
    SELECT user_id, first_name, username,
           role, status, created_at
    FROM customers
    WHERE user_id = ?
  `).bind(String(userId)).first();
}

async function getCustomerSettings(env, userId) {
  return env.DB.prepare(`
    SELECT * FROM customer_settings
    WHERE user_id = ?
  `).bind(String(userId)).first();
}

// CUSTOMER SETTINGS

async function setSetting(env, userId, field, value) {
  if (!Object.hasOwn(SETTING_FIELDS, field)) {
    throw new Error("Invalid setting");
  }

  if (![0, 1].includes(value)) {
    throw new Error("Invalid value");
  }

  await env.DB.prepare(`
    UPDATE customer_settings
    SET ${field} = ?
    WHERE user_id = ?
  `).bind(value, String(userId)).run();
}

async function setLanguage(env, userId, language) {
  if (!["my", "en"].includes(language)) return;

  await env.DB.prepare(`
    UPDATE customer_settings
    SET language = ?
    WHERE user_id = ?
  `).bind(language, String(userId)).run();
}

async function setNotifications(env, userId, enabled) {
  const value = enabled ? 1 : 0;

  await env.DB.prepare(`
    UPDATE customer_settings
    SET announcements = ?,
        promotions = ?,
        price_updates = ?,
        order_updates = ?
    WHERE user_id = ?
  `).bind(
    value, value, value, value,
    String(userId)
  ).run();
}

async function resetSettings(env, userId) {
  await env.DB.prepare(`
    UPDATE customer_settings
    SET language = 'my',
        announcements = 1,
        promotions = 0,
        price_updates = 0,
        order_updates = 1,
        show_game_images = 1,
        show_package_images = 1
    WHERE user_id = ?
  `).bind(String(userId)).run();
}

// CUSTOMER MAIN MENU

async function mainMenu(env, chatId, user) {
  const settings = await getCustomerSettings(
    env, user.id
  );

  const en = settings?.language === "en";

  return sendMessage(
    env,
    chatId,
    "🎮 KAVXY GAME SHOP V6\n\n" +
    (en ? "Welcome " : "မင်္ဂလာပါ ") +
    (user.first_name || "Customer") +
    "\n\n" +
    (en
      ? "Welcome to Kavxy Game Shop."
      : "Kavxy Game Shop မှ ကြိုဆိုပါတယ်။") +
    "\n\n🧪 Demo Mode Only",
    [
      [button("🎮 Game Top Up", "GAMES")],
      [
        button(
          en ? "👤 My Account" : "👤 ကိုယ်ပိုင်အကောင့်",
          "ACCOUNT"
        ),
        button(
          en ? "⚙️ Settings" : "⚙️ ဆက်တင်များ",
          "SETTINGS"
        )
      ],
      [button("ℹ️ About", "ABOUT")]
    ]
  );
}

async function showAccount(env, chatId, userId) {
  const customer = await getCustomer(env, userId);

  if (!customer) {
    return sendMessage(env, chatId, "Account not found. /start");
  }

  return sendMessage(
    env,
    chatId,
    "👤 MY ACCOUNT\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `Name: ${customer.first_name || "-"}\n` +
    `User ID: ${customer.user_id}\n` +
    `Username: ${customer.username ? "@" + customer.username : "-"}\n` +
    `Role: ${customer.role}\n` +
    `Status: ${customer.status}\n` +
    `Joined (UTC): ${customer.created_at}\n\n` +
    "🧪 Mode: DEMO",
    [
      [button("⚙️ Settings", "SETTINGS")],
      [button("🏠 Main Menu", "HOME")]
    ]
  );
}

// SETTINGS MENU

async function showSettings(
  env, chatId, userId, messageId = null
) {
  const settings = await getCustomerSettings(env, userId);

  if (!settings) {
    return sendMessage(env, chatId, "Settings not found. /start");
  }

  const state = value =>
    Number(value) === 1 ? "🟢 ON" : "🔴 OFF";

  const en = settings.language === "en";

  let text =
    "⚙️ CUSTOMER SETTINGS\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `🌐 Language: ${en ? "English" : "မြန်မာ"}\n\n`;

  const keyboard = [
    [button(en ? "🌐 English ✓" : "🌐 မြန်မာ ✓", "S:LANG")]
  ];

  for (const [field, label] of Object.entries(SETTING_FIELDS)) {
    const current = Number(settings[field]) === 1;

    text += `${label}: ${state(settings[field])}\n`;

    keyboard.push([
      button(
        `${label}: ${state(settings[field])}`,
        `S:SET:${field}:${current ? 0 : 1}`
      )
    ]);
  }

  text += "\n" + (
    en
      ? "Select a setting to change it."
      : "ပြောင်းလဲလိုသော Settings ကို နှိပ်ပါ။"
  );

  keyboard.push(
    [
      button("🔕 Mute All", "S:MUTE"),
      button("🔔 Enable All", "S:ENABLE")
    ],
    [button("♻️ Reset Settings", "S:RESET")],
    [button("🏠 Main Menu", "HOME")]
  );

  if (messageId) {
    try {
      return await telegram(env, "editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text,
        reply_markup: {
          inline_keyboard: keyboard
        }
      });
    } catch {
      // Fall back to new message.
    }
  }

  return sendMessage(env, chatId, text, keyboard);
}

async function languageMenu(env, chatId) {
  return sendMessage(
    env, chatId,
    "🌐 SELECT LANGUAGE\n\nဘာသာစကား ရွေးချယ်ပါ။",
    [
      [button("🇲🇲 မြန်မာ", "S:LANG:my")],
      [button("🇬🇧 English", "S:LANG:en")],
      [button("⬅️ Back", "SETTINGS")]
    ]
  );
}

async function handleSettings(
  env, chatId, userId, action, messageId
) {
  if (action === "S:LANG") {
    return languageMenu(env, chatId);
  }

  if (action === "S:LANG:my") {
    await setLanguage(env, userId, "my");
  } else if (action === "S:LANG:en") {
    await setLanguage(env, userId, "en");
  } else if (action === "S:MUTE") {
    await setNotifications(env, userId, false);
  } else if (action === "S:ENABLE") {
    await setNotifications(env, userId, true);
  } else if (action === "S:RESET") {
    return sendMessage(
      env, chatId,
      "♻️ RESET SETTINGS\n\nမူလအတိုင်း ပြန်ထားမလား?",
      [[
        button("✅ Confirm", "S:RESET:YES"),
        button("❌ Cancel", "SETTINGS")
      ]]
    );
  } else if (action === "S:RESET:YES") {
    await resetSettings(env, userId);
  } else if (action.startsWith("S:SET:")) {
    const parts = action.split(":");

    if (parts.length !== 4) return;

    const field = parts[2];
    const value = parts[3];

    if (
      !Object.hasOwn(SETTING_FIELDS, field) ||
      !["0", "1"].includes(value)
    ) return;

    await setSetting(env, userId, field, Number(value));
  } else {
    return;
  }

  return showSettings(env, chatId, userId, messageId);
}

// ========================================
// GAME DATABASE
// ========================================

async function getGame(env, gameId) {
  return env.DB.prepare(`
    SELECT id, name, server_required,
           image_file_id, active, created_at
    FROM games
    WHERE id = ?
  `).bind(gameId).first();
}

async function getGames(env, filter = "ALL", page = 0) {
  const offset = page * 15;

  const condition =
    filter === "ACTIVE" ? "WHERE active = 1" :
    filter === "DISABLED" ? "WHERE active = 0" : "";

  const { results } = await env.DB.prepare(`
    SELECT id, name, server_required,
           image_file_id, active
    FROM games
    ${condition}
    ORDER BY name, id
    LIMIT 16 OFFSET ?
  `).bind(offset).all();

  return results;
}

async function addGame(env, name, updateId) {
  const id = `G${updateId}`;

  await env.DB.prepare(`
    INSERT INTO games (
      id, name, server_required, active
    )
    VALUES (?, ?, 0, 1)
    ON CONFLICT(id) DO NOTHING
  `).bind(id, name).run();

  return id;
}

async function renameGame(env, id, name) {
  await env.DB.prepare(`
    UPDATE games SET name = ?
    WHERE id = ?
  `).bind(name, id).run();
}

async function setGameActive(env, id, active) {
  await env.DB.prepare(`
    UPDATE games SET active = ?
    WHERE id = ?
  `).bind(active, id).run();
}

async function setGameServer(env, id, required) {
  await env.DB.prepare(`
    UPDATE games SET server_required = ?
    WHERE id = ?
  `).bind(required, id).run();
}

async function setGameImage(env, id, fileId) {
  await env.DB.prepare(`
    UPDATE games SET image_file_id = ?
    WHERE id = ?
  `).bind(fileId, id).run();
}

// ========================================
// CUSTOMER GAME CATALOG
// ========================================

async function showGames(env, chatId, page = 0) {
  const games = await getGames(env, "ACTIVE", page);

  const keyboard = games.slice(0, 15).map(game => [
    button(`🎮 ${game.name}`, `G:${game.id}`)
  ]);

  const navigation = [];

  if (page > 0) {
    navigation.push(button("⬅️ Previous", `GP:${page - 1}`));
  }

  if (games.length > 15) {
    navigation.push(button("Next ➡️", `GP:${page + 1}`));
  }

  if (navigation.length) keyboard.push(navigation);

  keyboard.push([button("🏠 Main Menu", "HOME")]);

  return sendMessage(
    env, chatId,
    "🎮 AVAILABLE GAMES\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    (games.length
      ? "Game တစ်ခု ရွေးချယ်ပါ။"
      : "No active games."),
    keyboard
  );
}

async function showGameDetails(env, chatId, userId, id) {
  const game = await getGame(env, id);

  if (!game || Number(game.active) !== 1) {
    return sendMessage(
      env, chatId,
      "Game unavailable.",
      [[button("⬅️ Games", "GAMES")]]
    );
  }

  const settings = await getCustomerSettings(env, userId);

  const text =
    `🎮 ${game.name}\n` +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `Server ID: ${Number(game.server_required) === 1 ? "Required" : "Not required"}\n\n` +
    "📦 Package integration coming next.\n\n" +
    "🧪 Demo Mode Only";

  const keyboard = [
    [button("⬅️ Games", "GAMES")],
    [button("🏠 Main Menu", "HOME")]
  ];

  if (
    game.image_file_id &&
    Number(settings?.show_game_images) === 1
  ) {
    try {
      return await sendPhoto(
        env, chatId,
        game.image_file_id, text, keyboard
      );
    } catch {
      // Image unavailable: show text instead.
    }
  }

  return sendMessage(env, chatId, text, keyboard);
}

// ========================================
// ADMIN GAME MANAGEMENT
// ========================================

async function gameAdminMenu(env, chatId) {
  const stats = await env.DB.prepare(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active,
           SUM(CASE WHEN active = 0 THEN 1 ELSE 0 END) AS disabled
    FROM games
  `).first();

  return sendMessage(
    env, chatId,
    "👑 GAME MANAGEMENT\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `🎮 Total Games: ${stats.total || 0}\n` +
    `🟢 Active: ${stats.active || 0}\n` +
    `🔴 Disabled: ${stats.disabled || 0}\n\n` +
    "Select an action.",
    [
      [button("➕ Add New Game", "ADMIN_G_ADD")],
      [button("🎮 Manage Games", "ADMIN_G_LIST:ALL:0")],
      [
        button("🟢 Active Games", "ADMIN_G_LIST:ACTIVE:0"),
        button("🔴 Disabled Games", "ADMIN_G_LIST:DISABLED:0")
      ],
      [button("🔙 Admin Panel", "ADMIN_HOME")]
    ]
  );
}

async function adminGameList(
  env, chatId, filter = "ALL", page = 0
) {
  const games = await getGames(env, filter, page);

  const keyboard = games.slice(0, 15).map(game => [
    button(
      `${Number(game.active) === 1 ? "🟢" : "🔴"} ${game.name}`,
      `ADMIN_G_VIEW:${game.id}`
    )
  ]);

  const navigation = [];

  if (page > 0) {
    navigation.push(
      button("⬅️ Previous", `ADMIN_G_LIST:${filter}:${page - 1}`)
    );
  }

  if (games.length > 15) {
    navigation.push(
      button("Next ➡️", `ADMIN_G_LIST:${filter}:${page + 1}`)
    );
  }

  if (navigation.length) keyboard.push(navigation);

  keyboard.push([
    button("⬅️ Game Management", "ADMIN_GAMES")
  ]);

  return sendMessage(
    env, chatId,
    `🎮 GAME LIST — ${filter}\n\n` +
    (games.length ? "Select a game." : "No games found."),
    keyboard
  );
}

async function adminGameDetails(env, chatId, id) {
  const game = await getGame(env, id);

  if (!game) {
    return sendMessage(
      env, chatId,
      "Game not found.",
      [[button("⬅️ Back", "ADMIN_GAMES")]]
    );
  }

  const active = Number(game.active) === 1;
  const server = Number(game.server_required) === 1;

  const text =
    "👑 MANAGE GAME\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `🎮 Name: ${game.name}\n` +
    `ID: ${game.id}\n` +
    `Status: ${active ? "🟢 Active" : "🔴 Disabled"}\n` +
    `Server ID: ${server ? "Required" : "Not required"}\n` +
    `Image: ${game.image_file_id ? "✅ Added" : "Not added"}`;

  return sendMessage(
    env, chatId, text,
    [
      [button("✏️ Edit Game Name", `ADMIN_G_NAME:${id}`)],
      [button(
        active ? "🔴 Disable Game" : "🟢 Enable Game",
        `ADMIN_G_ACTIVE:${id}:${active ? 0 : 1}`
      )],
      [button(
        server ? "Server ID: ON" : "Server ID: OFF",
        `ADMIN_G_SERVER:${id}:${server ? 0 : 1}`
      )],
      [button("🖼 Upload / Change Image", `ADMIN_G_IMAGE:${id}`)],
      [
        button("👁 View Image", `ADMIN_G_PHOTO:${id}`),
        button("🗑 Remove Image", `ADMIN_G_REMOVE:${id}`)
      ],
      [button("⬅️ Manage Games", "ADMIN_G_LIST:ALL:0")],
      [button("🔙 Admin Panel", "ADMIN_HOME")]
    ]
  );
}

// ADMIN GAME CALLBACKS

async function handleAdminGame(
  env, chatId, userId, action
) {
  if (!isAdmin(env, userId)) {
    return sendMessage(env, chatId, "⛔ Access denied.");
  }

  if (action === "ADMIN_G_ADD") {
    return forceReply(
      env, chatId,
      "KAVXY_GAME_ADD\n\n" +
      "Game အသစ်၏ အမည်ကို Reply ပြန်ပို့ပါ။\n" +
      "Example: Honor of Kings\n\n" +
      "Maximum: 60 characters"
    );
  }

  const [type, id, value] = action.split(":");

  if (type === "ADMIN_G_LIST") {
    if (!["ALL", "ACTIVE", "DISABLED"].includes(id)) return;

    const page = Number(value);

    if (!Number.isInteger(page) || page < 0 || page > 1000) return;

    return adminGameList(env, chatId, id, page);
  }

  const game = await getGame(env, id);

  if (!game) {
    return sendMessage(env, chatId, "Game not found.");
  }

  switch (type) {
    case "ADMIN_G_VIEW":
      return adminGameDetails(env, chatId, id);

    case "ADMIN_G_NAME":
      return forceReply(
        env, chatId,
        `KAVXY_GAME_NAME:${id}\n\n` +
        `Current: ${game.name}\n\n` +
        "Game Name အသစ်ကို Reply ပြန်ပို့ပါ။"
      );

    case "ADMIN_G_ACTIVE":
      if (!["0", "1"].includes(value)) return;

      await setGameActive(env, id, Number(value));
      return adminGameDetails(env, chatId, id);

    case "ADMIN_G_SERVER":
      if (!["0", "1"].includes(value)) return;

      await setGameServer(env, id, Number(value));
      return adminGameDetails(env, chatId, id);

    case "ADMIN_G_IMAGE":
      return forceReply(
        env, chatId,
        `KAVXY_GAME_IMAGE:${id}\n\n` +
        `🎮 ${game.name}\n\n` +
        "Game ဓာတ်ပုံကို ဒီ Message အား Reply ပြန်ပို့ပါ။\n" +
        "Photo အဖြစ်ပို့ပါ။"
      );

    case "ADMIN_G_PHOTO":
      if (!game.image_file_id) {
        return sendMessage(
          env, chatId,
          "No game image.",
          [[button("⬅️ Back", `ADMIN_G_VIEW:${id}`)]]
        );
      }

      try {
        return await sendPhoto(
          env, chatId,
          game.image_file_id,
          `🎮 ${game.name}`,
          [[button("⬅️ Back", `ADMIN_G_VIEW:${id}`)]]
        );
      } catch {
        return sendMessage(
          env, chatId,
          "Image unavailable. Please upload again.",
          [[button("⬅️ Back", `ADMIN_G_VIEW:${id}`)]]
        );
      }

    case "ADMIN_G_REMOVE":
      return sendMessage(
        env, chatId,
        "🗑 Remove this game image?",
        [[
          button("✅ Confirm", `ADMIN_G_REMOVEYES:${id}`),
          button("❌ Cancel", `ADMIN_G_VIEW:${id}`)
        ]]
      );

    case "ADMIN_G_REMOVEYES":
      await setGameImage(env, id, null);
      return adminGameDetails(env, chatId, id);

    default:
      return;
  }
}

// ========================================
// ADMIN REPLY INPUT
// ========================================

async function handleAdminReply(env, message, updateId) {
  if (!isAdmin(env, message.from.id)) return false;

  const reply = message.reply_to_message;

  if (!reply?.from?.is_bot || !reply.text) return false;

  const botId = String(env.BOT_TOKEN || "").split(":")[0];

  if (String(reply.from.id) !== botId) return false;

  const marker = reply.text.split("\n")[0].trim();
  const chatId = message.chat.id;

  if (!marker.startsWith("KAVXY_GAME_")) return false;

  const name = String(message.text || "").trim();

  if (marker === "KAVXY_GAME_ADD") {
    if (
      !name ||
      name.length > 60 ||
      /[\r\n]/.test(name) ||
      name.startsWith("/")
    ) {
      await sendMessage(
        env, chatId,
        "Invalid game name. Reply again with 1–60 characters."
      );
      return true;
    }

    const id = await addGame(env, name, updateId);

    await sendMessage(env, chatId, "✅ Game added successfully.");
    await adminGameDetails(env, chatId, id);

    return true;
  }

  const [type, id] = marker.split(":");

  const game = await getGame(env, id);

  if (!game) {
    await sendMessage(env, chatId, "Game not found.");
    return true;
  }

  if (type === "KAVXY_GAME_NAME") {
    if (
      !name ||
      name.length > 60 ||
      /[\r\n]/.test(name) ||
      name.startsWith("/")
    ) {
      await sendMessage(env, chatId, "Invalid game name. Reply again.");
      return true;
    }

    await renameGame(env, id, name);
    await sendMessage(env, chatId, "✅ Game name updated.");
    await adminGameDetails(env, chatId, id);

    return true;
  }

  if (type === "KAVXY_GAME_IMAGE") {
    const photos = message.photo;

    if (!Array.isArray(photos) || !photos.length) {
      await sendMessage(
        env, chatId,
        "Please reply with a photo, not a document."
      );
      return true;
    }

    const photo = photos[photos.length - 1];

    if (!photo.file_id || Number(photo.file_size || 0) > 10000000) {
      await sendMessage(env, chatId, "Invalid image or image too large.");
      return true;
    }

    await setGameImage(env, id, photo.file_id);
    await sendMessage(env, chatId, "✅ Game image saved.");
    await adminGameDetails(env, chatId, id);

    return true;
  }

  return false;
}

