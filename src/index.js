// KAVXY V6.2.10 - DEMO ONLY

const VERSION = "6.2.10";

const fields = {
  announcements: "📢 Announcements",
  promotions: "🎁 Promotions",
  price_updates: "💰 Price Updates",
  order_updates: "📦 Order Updates",
  show_game_images: "🖼 Game Images",
  show_package_images: "🖼 Package Images"
};

const b = (text, callback_data) => ({
  text, callback_data
});

const back = (text = "🏠 Main Menu", id = "HOME") => [
  b(text, id)
];

async function tg(e, m, d = {}) {
  const r = await fetch(
    `https://api.telegram.org/bot${e.BOT_TOKEN}/${m}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(d)
    }
  );

  const j = await r.json();

  if (!r.ok || !j.ok)
    throw Error("Telegram API failed");

  return j.result;
}

const send = (e, c, text, k) =>
  tg(e, "sendMessage", {
    chat_id: c,
    text,
    ...(k ? {
      reply_markup: { inline_keyboard: k }
    } : {})
  });

const photo = (e, c, p, caption, k) =>
  tg(e, "sendPhoto", {
    chat_id: c,
    photo: p,
    caption,
    reply_markup: { inline_keyboard: k }
  });

const prompt = (e, c, text) =>
  tg(e, "sendMessage", {
    chat_id: c,
    text,
    reply_markup: {
      force_reply: true,
      selective: true
    }
  });

const admin = (e, u) =>
  !!e.ADMIN_ID &&
  String(u) === String(e.ADMIN_ID);

const q = (e, s, ...v) => {
  const stmt = e.DB.prepare(s);
  return v.length ? stmt.bind(...v) : stmt;
};

const customer = (e, u) =>
  q(e,
    "SELECT * FROM customers WHERE user_id=?",
    String(u)
  ).first();

const settings = (e, u) =>
  q(e,
    "SELECT * FROM customer_settings WHERE user_id=?",
    String(u)
  ).first();

async function register(e, u) {
  await e.DB.batch([
    q(e, `
      INSERT INTO customers
      (user_id,first_name,username,role,status)
      VALUES(?,?,?,'CUSTOMER','ACTIVE')
      ON CONFLICT(user_id) DO UPDATE SET
      first_name=excluded.first_name,
      username=excluded.username,
      updated_at=CURRENT_TIMESTAMP
    `, String(u.id), u.first_name || "",
       u.username || null),

    q(e, `
      INSERT INTO customer_settings(user_id)
      VALUES(?)
      ON CONFLICT(user_id) DO NOTHING
    `, String(u.id))
  ]);

  return customer(e, u.id);
}

async function home(e, c, u) {
  const s = await settings(e, u.id);
  const en = s?.language === "en";

  return send(e, c,
    "🎮 KAVXY GAME SHOP V6\n\n" +
    (en ? "Welcome " : "မင်္ဂလာပါ ") +
    (u.first_name || "Customer") +
    "\n\n🧪 Demo Mode Only",
    [
      [b("🎮 Game Top Up", "GAMES")],
      [
        b(en ? "👤 My Account" :
          "👤 ကိုယ်ပိုင်အကောင့်", "ACCOUNT"),
        b(en ? "⚙️ Settings" :
          "⚙️ ဆက်တင်များ", "SETTINGS")
      ],
      [b("ℹ️ About", "ABOUT")]
    ]
  );
}

async function account(e, c, u) {
  const a = await customer(e, u);

  return send(e, c,
    "👤 MY ACCOUNT\n\n" +
    `Name: ${a.first_name || "-"}\n` +
    `User ID: ${a.user_id}\n` +
    `Username: ${a.username ? "@" + a.username : "-"}\n` +
    `Role: ${a.role}\n` +
    `Status: ${a.status}\n` +
    `Joined (UTC): ${a.created_at}\n\n` +
    "🧪 DEMO",
    [
      [b("⚙️ Settings", "SETTINGS")],
      back()
    ]
  );
}

async function showSettings(e, c, u, mid) {
  const s = await settings(e, u);

  const state = v =>
    Number(v) === 1 ? "🟢 ON" : "🔴 OFF";

  let text =
    "⚙️ CUSTOMER SETTINGS\n\n" +
    `🌐 Language: ${s.language === "en" ? "English" : "မြန်မာ"}\n\n`;

  const k = [
    [b("🌐 Language", "S:LANG")]
  ];

  for (const [f, l] of Object.entries(fields)) {
    text += `${l}: ${state(s[f])}\n`;

    k.push([
      b(
        `${l}: ${state(s[f])}`,
        `S:SET:${f}:${Number(s[f]) === 1 ? 0 : 1}`
      )
    ]);
  }

  k.push(
    [
      b("🔕 Mute All", "S:MUTE"),
      b("🔔 Enable All", "S:ENABLE")
    ],
    [b("♻️ Reset Settings", "S:RESET")],
    back()
  );

  if (mid) {
    try {
      return await tg(e, "editMessageText", {
        chat_id: c,
        message_id: mid,
        text,
        reply_markup: { inline_keyboard: k }
      });
    } catch {}
  }

  return send(e, c, text, k);
}

async function changeSettings(e, c, u, a, mid) {
  if (a === "S:LANG") {
    return send(e, c, "🌐 SELECT LANGUAGE", [
      [b("🇲🇲 မြန်မာ", "S:LANG:my")],
      [b("🇬🇧 English", "S:LANG:en")],
      back("⬅️ Back", "SETTINGS")
    ]);
  }

  if (a === "S:RESET") {
    return send(e, c, "Reset settings?", [[
      b("✅ Confirm", "S:RESET:YES"),
      b("❌ Cancel", "SETTINGS")
    ]]);
  }

  const p = a.split(":");

  if (p[1] === "LANG" &&
      ["my", "en"].includes(p[2])) {

    await q(e,
      "UPDATE customer_settings SET language=? WHERE user_id=?",
      p[2], String(u)
    ).run();

  } else if (
    p[1] === "SET" &&
    Object.hasOwn(fields, p[2]) &&
    ["0", "1"].includes(p[3])
  ) {

    await q(e,
      `UPDATE customer_settings SET ${p[2]}=? WHERE user_id=?`,
      Number(p[3]), String(u)
    ).run();

  } else if (
    ["S:MUTE", "S:ENABLE"].includes(a)
  ) {

    const v = Number(a === "S:ENABLE");

    await q(e, `
      UPDATE customer_settings SET
      announcements=?,promotions=?,
      price_updates=?,order_updates=?
      WHERE user_id=?
    `, v, v, v, v, String(u)).run();

  } else if (a === "S:RESET:YES") {

    await q(e, `
      UPDATE customer_settings SET
      language='my',
      announcements=1,
      promotions=0,
      price_updates=0,
      order_updates=1,
      show_game_images=1,
      show_package_images=1
      WHERE user_id=?
    `, String(u)).run();

  } else {
    return;
  }

  return showSettings(e, c, u, mid);
}

// GAME SYSTEM

const game = (e, id) =>
  q(e, "SELECT * FROM games WHERE id=?", id).first();

async function list(
  e, c, filter = "ACTIVE",
  page = 0, isAdmin = false
) {
  if (
    !["ALL", "ACTIVE", "DISABLED"].includes(filter) ||
    !Number.isInteger(page) ||
    page < 0 || page > 1000
  ) return;

  const where =
    filter === "ALL" ? "" :
    filter === "ACTIVE" ?
      "WHERE active=1" : "WHERE active=0";

  const { results: r } = await q(e, `
    SELECT * FROM games ${where}
    ORDER BY name,id
    LIMIT 16 OFFSET ?
  `, page * 15).all();

  const k = r.slice(0, 15).map(g => [
    b(
      `${isAdmin ? (g.active ? "🟢" : "🔴") : "🎮"} ${g.name}`,
      `${isAdmin ? "ADMIN_G_VIEW" : "G"}:${g.id}`
    )
  ]);

  const nav = [];

  const prefix = isAdmin ?
    `ADMIN_G_LIST:${filter}:` : "GP:";

  if (page) {
    nav.push(b("⬅️ Previous", prefix + (page - 1)));
  }

  if (r.length > 15) {
    nav.push(b("Next ➡️", prefix + (page + 1)));
  }

  if (nav.length) k.push(nav);

  k.push(
    isAdmin ?
      back("⬅️ Game Management", "ADMIN_GAMES") :
      back()
  );

  return send(e, c,
    r.length ? "🎮 Select a game." : "No games found.",
    k
  );
}

async function details(e, c, u, id) {
  const g = await game(e, id);

  if (!g || Number(g.active) !== 1) {
    return send(e, c, "Game unavailable.", [
      back("⬅️ Games", "GAMES")
    ]);
  }

  const s = await settings(e, u);

  const text =
    `🎮 ${g.name}\n\n` +
    `Server ID: ${g.server_required ? "Required" : "Not required"}\n\n` +
    "📦 Package integration coming next.\n" +
    "🧪 Demo Only";

  const k = [
    back("⬅️ Games", "GAMES"),
    back()
  ];

  if (
    g.image_file_id &&
    Number(s.show_game_images) === 1
  ) {
    try {
      return await photo(e, c, g.image_file_id, text, k);
    } catch {}
  }

  return send(e, c, text, k);
}

// ADMIN PANEL

async function adminMenu(e, c) {
  return send(e, c,
    "👑 KAVXY V6 ADMIN PANEL\n\n" +
    `Version: ${VERSION}\n` +
    "☁️ Cloudflare Workers\n" +
    "🗄 D1 Database\n" +
    "🧪 Demo Mode",
    [
      [b("🎮 Game Management", "ADMIN_GAMES")],
      [b("👥 Customer Statistics", "ADMIN_CUSTOMERS")],
      [b("📊 Database Status", "ADMIN_DB")],
      back()
    ]
  );
}

async function gameMenu(e, c) {
  const s = await q(e, `
    SELECT COUNT(*) total,
    SUM(active=1) active,
    SUM(active=0) disabled
    FROM games
  `).first();

  return send(e, c,
    "👑 GAME MANAGEMENT\n\n" +
    `Total: ${s.total}\n` +
    `🟢 Active: ${s.active || 0}\n` +
    `🔴 Disabled: ${s.disabled || 0}`,
    [
      [b("➕ Add New Game", "ADMIN_G_ADD")],
      [b("🎮 Manage Games", "ADMIN_G_LIST:ALL:0")],
      [
        b("🟢 Active Games", "ADMIN_G_LIST:ACTIVE:0"),
        b("🔴 Disabled Games", "ADMIN_G_LIST:DISABLED:0")
      ],
      back("🔙 Admin Panel", "ADMIN_HOME")
    ]
  );
}

async function manage(e, c, id) {
  const g = await game(e, id);

  if (!g) {
    return send(e, c, "Game not found.", [
      back("⬅️ Back", "ADMIN_GAMES")
    ]);
  }

  return send(e, c,
    "👑 MANAGE GAME\n\n" +
    `Name: ${g.name}\n` +
    `ID: ${id}\n` +
    `Status: ${g.active ? "Active" : "Disabled"}\n` +
    `Server ID: ${g.server_required ? "Required" : "Not required"}\n` +
    `Image: ${g.image_file_id ? "Added" : "Not added"}`,
    [
      [b("✏️ Edit Game Name", `ADMIN_G_NAME:${id}`)],
      [b(
        g.active ? "🔴 Disable Game" : "🟢 Enable Game",
        `ADMIN_G_ACTIVE:${id}:${g.active ? 0 : 1}`
      )],
      [b(
        `Server ID: ${g.server_required ? "ON" : "OFF"}`,
        `ADMIN_G_SERVER:${id}:${g.server_required ? 0 : 1}`
      )],
      [b("🖼 Upload / Change Image", `ADMIN_G_IMAGE:${id}`)],
      [
        b("👁 View Image", `ADMIN_G_PHOTO:${id}`),
        b("🗑 Remove Image", `ADMIN_G_REMOVE:${id}`)
      ],
      back("⬅️ Manage Games", "ADMIN_G_LIST:ALL:0"),
      back("🔙 Admin Panel", "ADMIN_HOME")
    ]
  );
}

async function adminGame(e, c, a) {
  if (a === "ADMIN_G_ADD") {
    return prompt(e, c,
      "KAVXY_GAME_ADD\n\n" +
      "Game name ကို Reply ပြန်ပို့ပါ။ (1-60 characters)"
    );
  }

  const [t, id, v] = a.split(":");

  if (t === "ADMIN_G_LIST") {
    return list(e, c, id, Number(v), true);
  }

  const g = await game(e, id);

  if (!g) return send(e, c, "Game not found.");

  switch (t) {
    case "ADMIN_G_VIEW":
      return manage(e, c, id);

    case "ADMIN_G_NAME":
      return prompt(e, c,
        `KAVXY_GAME_NAME:${id}\n\n` +
        "Game name အသစ် Reply ပြန်ပို့ပါ။"
      );

    case "ADMIN_G_IMAGE":
      return prompt(e, c,
        `KAVXY_GAME_IMAGE:${id}\n\n` +
        "Photo အဖြစ် Reply ပြန်ပို့ပါ။"
      );

    case "ADMIN_G_ACTIVE":
    case "ADMIN_G_SERVER":
      if (!["0", "1"].includes(v)) return;

      await q(e, `
        UPDATE games SET
        ${t === "ADMIN_G_ACTIVE" ? "active" : "server_required"}=?
        WHERE id=?
      `, Number(v), id).run();

      break;

    case "ADMIN_G_PHOTO":
      if (!g.image_file_id) {
        return send(e, c, "No game image.");
      }

      try {
        return await photo(
          e, c, g.image_file_id, g.name,
          [back("⬅️ Back", `ADMIN_G_VIEW:${id}`)]
        );
      } catch {
        return send(e, c, "Image unavailable.");
      }

    case "ADMIN_G_REMOVE":
      return send(e, c, "Remove image?", [[
        b("✅ Confirm", `ADMIN_G_REMOVEYES:${id}`),
        b("❌ Cancel", `ADMIN_G_VIEW:${id}`)
      ]]);

    case "ADMIN_G_REMOVEYES":
      await q(e,
        "UPDATE games SET image_file_id=NULL WHERE id=?",
        id
      ).run();

      break;

    default:
      return;
  }

  return manage(e, c, id);
}

// ADMIN INPUT

async function reply(e, m, updateId) {
  const r = m.reply_to_message;

  if (
    !r?.from?.is_bot ||
    String(r.from.id) !== String(e.BOT_TOKEN).split(":")[0] ||
    !r.text
  ) return;

  const [t, id] =
    r.text.split("\n")[0].trim().split(":");

  if (![
    "KAVXY_GAME_ADD",
    "KAVXY_GAME_NAME",
    "KAVXY_GAME_IMAGE"
  ].includes(t)) return;

  const c = m.chat.id;
  const n = String(m.text || "").trim();

  if (t === "KAVXY_GAME_IMAGE") {
    const p = m.photo?.at(-1);

    if (!p?.file_id || Number(p.file_size || 0) > 10000000) {
      return send(e, c, "Reply with a photo under 10 MB.");
    }

    if (!await game(e, id)) {
      return send(e, c, "Game not found.");
    }

    await q(e,
      "UPDATE games SET image_file_id=? WHERE id=?",
      p.file_id, id
    ).run();

    return manage(e, c, id);
  }

  if (
    !n || n.length > 60 ||
    /[\r\n]/.test(n) ||
    n.startsWith("/")
  ) {
    return send(e, c, "Invalid name. Use 1-60 characters.");
  }

  if (t === "KAVXY_GAME_ADD") {
    const key = `G${updateId}`;

    await q(e, `
      INSERT INTO games
      (id,name,server_required,active)
      VALUES(?,?,0,1)
      ON CONFLICT(id) DO NOTHING
    `, key, n).run();

    return manage(e, c, key);
  }

  if (!await game(e, id)) {
    return send(e, c, "Game not found.");
  }

  await q(e,
    "UPDATE games SET name=? WHERE id=?",
    n, id
  ).run();

  return manage(e, c, id);
}

// UPDATE HANDLER

async function handle(e, x) {
  const m = x.message;

  if (
    m?.chat?.type === "private" &&
    m.from &&
    String(m.chat.id) === String(m.from.id)
  ) {
    const c = m.chat.id;
    const u = m.from;

    const a = String(m.text || "")
      .trim().split(/\s+/)[0].split("@")[0];

    if (a === "/admin") {
      return admin(e, u.id) ?
        adminMenu(e, c) :
        send(e, c, "⛔ Access denied.");
    }

    if (["/start", "/account", "/settings"].includes(a)) {
      const s = await register(e, u);

      if (s.status !== "ACTIVE") {
        return send(e, c, "Account unavailable.");
      }

      if (a === "/account")
        return account(e, c, u.id);

      if (a === "/settings")
        return showSettings(e, c, u.id);

      return home(e, c, u);
    }

    if (admin(e, u.id))
      return reply(e, m, x.update_id);

    return;
  }

  const cb = x.callback_query;

  if (!cb) return;

  try {
    await tg(e, "answerCallbackQuery", {
      callback_query_id: cb.id
    });
  } catch {}

  if (
    cb.message?.chat?.type !== "private" ||
    !cb.from ||
    String(cb.message.chat.id) !== String(cb.from.id)
  ) return;

  const c = cb.message.chat.id;
  const u = cb.from;
  const a = cb.data || "";

  if (a.startsWith("ADMIN_")) {
    if (!admin(e, u.id))
      return send(e, c, "⛔ Access denied.");
  } else {
    const s = await register(e, u);

    if (s.status !== "ACTIVE")
      return send(e, c, "Account unavailable.");
  }

  if (a.startsWith("ADMIN_G_"))
    return adminGame(e, c, a);

  if (a.startsWith("S:"))
    return changeSettings(
      e, c, u.id, a, cb.message.message_id
    );

  if (a.startsWith("G:"))
    return details(e, c, u.id, a.slice(2));

  if (a.startsWith("GP:"))
    return list(e, c, "ACTIVE", Number(a.slice(3)));

  switch (a) {
    case "HOME":
      return home(e, c, u);

    case "ACCOUNT":
      return account(e, c, u.id);

    case "SETTINGS":
      return showSettings(e, c, u.id);

    case "GAMES":
      return list(e, c);

    case "ABOUT":
      return send(e, c,
        `Kavxy V6 ${VERSION}\nSimulation only.`,
        [back()]
      );

    case "ADMIN_HOME":
      return adminMenu(e, c);

    case "ADMIN_GAMES":
      return gameMenu(e, c);

    case "ADMIN_DB":
      await q(e, "SELECT 1").first();

      return send(e, c, "🗄 D1 Database: Connected", [
        back("Admin Panel", "ADMIN_HOME")
      ]);

    case "ADMIN_CUSTOMERS": {
      const s = await q(e, `
        SELECT COUNT(*) total,
        SUM(status='ACTIVE') active,
        SUM(role='RESELLER') resellers
        FROM customers
      `).first();

      return send(e, c,
        "👥 CUSTOMER STATISTICS\n\n" +
        `Total: ${s.total}\n` +
        `Active: ${s.active || 0}\n` +
        `Resellers: ${s.resellers || 0}`,
        [
          [b("🔄 Refresh", "ADMIN_CUSTOMERS")],
          back("Admin Panel", "ADMIN_HOME")
        ]
      );
    }
  }
}

// HEALTH CHECK

async function health(e) {
  let database = "Connection failed";
  let telegram = "Not configured";
  let customerSystem = "Not ready";
  let settingsSystem = "Not ready";
  let gameSystem = "Not ready";

  const configured = !!(
    e.BOT_TOKEN &&
    e.ADMIN_ID &&
    e.WEBHOOK_SECRET
  );

  try {
    await q(e, "SELECT 1").first();
    database = "Connected";

    await q(e, `
      SELECT user_id,first_name,username,
      role,status,created_at,updated_at
      FROM customers LIMIT 1
    `).first();

    customerSystem = "Ready";

    await q(e, `
      SELECT user_id,language,announcements,
      promotions,price_updates,order_updates,
      show_game_images,show_package_images
      FROM customer_settings LIMIT 1
    `).first();

    settingsSystem = "Ready";

    await q(e, `
      SELECT id,name,server_required,
      image_file_id,active,created_at
      FROM games LIMIT 1
    `).first();

    gameSystem = "Ready";

  } catch {
    console.error("Database schema check failed");
  }

  if (e.BOT_TOKEN) {
    try {
      telegram = (await tg(e, "getMe")).is_bot ?
        "Connected" : "Failed";
    } catch {
      telegram = "Connection failed";
    }
  }

  const success =
    configured &&
    database === "Connected" &&
    telegram === "Connected" &&
    [customerSystem, settingsSystem, gameSystem]
      .every(v => v === "Ready");

  return Response.json({
    success,
    project: "Kavxy V6",
    version: VERSION,
    platform: "Cloudflare Workers",
    database,
    configured,
    telegram,
    customerSystem,
    settingsSystem,
    gameSystem,
    mode: "DEMO"
  }, {
    status: success ? 200 : 503,
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

// CLOUDFLARE WORKER

export default {
  async fetch(r, e) {
    const p = new URL(r.url).pathname;

    if (p === "/health")
      return health(e);

    if (p === "/webhook") {
      if (r.method !== "POST") {
        return new Response(
          "Method Not Allowed",
          { status: 405 }
        );
      }

      if (
        !e.WEBHOOK_SECRET ||
        r.headers.get(
          "X-Telegram-Bot-Api-Secret-Token"
        ) !== e.WEBHOOK_SECRET
      ) {
        return new Response(
          "Forbidden",
          { status: 403 }
        );
      }

      try {
        await handle(e, await r.json());

        return new Response("OK");

      } catch {
        console.error("Webhook processing failed");

        return new Response(
          "Processing failed",
          { status: 500 }
        );
      }
    }

    return e.ASSETS ?
      e.ASSETS.fetch(r) :
      new Response("Kavxy V6 Cloudflare Online");
  }
};
