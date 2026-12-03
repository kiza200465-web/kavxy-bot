 // ========================================
 // KAVXY V6 - CLOUDFLARE BACKEND
 // Version 6.2.9 - Customer Settings
 // DEMO ONLY
 // ========================================

const VERSION = "6.2.9";

const SETTING_FIELDS = {
  announcements: "📢 Announcements",
  promotions: "🎁 Promotions",
  price_updates: "💰 Price Updates",
  order_updates: "📦 Order Updates",
  show_game_images: "🖼 Game Images",
  show_package_images: "🖼 Package Images"
};

// ========================================
// TELEGRAM API
// ========================================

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

function button(text, callback_data) {
  return { text, callback_data };
}

function isAdmin(env, userId) {
  return Boolean(env.ADMIN_ID) &&
    String(userId) === String(env.ADMIN_ID);
}

// ========================================
// CUSTOMER DATABASE
// ========================================

async function registerCustomer(env, user) {
  const userId = String(user.id);

  await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO customers (
        user_id,
        first_name,
        username,
        role,
        status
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
    SELECT
      user_id,
      first_name,
      username,
      role,
      status,
      created_at
    FROM customers
    WHERE user_id = ?
  `).bind(String(userId)).first();
}

async function getCustomerSettings(env, userId) {
  return env.DB.prepare(`
    SELECT *
    FROM customer_settings
    WHERE user_id = ?
  `).bind(String(userId)).first();
}

// ========================================
// SETTINGS DATABASE
// ========================================

async function setSetting(env, userId, field, value) {
  if (!Object.hasOwn(SETTING_FIELDS, field)) {
    throw new Error("Invalid setting");
  }

  if (value !== 0 && value !== 1) {
    throw new Error("Invalid value");
  }

  await env.DB.prepare(`
    UPDATE customer_settings
    SET ${field} = ?
    WHERE user_id = ?
  `).bind(value, String(userId)).run();
}

async function setLanguage(env, userId, language) {
  if (!["my", "en"].includes(language)) {
    throw new Error("Invalid language");
  }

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
    value,
    value,
    value,
    value,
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

// ========================================
// CUSTOMER MAIN MENU
// ========================================

async function mainMenu(env, chatId, user) {
  const settings = await getCustomerSettings(
    env,
    user.id
  );

  const en = settings?.language === "en";

  return sendMessage(
    env,
    chatId,
    "🎮 KAVXY GAME SHOP V6\n\n" +
    (en
      ? `Welcome ${user.first_name || "Customer"}`
      : `မင်္ဂလာပါ ${user.first_name || "Customer"}`
    ) +
    "\n\n" +
    (en
      ? "Welcome to Kavxy Game Shop."
      : "Kavxy Game Shop မှ ကြိုဆိုပါတယ်။"
    ) +
    "\n\n🧪 Demo Mode Only",
    [
      [
        button("🎮 Game Top Up", "GAMES")
      ],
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
      [
        button("ℹ️ About", "ABOUT")
      ]
    ]
  );
}

// ========================================
// CUSTOMER PROFILE
// ========================================

async function showAccount(env, chatId, userId) {
  const customer = await getCustomer(env, userId);

  if (!customer) {
    return sendMessage(
      env,
      chatId,
      "Account not found. /start"
    );
  }

  return sendMessage(
    env,
    chatId,
    "👤 MY ACCOUNT\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `Name: ${customer.first_name || "-"}\n` +
    `User ID: ${customer.user_id}\n` +
    `Username: ${
      customer.username
        ? "@" + customer.username
        : "-"
    }\n` +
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

// ========================================
// CUSTOMER SETTINGS MENU
// ========================================

async function showSettings(
  env,
  chatId,
  userId,
  messageId = null
) {
  const settings = await getCustomerSettings(
    env,
    userId
  );

  if (!settings) {
    return sendMessage(
      env,
      chatId,
      "Settings not found. /start"
    );
  }

  const state = value =>
    Number(value) === 1 ? "🟢 ON" : "🔴 OFF";

  const en = settings.language === "en";

  const text =
    "⚙️ CUSTOMER SETTINGS\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `🌐 Language: ${en ? "English" : "မြန်မာ"}\n\n` +
    "🔔 NOTIFICATIONS\n" +
    `📢 Announcements: ${state(settings.announcements)}\n` +
    `🎁 Promotions: ${state(settings.promotions)}\n` +
    `💰 Price Updates: ${state(settings.price_updates)}\n` +
    `📦 Order Updates: ${state(settings.order_updates)}\n\n` +
    "🖼 DISPLAY SETTINGS\n" +
    `Game Images: ${state(settings.show_game_images)}\n` +
    `Package Images: ${state(settings.show_package_images)}\n\n` +
    (en
      ? "Select a setting to change it."
      : "ပြောင်းလဲလိုသော Settings ကို နှိပ်ပါ။"
    );

  const keyboard = [
    [
      button(
        en ? "🌐 English ✓" : "🌐 မြန်မာ ✓",
        "S:LANG"
      )
    ]
  ];

  for (const [field, label] of Object.entries(
    SETTING_FIELDS
  )) {
    const current = Number(settings[field]) === 1;
    const next = current ? 0 : 1;

    keyboard.push([
      button(
        `${label}: ${state(settings[field])}`,
        `S:SET:${field}:${next}`
      )
    ]);
  }

  keyboard.push(
    [
      button("🔕 Mute All", "S:MUTE"),
      button("🔔 Enable All", "S:ENABLE")
    ],
    [
      button("♻️ Reset Settings", "S:RESET")
    ],
    [
      button("🏠 Main Menu", "HOME")
    ]
  );

  if (messageId) {
    try {
      return await telegram(
        env,
        "editMessageText",
        {
          chat_id: chatId,
          message_id: messageId,
          text,
          reply_markup: {
            inline_keyboard: keyboard
          }
        }
      );
    } catch {
      // Fall back to a new message.
    }
  }

  return sendMessage(
    env,
    chatId,
    text,
    keyboard
  );
}

// ========================================
// LANGUAGE MENU
// ========================================

async function languageMenu(env, chatId) {
  return sendMessage(
    env,
    chatId,
    "🌐 SELECT LANGUAGE\n\n" +
    "ဘာသာစကား ရွေးချယ်ပါ။",
    [
      [
        button("🇲🇲 မြန်မာ", "S:LANG:my")
      ],
      [
        button("🇬🇧 English", "S:LANG:en")
      ],
      [
        button("⬅️ Back", "SETTINGS")
      ]
    ]
  );
}

// ========================================
// SETTINGS CALLBACK HANDLER
// ========================================

async function handleSettings(
  env,
  chatId,
  userId,
  action,
  messageId
) {
  if (action === "S:LANG") {
    return languageMenu(env, chatId);
  }

  if (action === "S:LANG:my") {
    await setLanguage(env, userId, "my");
  }

  else if (action === "S:LANG:en") {
    await setLanguage(env, userId, "en");
  }

  else if (action === "S:MUTE") {
    await setNotifications(env, userId, false);
  }

  else if (action === "S:ENABLE") {
    await setNotifications(env, userId, true);
  }

  else if (action === "S:RESET") {
    return sendMessage(
      env,
      chatId,
      "♻️ RESET SETTINGS\n\n" +
      "Settings အားလုံးကို မူလအတိုင်း ပြန်ထားမလား?",
      [
        [
          button("✅ Confirm", "S:RESET:YES"),
          button("❌ Cancel", "SETTINGS")
        ]
      ]
    );
  }

  else if (action === "S:RESET:YES") {
    await resetSettings(env, userId);
  }

  else if (action.startsWith("S:SET:")) {
    const parts = action.split(":");

    if (parts.length !== 4) return;

    const field = parts[2];
    const rawValue = parts[3];

    if (
      !Object.hasOwn(SETTING_FIELDS, field) ||
      !["0", "1"].includes(rawValue)
    ) {
      return;
    }

    await setSetting(
      env,
      userId,
      field,
      Number(rawValue)
    );
  }

  else {
    return;
  }

  return showSettings(
    env,
    chatId,
    userId,
    messageId
  );
}

// ========================================
// GAME CATALOG
// ========================================

async function showGames(env, chatId, admin = false) {
  const { results } = await env.DB.prepare(`
    SELECT id, name
    FROM games
    WHERE active = 1
    ORDER BY name
  `).all();

  const games = results.map(
    game => `🎮 ${game.name}`
  ).join("\n");

  return sendMessage(
    env,
    chatId,
    (admin
      ? "👑 Game Management\n\n"
      : "🎮 Available Games\n\n") +
    (games || "No active games") +
    "\n\nPackage integration coming next.",
    [
      [
        button(
          admin ? "👑 Admin Panel" : "🏠 Main Menu",
          admin ? "ADMIN_HOME" : "HOME"
        )
      ]
    ]
  );
}

// ========================================
// ADMIN PANEL
// ========================================

async function adminMenu(env, chatId) {
  return sendMessage(
    env,
    chatId,
    "👑 KAVXY V6 ADMIN PANEL\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `Version: ${VERSION}\n` +
    "☁️ Cloudflare Workers\n" +
    "🗄 D1 Database\n" +
    "🧪 Demo Mode",
    [
      [
        button("🎮 Game Management", "ADMIN_GAMES")
      ],
      [
        button("👥 Customer Statistics", "ADMIN_CUSTOMERS")
      ],
      [
        button("📊 Database Status", "ADMIN_DB")
      ],
      [
        button("🏠 Main Menu", "HOME")
      ]
    ]
  );
}

async function customerStatistics(env, chatId) {
  const stats = await env.DB.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(
        CASE WHEN status = 'ACTIVE'
        THEN 1 ELSE 0 END
      ) AS active,
      SUM(
        CASE WHEN role = 'RESELLER'
        THEN 1 ELSE 0 END
      ) AS resellers
    FROM customers
  `).first();

  return sendMessage(
    env,
    chatId,
    "👥 CUSTOMER STATISTICS\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `Total Customers: ${stats.total || 0}\n` +
    `Active Customers: ${stats.active || 0}\n` +
    `Resellers: ${stats.resellers || 0}\n\n` +
    "🧪 Demo Mode",
    [
      [
        button("🔄 Refresh", "ADMIN_CUSTOMERS")
      ],
      [
        button("👑 Admin Panel", "ADMIN_HOME")
      ]
    ]
  );
}

