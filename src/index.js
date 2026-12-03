
// ========================================
// KAVXY V6 - CLOUDFLARE BACKEND
// Step 2.8 - Customer Registration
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
// CUSTOMER MAIN MENU
// ========================================

async function mainMenu(env, chatId, user) {
  return sendMessage(
    env,
    chatId,
    "🎮 KAVXY GAME SHOP V6\n\n" +
    `မင်္ဂလာပါ ${user.first_name || "Customer"}\n\n` +
    "Kavxy Game Shop မှ ကြိုဆိုပါတယ်။\n\n" +
    "🧪 Demo Mode Only",
    [
      [
        {
          text: "🎮 Game Top Up",
          callback_data: "GAMES"
        }
      ],
      [
        {
          text: "👤 My Account",
          callback_data: "ACCOUNT"
        },
        {
          text: "⚙️ Settings",
          callback_data: "SETTINGS"
        }
      ],
      [
        {
          text: "ℹ️ About",
          callback_data: "ABOUT"
        }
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
      "Account မတွေ့ပါ။ /start ကိုနှိပ်ပါ။"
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
      [
        {
          text: "⚙️ Settings",
          callback_data: "SETTINGS"
        }
      ],
      [
        {
          text: "🏠 Main Menu",
          callback_data: "HOME"
        }
      ]
    ]
  );
}

// ========================================
// CUSTOMER SETTINGS
// ========================================

async function showSettings(env, chatId, userId) {
  const settings = await getCustomerSettings(
    env,
    userId
  );

  if (!settings) {
    return sendMessage(
      env,
      chatId,
      "Settings မတွေ့ပါ။ /start ကိုနှိပ်ပါ။"
    );
  }

  const state = value => Number(value) === 1
    ? "ON"
    : "OFF";

  return sendMessage(
    env,
    chatId,
    "⚙️ CUSTOMER SETTINGS\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `🌐 Language: ${
      settings.language === "my"
        ? "မြန်မာ"
        : "English"
    }\n\n` +
    `📢 Announcements: ${
      state(settings.announcements)
    }\n` +
    `🎁 Promotions: ${
      state(settings.promotions)
    }\n` +
    `💰 Price Updates: ${
      state(settings.price_updates)
    }\n` +
    `📦 Order Updates: ${
      state(settings.order_updates)
    }\n` +
    `🖼 Game Images: ${
      state(settings.show_game_images)
    }\n` +
    `🖼 Package Images: ${
      state(settings.show_package_images)
    }\n\n` +
    "Settings editing coming next.",
    [
      [
        {
          text: "🏠 Main Menu",
          callback_data: "HOME"
        }
      ]
    ]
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
        {
          text: admin
            ? "👑 Admin Panel"
            : "🏠 Main Menu",
          callback_data: admin
            ? "ADMIN_HOME"
            : "HOME"
        }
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
    "☁️ Cloudflare Workers\n" +
    "🗄 D1 Database\n" +
    "🧪 Demo Mode",
    [
      [
        {
          text: "🎮 Game Management",
          callback_data: "ADMIN_GAMES"
        }
      ],
      [
        {
          text: "👥 Customer Statistics",
          callback_data: "ADMIN_CUSTOMERS"
        }
      ],
      [
        {
          text: "📊 Database Status",
          callback_data: "ADMIN_DB"
        }
      ],
      [
        {
          text: "🏠 Main Menu",
          callback_data: "HOME"
        }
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
        {
          text: "🔄 Refresh",
          callback_data: "ADMIN_CUSTOMERS"
        }
      ],
      [
        {
          text: "👑 Admin Panel",
          callback_data: "ADMIN_HOME"
        }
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
    const text = String(message.text || "").trim();

    const command = text
      .split(/\s+/)[0]
      .split("@")[0];

    if (command === "/start") {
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

      return mainMenu(env, chatId, user);
    }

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

    if (command === "/account") {
      const customer = await getCustomer(
        env,
        user.id
      );

      if (!customer || customer.status !== "ACTIVE") {
        return sendMessage(
          env,
          chatId,
          "Account unavailable. /start ကိုနှိပ်ပါ။"
        );
      }

      return showAccount(env, chatId, user.id);
    }

    return;
  }

  const cb = update.callback_query;

  if (!cb) return;

  await telegram(env, "answerCallbackQuery", {
    callback_query_id: cb.id
  });

  if (cb.message?.chat?.type !== "private") {
    return;
  }

  const chatId = cb.message.chat.id;
  const user = cb.from;
  const userId = user.id;
  const action = cb.data || "";

  // Admin security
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
        "Cloudflare Workers + D1\n" +
        "Simulation only."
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
        "🗄 D1 Database: Connected"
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

      await env.DB.prepare(`
        SELECT user_id, language, announcements,
               promotions, price_updates,
               order_updates, show_game_images,
               show_package_images
        FROM customer_settings
        LIMIT 1
      `).first();

      customerSystem = "Ready";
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
    configured;

  return Response.json(
    {
      success,
      project: "Kavxy V6",
      version: "6.2.8",
      platform: "Cloudflare Workers",
      database,
      configured,
      telegram: telegramStatus,
      customerSystem,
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
        
