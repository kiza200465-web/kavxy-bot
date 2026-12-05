// KAVXY V6.2.12 - DEMO ONLY
// PART 1 - CUSTOMER AND VALIDATION

import { localizeTelegram } from "./language.js";
const VERSION = "6.2.12";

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

const back = (text = "🏠 Main Menu", id = "HOME") =>
  [b(text, id)];

const money = n =>
  Number(n).toLocaleString("en-US") + " Ks";

const state = v =>
  Number(v) === 1 ? "🟢 ON" : "🔴 OFF";

const admin = (e, u) =>
  !!e.ADMIN_ID &&
  String(u) === String(e.ADMIN_ID);

function q(e, sql, ...values) {
  const stmt = e.DB.prepare(sql);
  return values.length ? stmt.bind(...values) : stmt;
}

// TELEGRAM API

async function tg(e, method, data = {}) {
  data = await localizeTelegram(e, method, data);
  if (e.NAV_TELEGRAM) return e.NAV_TELEGRAM(method, data);
  
  const r = await fetch(
    `https://api.telegram.org/bot${e.BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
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

async function display(e, c, image, text, k) {
  if (image) {
    try {
      return await photo(e, c, image, text, k);
    } catch {}
  }

  return send(e, c, text, k);
}

// CUSTOMER DATABASE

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

// CUSTOMER HOME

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

  if (!a)
    return send(e, c, "Account not found.");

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

// CUSTOMER SETTINGS

async function showSettings(e, c, u, mid) {
  const s = await settings(e, u);

  let text =
    "⚙️ CUSTOMER SETTINGS\n\n" +
    `🌐 Language: ${s.language === "en" ? "English" : "မြန်မာ"}\n\n`;

  const k = [
    [b("🌐 Language", "S:LANG")]
  ];

  for (const [f, label] of Object.entries(fields)) {
    text += `${label}: ${state(s[f])}\n`;

    k.push([
      b(
        `${label}: ${state(s[f])}`,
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

  if (
    p[1] === "LANG" &&
    ["my", "en"].includes(p[2])
  ) {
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

  } else return;

  return showSettings(e, c, u, mid);
}

// GAME AND PACKAGE DATABASE

const game = (e, id) =>
  q(e, "SELECT * FROM games WHERE id=?", id).first();

const pack = (e, id) =>
  q(e, "SELECT * FROM packages WHERE id=?", id).first();

function validPage(p) {
  return Number.isInteger(p) &&
    p >= 0 && p <= 1000;
}

function validName(n) {
  return typeof n === "string" &&
    n.length > 0 &&
    n.length <= 60 &&
    !/[\r\n]/.test(n) &&
    !n.startsWith("/");
}

function validPrice(n, zero = false) {
  return Number.isSafeInteger(n) &&
    n >= (zero ? 0 : 1) &&
    n <= 100000000;
}

function readPrice(s) {
  if (!/^\d+$/.test(s || ""))
    return NaN;

  return Number(s);
}

function nav(k, r, page, prefix) {
  const row = [];

  if (page > 0)
    row.push(b("⬅️ Previous", prefix + (page - 1)));

  if (r.length > 15)
    row.push(b("Next ➡️", prefix + (page + 1)));

  if (row.length) k.push(row);
}

// CUSTOMER GAME LIST

async function gameList(
  e, c, filter = "ACTIVE", page = 0,
  mode = "CUSTOMER"
) {
  if (
    !validPage(page) ||
    !["ALL", "ACTIVE", "DISABLED"].includes(filter)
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

  const action =
    mode === "ADMIN" ? "ADMIN_G_VIEW" :
    mode === "PACKAGE" ? "ADMIN_P_LIST" : "G";

  const k = r.slice(0, 15).map(g => [
    b(
      `${mode === "CUSTOMER" ? "🎮" : g.active ? "🟢" : "🔴"} ${g.name}`,
      action + ":" + g.id +
      (mode === "PACKAGE" ? ":0" : "")
    )
  ]);

  const prefix =
    mode === "ADMIN" ? `ADMIN_G_LIST:${filter}:` :
    mode === "PACKAGE" ? "ADMIN_P_GAMES:" : "GP:";

  nav(k, r, page, prefix);

  k.push(
    mode === "ADMIN" ?
      back("⬅️ Game Management", "ADMIN_GAMES") :
    mode === "PACKAGE" ?
      back("👑 Admin Panel", "ADMIN_HOME") :
      back()
  );

  return send(e, c,
    r.length ?
      "🎮 Select a game." :
      "No games found.",
    k
  );
}

async function gameDetails(e, c, u, id) {
  const g = await game(e, id);

  if (!g || Number(g.active) !== 1) {
    return send(e, c, "Game unavailable.", [
      back("⬅️ Games", "GAMES")
    ]);
  }

  const s = await settings(e, u);

  return display(e, c,
    Number(s.show_game_images) === 1 ?
      g.image_file_id : null,
    `🎮 ${g.name}\n\n` +
    `Server ID: ${g.server_required ? "Required" : "Not required"}\n\n` +
    "🧪 Demo Mode",
    [
      [b("💎 View Packages", `PL:${id}:0`)],
      back("⬅️ Games", "GAMES"),
      back()
    ]
  );
}

// CUSTOMER PACKAGE LIST

async function packageList(
  e, c, gid, page = 0, isAdmin = false
) {
  if (!validPage(page)) return;

  const g = await game(e, gid);

  if (
    !g ||
    (!isAdmin && Number(g.active) !== 1)
  ) {
    return send(e, c, "Game unavailable.");
  }

  const where = isAdmin ? "" : "AND active=1";

  const { results: r } = await q(e, `
    SELECT * FROM packages
    WHERE game_id=? ${where}
    ORDER BY customer_price,name,id
    LIMIT 16 OFFSET ?
  `, gid, page * 15).all();

  const k = r.slice(0, 15).map(p => [
    b(
      `${isAdmin ? (p.active ? "🟢" : "🔴") : "💎"} ${p.name} — ${money(p.customer_price)}`,
      `${isAdmin ? "ADMIN_P_VIEW" : "P"}:${p.id}`
    )
  ]);

  nav(k, r, page,
    `${isAdmin ? "ADMIN_P_LIST" : "PL"}:${gid}:`
  );

  if (isAdmin) {
    k.push(
      [b("➕ Add New Package", `ADMIN_P_ADD:${gid}`)],
      back("⬅️ Select Game", "ADMIN_PACKAGES"),
      back("👑 Admin Panel", "ADMIN_HOME")
    );
  } else {
    k.push(
      back("⬅️ Back to Game", `G:${gid}`),
      back()
    );
  }

  return send(e, c,
    `🎮 ${g.name}\n\n` +
    (r.length ?
      "💎 Select Package" :
      "No packages available."),
    k
  );
}

async function validationPackage(e, id) {
  const p = await pack(e, id);

  if (!p || Number(p.active) !== 1)
    return null;

  const g = await game(e, p.game_id);

  if (!g || Number(g.active) !== 1)
    return null;

  return { p, g };
}

async function packageDetails(e, c, u, id) {
  const item = await validationPackage(e, id);

  if (!item) {
    return send(e, c, "Package unavailable.", [
      back("⬅️ Games", "GAMES")
    ]);
  }

  const { p, g } = item;
  const s = await settings(e, u);

  return display(e, c,
    Number(s.show_package_images) === 1 ?
      p.image_file_id : null,
    `🎮 ${g.name}\n\n` +
    `💎 Package: ${p.name}\n` +
    `💰 Demo Price: ${money(p.customer_price)}\n\n` +
    "Enter a demo game account to continue.\n" +
    "🧪 No real payment required.",
    [
      [b("🆔 Enter Game ID", `V:${p.id}`)],
      back("⬅️ Packages", `PL:${g.id}:0`),
      back()
    ]
  );
}

// ========================================
// GAME ACCOUNT VALIDATION
// ========================================

function normalizeDigits(input) {
  return String(input || "")
    .replace(/[၀-၉]/g, digit =>
      String(digit.charCodeAt(0) - 0x1040)
    )
    .trim();
}

function parseGameAccount(input, serverRequired) {
  const text = normalizeDigits(input);

  if (!text || text.length > 80) {
    return {
      ok: false,
      status: "INVALID_INPUT"
    };
  }

  let match;

  if (serverRequired) {
    match =
      text.match(
        /^(\d{5,20})[ \t]*\([ \t]*(\d{1,10})[ \t]*\)$/
      ) ||
      text.match(
        /^(\d{5,20})[ \t,\/-]+(\d{1,10})$/
      );

    if (!match) {
      return {
        ok: false,
        status: "INVALID_INPUT"
      };
    }

    return {
      ok: true,
      userId: match[1],
      serverId: match[2],
      status: "FORMAT_VALID",
      verificationStatus: "UNVERIFIED"
    };
  }

  match = text.match(/^(\d{5,20})$/);

  if (!match) {
    return {
      ok: false,
      status: "INVALID_INPUT"
    };
  }

  return {
    ok: true,
    userId: match[1],
    serverId: null,
    status: "FORMAT_VALID",
    verificationStatus: "UNVERIFIED"
  };
}

// ACCOUNT INPUT MENU

async function showGameAccountInput(e, c, id) {
  const item = await validationPackage(e, id);

  if (!item) {
    return send(e, c, "Package unavailable.", [
      back("⬅️ Games", "GAMES")
    ]);
  }

  const { p, g } = item;

  const required = Number(g.server_required) === 1;

  const text =
    `KAVXY_VALIDATE:${p.id}\n\n` +
    "🆔 GAME ACCOUNT INPUT\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `🎮 Game: ${g.name}\n` +
    `💎 Package: ${p.name}\n\n` +
    (required ?
      "Demo User ID နှင့် Server ID ထည့်ပါ။\n\n" +
      "Example: 123456789 (1234)" :
      "Demo User ID ထည့်ပါ။\n\n" +
      "Example: 123456789") +
    "\n\nမြန်မာဂဏန်းများလည်း အသုံးပြုနိုင်ပါတယ်။\n" +
    "ဒီ Message ကို Reply ပြန်ပို့ပါ။\n\n" +
    "🧪 Use sample IDs only.\n" +
    "Never send passwords or OTP codes.";

  return prompt(e, c, text);
}

// ACCOUNT PREVIEW

async function showValidationPreview(e, c, id, result) {
  const item = await validationPackage(e, id);

  if (!item) {
    return send(e, c, "Package unavailable.", [
      back("⬅️ Games", "GAMES")
    ]);
  }

  const { p, g } = item;

  const required = Number(g.server_required) === 1;

  const raw = result.serverId ?
    `${result.userId} (${result.serverId})` :
    result.userId;

  const checked = parseGameAccount(raw, required);

  if (!checked.ok) {
    return showGameAccountInput(e, c, id);
  }

  const action =
    `VC:${p.id}:${checked.userId}:${checked.serverId || "-"}`;

  if (new TextEncoder().encode(action).length > 64) {
    return send(e, c,
      "Input unavailable. Please select another package.",
      [back()]
    );
  }

  const text =
    "🔍 ACCOUNT VALIDATION\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `🎮 Game: ${g.name}\n` +
    `💎 Package: ${p.name}\n` +
    `🆔 User ID: ${checked.userId}\n` +
    `🌐 Server ID: ${checked.serverId || "Not required"}\n` +
    `💰 Demo Price: ${money(p.customer_price)}\n\n` +
    "✅ ID Format: VALID\n" +
    "⚠️ Game Account: UNVERIFIED\n" +
    "Nickname: Not checked\n" +
    "Region: Not checked\n\n" +
    "Official account lookup is unavailable.\n" +
    "🧪 Demo Validation Only";

  return send(e, c, text, [
    [b("✅ Confirm Account", action)],
    [b("✏️ Change ID", `V:${id}`)],
    back("❌ Cancel", `P:${id}`)
  ]);
}

// ACCOUNT INPUT REPLY HANDLER

async function handleGameAccountReply(e, m) {
  if (
    m?.chat?.type !== "private" ||
    !m.from ||
    String(m.chat.id) !== String(m.from.id)
  ) return false;

  const r = m.reply_to_message;

  if (
    !r?.from?.is_bot ||
    !r.text ||
    String(r.from.id) !==
      String(e.BOT_TOKEN).split(":")[0]
  ) return false;

  const marker = r.text.split("\n")[0].trim();

  if (!marker.startsWith("KAVXY_VALIDATE:"))
    return false;

  const c = m.chat.id;

  const id = marker.slice("KAVXY_VALIDATE:".length);

  const user = await register(e, m.from);

  if (user.status !== "ACTIVE") {
    await send(e, c, "Account unavailable.");
    return true;
  }

  if (
    !r.date ||
    Date.now() / 1000 - r.date > 900
  ) {
    await send(e, c,
      "Input expired. Please enter the ID again.",
      [
        [b("🆔 Enter Again", `V:${id}`)],
        back()
      ]
    );

    return true;
  }

  const item = await validationPackage(e, id);

  if (!item) {
    await send(e, c,
      "Package unavailable.",
      [back("⬅️ Games", "GAMES")]
    );

    return true;
  }

  const required =
    Number(item.g.server_required) === 1;

  const result =
    parseGameAccount(m.text, required);

  if (!result.ok) {
    await send(e, c,
      "❌ INVALID ID FORMAT\n\n" +
      (required ?
        "Example: 123456789 (1234)" :
        "Example: 123456789") +
      "\n\nDemo ID ကို မှန်ကန်စွာ ပြန်ထည့်ပါ။",
      [
        [b("🔄 Try Again", `V:${id}`)],
        back("❌ Cancel", `P:${id}`)
      ]
    );

    return true;
  }

  await showValidationPreview(e, c, id, result);

  return true;
}

// CONFIRM DEMO ACCOUNT

async function confirmDemoAccount(e, c, action) {
  const parts = action.split(":");

  if (parts.length !== 4)
    return;

  const [, id, uid, sid] = parts;

  const item = await validationPackage(e, id);

  if (!item) {
    return send(e, c,
      "Package unavailable.",
      [back("⬅️ Games", "GAMES")]
    );
  }

  const required =
    Number(item.g.server_required) === 1;

  const raw = sid === "-" ?
    uid : `${uid} (${sid})`;

  const result =
    parseGameAccount(raw, required);

  if (!result.ok) {
    return showGameAccountInput(e, c, id);
  }

  return send(e, c,
    "✅ DEMO ACCOUNT INPUT CONFIRMED\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `🎮 Game: ${item.g.name}\n` +
    `💎 Package: ${item.p.name}\n` +
    `🆔 User ID: ${result.userId}\n` +
    `🌐 Server ID: ${result.serverId || "-"}\n\n` +
    `💰 Current Demo Price: ${money(item.p.customer_price)}\n\n` +
    "Format Status: VALID\n" +
    "Verification: UNVERIFIED\n\n" +
    "🧪 No order or payment created.\n" +
    "Order integration coming in V6.2.13.",
    [
      [b("✏️ Change ID", `V:${id}`)],
      back("⬅️ Package", `P:${id}`),
      back()
    ]
  );
}

// PART 2 - ADMIN AND WORKER

async function adminMenu(e, c) {
  return send(e, c,
    "👑 KAVXY V6 ADMIN PANEL\n\n" +
    `Version: ${VERSION}\n` +
    "☁️ Cloudflare Workers\n" +
    "🗄 D1 Database\n" +
    "🧪 Demo Mode",
    [
      [b("🎮 Game Management", "ADMIN_GAMES")],
      [b("💎 Package Management", "ADMIN_PACKAGES")],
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
      back("👑 Admin Panel", "ADMIN_HOME")
    ]
  );
}

async function manageGame(e, c, id) {
  const g = await game(e, id);

  if (!g)
    return send(e, c, "Game not found.");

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
      [b("💎 Manage Packages", `ADMIN_P_LIST:${id}:0`)],
      [b("🖼 Upload / Change Image", `ADMIN_G_IMAGE:${id}`)],
      [
        b("👁 View Image", `ADMIN_G_PHOTO:${id}`),
        b("🗑 Remove Image", `ADMIN_G_REMOVE:${id}`)
      ],
      back("⬅️ Manage Games", "ADMIN_G_LIST:ALL:0"),
      back("👑 Admin Panel", "ADMIN_HOME")
    ]
  );
}

async function managePackage(e, c, id) {
  const p = await pack(e, id);

  if (!p)
    return send(e, c, "Package not found.");

  const g = await game(e, p.game_id);

  return send(e, c,
    "👑 MANAGE PACKAGE\n\n" +
    `🎮 Game: ${g?.name || "-"}\n` +
    `💎 Name: ${p.name}\n` +
    `ID: ${p.id}\n\n` +
    `Customer Price: ${money(p.customer_price)}\n` +
    `Reseller Price: ${p.reseller_price == null ? "Not set" : money(p.reseller_price)}\n` +
    `Cost Price: ${p.cost_price == null ? "Not set" : money(p.cost_price)}\n\n` +
    `Status: ${p.active ? "🟢 Active" : "🔴 Disabled"}\n` +
    `Image: ${p.image_file_id ? "Added" : "Not added"}\n\n` +
    "🧪 Demo Prices",
    [
      [b("✏️ Edit Package Name", `ADMIN_P_NAME:${id}`)],
      [b("💰 Edit Prices", `ADMIN_P_PRICE:${id}`)],
      [b(
        p.active ? "🔴 Disable Package" : "🟢 Enable Package",
        `ADMIN_P_ACTIVE:${id}:${p.active ? 0 : 1}`
      )],
      [b("🖼 Upload / Change Image", `ADMIN_P_IMAGE:${id}`)],
      [
        b("👁 View Image", `ADMIN_P_PHOTO:${id}`),
        b("🗑 Remove Image", `ADMIN_P_REMOVE:${id}`)
      ],
      back("⬅️ Packages", `ADMIN_P_LIST:${p.game_id}:0`),
      back("👑 Admin Panel", "ADMIN_HOME")
    ]
  );
}

// ADMIN CATALOG ACTIONS

async function adminCatalog(e, c, a) {
  if (!admin(e, c))
    return send(e, c, "⛔ Access denied.");

  const [t, id, v] = a.split(":");

  if (a === "ADMIN_G_ADD") {
    return prompt(e, c,
      "KAVXY_GAME_ADD\n\n" +
      "Game name ကို Reply ပြန်ပို့ပါ။"
    );
  }

  if (t === "ADMIN_G_LIST") {
    return gameList(e, c, id, Number(v), "ADMIN");
  }

  if (t === "ADMIN_P_GAMES") {
    return gameList(e, c, "ALL", Number(id), "PACKAGE");
  }

  if (t === "ADMIN_P_LIST") {
    return packageList(e, c, id, Number(v), true);
  }

  if (t === "ADMIN_P_ADD") {
    const g = await game(e, id);

    if (!g)
      return send(e, c, "Game not found.");

    return prompt(e, c,
      `KAVXY_PACKAGE_ADD:${id}\n\n` +
      `🎮 ${g.name}\n\n` +
      "Package Name | Customer Price\n\n" +
      "Example:\n86 Diamonds | 5000"
    );
  }

  const isGame = t.startsWith("ADMIN_G_");
  const table = isGame ? "games" : "packages";

  const marker = isGame ?
    "KAVXY_GAME" : "KAVXY_PACKAGE";

  const item = isGame ?
    await game(e, id) : await pack(e, id);

  const manage = isGame ?
    manageGame : managePackage;

  const prefix = isGame ?
    "ADMIN_G" : "ADMIN_P";

  if (!item)
    return send(e, c, "Item not found.");

  const action = t.slice(prefix.length + 1);

  switch (action) {
    case "VIEW":
      return manage(e, c, id);

    case "NAME":
      return prompt(e, c,
        `${marker}_NAME:${id}\n\n` +
        `Current: ${item.name}\n\n` +
        "Name အသစ် Reply ပြန်ပို့ပါ။"
      );

    case "PRICE":
      if (isGame) return;

      return prompt(e, c,
        `KAVXY_PACKAGE_PRICE:${id}\n\n` +
        "Customer | Reseller | Cost\n\n" +
        "Example:\n5000 | 4500 | 4000\n\n" +
        "Optional price မသတ်မှတ်လိုပါက - ထည့်ပါ။"
      );

    case "ACTIVE":
      if (!["0", "1"].includes(v)) return;

      await q(e,
        `UPDATE ${table} SET active=? WHERE id=?`,
        Number(v), id
      ).run();

      break;

    case "SERVER":
      if (
        !isGame ||
        !["0", "1"].includes(v)
      ) return;

      await q(e,
        "UPDATE games SET server_required=? WHERE id=?",
        Number(v), id
      ).run();

      break;

    case "IMAGE":
      return prompt(e, c,
        `${marker}_IMAGE:${id}\n\n` +
        `🖼 ${item.name}\n\n` +
        "Photo အဖြစ် Reply ပြန်ပို့ပါ။"
      );

    case "PHOTO":
      if (!item.image_file_id) {
        return send(e, c, "No image.");
      }

      try {
        return await photo(
          e, c, item.image_file_id, item.name,
          [back("⬅️ Back", `${prefix}_VIEW:${id}`)]
        );
      } catch {
        return send(e, c, "Image unavailable.");
      }

    case "REMOVE":
      return send(e, c, "Remove image?", [[
        b("✅ Confirm", `${prefix}_REMOVEYES:${id}`),
        b("❌ Cancel", `${prefix}_VIEW:${id}`)
      ]]);

    case "REMOVEYES":
      await q(e,
        `UPDATE ${table} SET image_file_id=NULL WHERE id=?`,
        id
      ).run();

      break;

    default:
      return;
  }

  return manage(e, c, id);
}

// ADMIN REPLY INPUT

async function reply(e, m, updateId) {
  if (!admin(e, m.from.id)) return;

  const r = m.reply_to_message;

  if (
    !r?.from?.is_bot ||
    String(r.from.id) !==
      String(e.BOT_TOKEN).split(":")[0] ||
    !r.text
  ) return;

  const [t, id] =
    r.text.split("\n")[0].trim().split(":");

  const c = m.chat.id;
  const n = String(m.text || "").trim();

  const allowed = [
    "KAVXY_GAME_ADD",
    "KAVXY_GAME_NAME",
    "KAVXY_GAME_IMAGE",
    "KAVXY_PACKAGE_ADD",
    "KAVXY_PACKAGE_NAME",
    "KAVXY_PACKAGE_PRICE",
    "KAVXY_PACKAGE_IMAGE"
  ];

  if (!allowed.includes(t)) return;

  if (
    !r.date ||
    Date.now() / 1000 - r.date > 900
  ) {
    return send(e, c,
      "Input expired. Open the admin menu again."
    );
  }

  if (t === "KAVXY_GAME_ADD") {
    if (!validName(n)) {
      return send(e, c,
        "Invalid name. Use 1-60 characters."
      );
    }

    const key = `G${updateId}`;

    await q(e, `
      INSERT INTO games
      (id,name,server_required,active)
      VALUES(?,?,0,1)
      ON CONFLICT(id) DO NOTHING
    `, key, n).run();

    return manageGame(e, c, key);
  }

  if (t === "KAVXY_PACKAGE_ADD") {
    const g = await game(e, id);

    if (!g)
      return send(e, c, "Game not found.");

    const parts = n.split("|").map(v => v.trim());
    const name = parts[0];
    const price = readPrice(parts[1]);

    if (
      parts.length !== 2 ||
      !validName(name) ||
      !validPrice(price)
    ) {
      return send(e, c,
        "Invalid format.\nExample: 86 Diamonds | 5000"
      );
    }

    const key = `P${updateId}`;

    await q(e, `
      INSERT INTO packages
      (id,game_id,name,customer_price,active)
      VALUES(?,?,?,?,1)
      ON CONFLICT(id) DO NOTHING
    `, key, id, name, price).run();

    return managePackage(e, c, key);
  }

  const isGame = t.startsWith("KAVXY_GAME_");
  const table = isGame ? "games" : "packages";

  const manage = isGame ?
    manageGame : managePackage;

  const item = isGame ?
    await game(e, id) : await pack(e, id);

  if (!item)
    return send(e, c, "Item not found.");

  if (t.endsWith("_NAME")) {
    if (!validName(n)) {
      return send(e, c,
        "Invalid name. Use 1-60 characters."
      );
    }

    await q(e,
      `UPDATE ${table} SET name=? WHERE id=?`,
      n, id
    ).run();

  } else if (t.endsWith("_IMAGE")) {
    const p = m.photo?.at(-1);

    if (
      !p?.file_id ||
      Number(p.file_size || 0) > 10000000
    ) {
      return send(e, c,
        "Reply with a photo under 10 MB."
      );
    }

    await q(e,
      `UPDATE ${table} SET image_file_id=? WHERE id=?`,
      p.file_id, id
    ).run();

  } else if (t === "KAVXY_PACKAGE_PRICE") {
    const parts = n.split("|").map(v => v.trim());

    if (parts.length !== 3) {
      return send(e, c,
        "Use: Customer | Reseller | Cost"
      );
    }

    const cp = readPrice(parts[0]);

    const rp = parts[1] === "-" ?
      null : readPrice(parts[1]);

    const cost = parts[2] === "-" ?
      null : readPrice(parts[2]);

    if (
      !validPrice(cp) ||
      (rp !== null && !validPrice(rp)) ||
      (cost !== null && !validPrice(cost, true)) ||
      (rp !== null && rp > cp) ||
      (cost !== null && cost > cp) ||
      (rp !== null && cost !== null && cost > rp)
    ) {
      return send(e, c,
        "Invalid prices.\n\n" +
        "Cost <= Reseller <= Customer"
      );
    }

    await q(e, `
      UPDATE packages SET
      customer_price=?,
      reseller_price=?,
      cost_price=?
      WHERE id=?
    `, cp, rp, cost, id).run();
  }

  return manage(e, c, id);
}

// ========================================
// TELEGRAM UPDATE HANDLER
// ========================================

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
      .trim()
      .split(/\s+/)[0]
      .split("@")[0];

    if (a === "/admin") {
      return admin(e, u.id) ?
        adminMenu(e, c) :
        send(e, c, "⛔ Access denied.");
    }

    if (
      ["/start", "/account", "/settings"].includes(a)
    ) {
      const s = await register(e, u);

      if (s.status !== "ACTIVE") {
        return send(e, c,
          "Account unavailable."
        );
      }

      if (a === "/account")
        return account(e, c, u.id);

      if (a === "/settings")
        return showSettings(e, c, u.id);

      return home(e, c, u);
    }

    // GAME ACCOUNT INPUT

    const handled =
      await handleGameAccountReply(e, m);

    if (handled) return;

    // ADMIN INPUT

    if (admin(e, u.id)) {
      return reply(e, m, x.update_id);
    }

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
    String(cb.message.chat.id) !==
      String(cb.from.id)
  ) return;

  const c = cb.message.chat.id;
  const u = cb.from;
  const a = cb.data || "";

  // AUTHORIZATION

  if (a.startsWith("ADMIN_")) {
    if (!admin(e, u.id)) {
      return send(e, c,
        "⛔ Access denied."
      );
    }
  } else {
    const s = await register(e, u);

    if (s.status !== "ACTIVE") {
      return send(e, c,
        "Account unavailable."
      );
    }
  }

  // ADMIN ACTIONS

  if (
    a.startsWith("ADMIN_G_") ||
    a.startsWith("ADMIN_P_")
  ) {
    return adminCatalog(e, c, a);
  }

  // SETTINGS ACTIONS

  if (a.startsWith("S:")) {
    return changeSettings(
      e, c, u.id,
      a, cb.message.message_id
    );
  }

  // GAME ACCOUNT VALIDATION

  if (a.startsWith("VC:")) {
    return confirmDemoAccount(e, c, a);
  }

  if (a.startsWith("V:")) {
    return showGameAccountInput(
      e, c, a.slice(2)
    );
  }

  // GAME CATALOG

  if (a.startsWith("G:")) {
    return gameDetails(
      e, c, u.id, a.slice(2)
    );
  }

  if (a.startsWith("GP:")) {
    return gameList(
      e, c, "ACTIVE",
      Number(a.slice(3))
    );
  }

  // PACKAGE CATALOG

  if (a.startsWith("PL:")) {
    const [, gid, page] = a.split(":");

    return packageList(
      e, c, gid, Number(page)
    );
  }

  if (a.startsWith("P:")) {
    return packageDetails(
      e, c, u.id, a.slice(2)
    );
  }

  switch (a) {
    case "HOME":
      return home(e, c, u);

    case "ACCOUNT":
      return account(e, c, u.id);

    case "SETTINGS":
      return showSettings(e, c, u.id);

    case "GAMES":
      return gameList(e, c);

    case "ABOUT":
      return send(e, c,
        `Kavxy V6 ${VERSION}\n` +
        "Simulation only.\n" +
        "No real payments or game top ups.",
        [back()]
      );

    case "ADMIN_HOME":
      return adminMenu(e, c);

    case "ADMIN_GAMES":
      return gameMenu(e, c);

    case "ADMIN_PACKAGES":
      return gameList(
        e, c, "ALL", 0, "PACKAGE"
      );

    case "ADMIN_DB":
      await q(e, "SELECT 1").first();

      return send(e, c,
        "🗄 D1 Database: Connected",
        [
          back("👑 Admin Panel", "ADMIN_HOME")
        ]
      );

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
          back("👑 Admin Panel", "ADMIN_HOME")
        ]
      );
    }

    default:
      return;
  }
}

// ========================================
// VALIDATION SELF TEST
// ========================================

function validationSelfTest() {
  try {
    const tests = [
      ["123456789 (1234)", true, true],
      ["123456789 1234", true, true],
      ["123456789/1234", true, true],
      ["123456789-1234", true, true],
      ["၁၂၃၄၅၆၇၈၉ (၁၂၃၄)", true, true],
      ["123456789", false, true],
      ["123456789", true, false],
      ["abc", false, false],
      ["123456789 (abc)", true, false],
      ["", true, false]
    ];

    const passed = tests.every(
      ([input, required, expected]) =>
        parseGameAccount(input, required).ok === expected
    );

    const normalized = parseGameAccount(
      "၁၂၃၄၅၆၇၈၉ (၁၂၃၄)", true
    );

    return passed &&
      normalized.userId === "123456789" &&
      normalized.serverId === "1234" &&
      normalized.verificationStatus === "UNVERIFIED";

  } catch {
    return false;
  }
}

// ========================================
// SYSTEM HEALTH CHECK
// ========================================

async function health(e) {
  let database = "Connection failed";
  let telegram = "Not configured";
  let customerSystem = "Not ready";
  let settingsSystem = "Not ready";
  let gameSystem = "Not ready";
  let packageSystem = "Not ready";

  const validationSystem =
    validationSelfTest() ?
      "Ready" : "Failed";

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

    await q(e, `
      SELECT id,game_id,name,
      customer_price,reseller_price,cost_price,
      image_file_id,active,created_at
      FROM packages LIMIT 1
    `).first();

    packageSystem = "Ready";

  } catch {
    console.error("Database schema check failed");
  }

  if (e.BOT_TOKEN) {
    try {
      telegram =
        (await tg(e, "getMe")).is_bot ?
          "Connected" : "Failed";

    } catch {
      telegram = "Connection failed";
    }
  }

  const success =
    configured &&
    database === "Connected" &&
    telegram === "Connected" &&
    [
      customerSystem,
      settingsSystem,
      gameSystem,
      packageSystem,
      validationSystem
    ].every(v => v === "Ready");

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
    packageSystem,
    validationSystem,
    validationMode: "FORMAT_ONLY",
    officialGameAPI: "NOT_CONFIGURED",
    mode: "DEMO"
  }, {
    status: success ? 200 : 503,
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

// ========================================
// CLOUDFLARE WORKER
// ========================================

export default {
  async fetch(r, e) {
    const p = new URL(r.url).pathname;

    if (p === "/health") {
      return health(e);
    }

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
        const update = await r.json();

        await handle(e, update);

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
      new Response(
        "Kavxy V6 Cloudflare Online"
      );
  }
};