// ========================================
// TELEGRAM UPDATE HANDLER
// ========================================

async function handleUpdate(update, env) {
  const message = update.message;

  if (
    message &&
    message.chat?.type === "private" &&
    message.from
  ) {
    const chatId = message.chat.id;
    const user = message.from;

    const command = String(message.text || "")
      .trim()
      .split(/\s+/)[0]
      .split("@")[0];

    if (command === "/admin") {
      if (!isAdmin(env, user.id)) {
        return sendMessage(
          env,
          chatId,
          "⛔ Access denied."
        );
      }

      return adminMenu(env, chatId);
    }

    if (
      ["/start", "/account", "/settings"].includes(command)
    ) {
      const customer = await registerCustomer(
        env,
        user
      );

      if (customer.status !== "ACTIVE") {
        return sendMessage(
          env,
          chatId,
          "⛔ Account unavailable."
        );
      }

      if (command === "/account") {
        return showAccount(env, chatId, user.id);
      }

      if (command === "/settings") {
        return showSettings(env, chatId, user.id);
      }

      return mainMenu(env, chatId, user);
    }

    return;
  }

  const cb = update.callback_query;

  if (!cb) return;

  try {
    await telegram(env, "answerCallbackQuery", {
      callback_query_id: cb.id
    });
  } catch {
    // Expired callback acknowledgement.
  }

  if (
    cb.message?.chat?.type !== "private" ||
    !cb.from
  ) {
    return;
  }

  const chatId = cb.message.chat.id;
  const user = cb.from;
  const userId = user.id;
  const action = cb.data || "";

  if (String(chatId) !== String(userId)) {
    return;
  }

  // Admin authorization
  if (action.startsWith("ADMIN_")) {
    if (!isAdmin(env, userId)) {
      return sendMessage(
        env,
        chatId,
        "⛔ Access denied."
      );
    }
  } else {
    const customer = await registerCustomer(
      env,
      user
    );

    if (customer.status !== "ACTIVE") {
      return sendMessage(
        env,
        chatId,
        "⛔ Account unavailable."
      );
    }
  }

  if (action.startsWith("S:")) {
    return handleSettings(
      env,
      chatId,
      userId,
      action,
      cb.message.message_id
    );
  }

  switch (action) {
    case "HOME":
      return mainMenu(env, chatId, user);

    case "GAMES":
      return showGames(env, chatId);

    case "ACCOUNT":
      return showAccount(env, chatId, userId);

    case "SETTINGS":
      return showSettings(env, chatId, userId);

    case "ABOUT":
      return sendMessage(
        env,
        chatId,
        "Kavxy Game Shop V6\n\n" +
        `Version: ${VERSION}\n` +
        "Cloudflare Workers + D1\n" +
        "Simulation only.",
        [
          [button("🏠 Main Menu", "HOME")]
        ]
      );

    case "ADMIN_HOME":
      return adminMenu(env, chatId);

    case "ADMIN_GAMES":
      return showGames(env, chatId, true);

    case "ADMIN_CUSTOMERS":
      return customerStatistics(env, chatId);

    case "ADMIN_DB":
      await env.DB.prepare("SELECT 1").first();

      return sendMessage(
        env,
        chatId,
        "🗄 D1 Database: Connected",
        [
          [button("👑 Admin Panel", "ADMIN_HOME")]
        ]
      );

    default:
      return;
  }
}

// ========================================
// SYSTEM HEALTH CHECK
// ========================================

async function healthCheck(env) {
  let database = "Connection failed";
  let telegramStatus = "Not configured";
  let customerSystem = "Not ready";
  let settingsSystem = "Not ready";

  const configured = Boolean(
    env.BOT_TOKEN &&
    env.ADMIN_ID &&
    env.WEBHOOK_SECRET
  );

  try {
    await env.DB.prepare("SELECT 1").first();
    database = "Connected";
  } catch {
    console.error("Database health check failed");
  }

  if (database === "Connected") {
    try {
      await env.DB.prepare(`
        SELECT user_id, first_name, username,
               role, status, created_at, updated_at
        FROM customers
        LIMIT 1
      `).first();

      customerSystem = "Ready";

      await env.DB.prepare(`
        SELECT user_id, language, announcements,
               promotions, price_updates,
               order_updates, show_game_images,
               show_package_images
        FROM customer_settings
        LIMIT 1
      `).first();

      settingsSystem = "Ready";
    } catch {
      console.error("Customer schema check failed");
    }
  }

  if (env.BOT_TOKEN) {
    try {
      const bot = await telegram(env, "getMe");

      telegramStatus = bot.is_bot
        ? "Connected"
        : "Failed";
    } catch {
      telegramStatus = "Connection failed";
      console.error("Telegram health check failed");
    }
  }

  const success =
    database === "Connected" &&
    telegramStatus === "Connected" &&
    customerSystem === "Ready" &&
    settingsSystem === "Ready" &&
    configured;

  return Response.json(
    {
      success,
      project: "Kavxy V6",
      version: VERSION,
      platform: "Cloudflare Workers",
      database,
      configured,
      telegram: telegramStatus,
      customerSystem,
      settingsSystem,
      mode: "DEMO"
    },
    {
      status: success ? 200 : 503,
      headers: {
        "Cache-Control": "no-store"
      }
    }
  );
}

// ========================================
// CLOUDFLARE WORKER
// ========================================

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return healthCheck(env);
    }

    if (url.pathname === "/webhook") {
      if (request.method !== "POST") {
        return new Response(
          "Method Not Allowed",
          { status: 405 }
        );
      }

      if (
        !env.WEBHOOK_SECRET ||
        request.headers.get(
          "X-Telegram-Bot-Api-Secret-Token"
        ) !== env.WEBHOOK_SECRET
      ) {
        return new Response(
          "Forbidden",
          { status: 403 }
        );
      }

      try {
        const update = await request.json();

        await handleUpdate(update, env);

        return new Response("OK");
      } catch {
        console.error("Webhook processing failed");

        return new Response(
          "Processing failed",
          { status: 500 }
        );
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response(
      "Kavxy V6 Cloudflare Online"
    );
  }
};
                      
