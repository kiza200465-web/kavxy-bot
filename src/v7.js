// KAVXY V7.1.0
// PART 1 - CUSTOMER SYSTEM

import { handleReceipt } from "./receipt.js";

const VERSION = "7.1.0";

const b = (text, callback_data) => ({
  text, callback_data
});

const back = () => [
  b("🏠 ပင်မစာမျက်နှာ", "V7:HOME")
];

const isAdmin = (e, id) =>
  !!e.ADMIN_ID &&
  String(e.ADMIN_ID) === String(id);

function q(e, sql, ...v) {
  const s = e.DB.prepare(sql);
  return v.length ? s.bind(...v) : s;
}

async function tg(e, method, data = {}) {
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

  if (!r.ok || !j.ok) {
    const error = new Error(
      j.description || "Telegram API failed"
    );

    error.code = j.error_code || r.status;
    throw error;
  }

  return j.result;
}

async function menu(e, c, text, k, mid) {
  if (mid) {
    try {
      return await tg(e, "editMessageText", {
        chat_id: c,
        message_id: mid,
        text,
        reply_markup: {
          inline_keyboard: k
        }
      });
    } catch (err) {
      if (
        /message is not modified/i.test(err.message)
      ) return;

      if (err.code !== 400) throw err;
    }
  }

  return tg(e, "sendMessage", {
    chat_id: c,
    text,
    reply_markup: {
      inline_keyboard: k
    }
  });
}

const STATUS = {
  REQUESTED: "စစ်ဆေးနေဆဲ",
  ACCEPTED: "တောင်းဆိုမှု လက်ခံပြီး",
  DECLINED: "ငြင်းပယ်ထားသည်"
};

// CUSTOMER HOME

async function home(e, c, mid) {
  return menu(e, c,
    "🎮 KAVXY GAME SHOP\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    "မင်္ဂလာပါ။ ကြိုဆိုပါတယ်။\n\n" +
    "သင်လိုအပ်သော ဝန်ဆောင်မှုကို ရွေးချယ်ပါ။",
    [
      [
        b("🎮 ဂိမ်းများ", "V7:GAMES")
      ],
      [
        b("📦 ကျွန်ုပ်၏အော်ဒါများ", "V7:ORDERS")
      ],
      [
        b("🧾 ပြေစာမှတ်တမ်း", "R7:LIST")
      ],
      [
        b("💳 ငွေပေးချေမှု", "V7:PAYMENT")
      ],
      [
        b("ℹ️ အကြောင်းအရာ", "V7:ABOUT")
      ]
    ],
    mid
  );
}

// GAME LIST

async function games(e, c, mid) {
  const { results } = await q(e, `
    SELECT id,name
    FROM games
    WHERE active=1
    ORDER BY name
    LIMIT 30
  `).all();

  const k = results.map(g => [
    b("🎮 " + g.name, "V7:G:" + g.id)
  ]);

  k.push(back());

  return menu(e, c,
    "🎮 ဂိမ်းရွေးချယ်ပါ။",
    k, mid
  );
}

// PACKAGE LIST

async function packages(e, c, gid, mid) {
  const { results } = await q(e, `
    SELECT p.id,p.name
    FROM packages p
    JOIN games g ON g.id=p.game_id
    WHERE p.game_id=?
    AND p.active=1
    AND g.active=1
    ORDER BY p.name
    LIMIT 30
  `, gid).all();

  const k = results.map(p => [
    b("💎 " + p.name, "V7:P:" + p.id)
  ]);

  k.push(
    [b("⬅️ ဂိမ်းများ", "V7:GAMES")],
    back()
  );

  return menu(e, c,
    results.length ?
      "💎 ပက်ကေ့ချ်ရွေးချယ်ပါ။" :
      "ပက်ကေ့ချ်မရှိသေးပါ။",
    k, mid
  );
}

async function getPackage(e, id) {
  return q(e, `
    SELECT p.id,p.name,
      g.name AS game_name
    FROM packages p
    JOIN games g ON g.id=p.game_id
    WHERE p.id=?
    AND p.active=1
    AND g.active=1
  `, id).first();
}

// PACKAGE DETAILS

async function packageView(e,c,id,mid) {
  const p = await getPackage(e,id);

  if (!p) {
    return menu(e,c,
      "ပက်ကေ့ချ် မရရှိနိုင်ပါ။",
      [back()],mid
    );
  }

  const nonce = crypto.randomUUID()
    .replace(/-/g,"")
    .slice(0,16);

  const action = `V7:REQ:${id}:${nonce}`;

  if (
    new TextEncoder().encode(action).length > 64
  ) {
    return menu(e,c,
      "ပက်ကေ့ချ် မရရှိနိုင်ပါ။",
      [back()],mid
    );
  }

  return menu(e,c,
    "💎 ပက်ကေ့ချ်အချက်အလက်\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `🎮 ဂိမ်း: ${p.game_name}\n` +
    `💎 Package: ${p.name}\n\n` +
    "အော်ဒါတောင်းဆိုမှု ပေးပို့နိုင်ပါသည်။\n" +
    "ငွေပေးချေရန် မလိုသေးပါ။",
    [
      [
        b("📦 အော်ဒါတောင်းဆိုရန်",action)
      ],
      back()
    ],
    mid
  );
}

// CREATE ORDER REQUEST

async function createRequest(e,c,pid,nonce,mid) {
  if (!/^[a-f0-9]{16}$/.test(nonce))
    return;

  const id = "KX-" + nonce;

  const r = await q(e, `
    INSERT INTO order_requests
    (
      id,
      customer_id,
      package_id,
      game_name,
      package_name
    )
    SELECT ?,?,p.id,g.name,p.name
    FROM packages p
    JOIN games g ON g.id=p.game_id
    WHERE p.id=?
      AND p.active=1
      AND g.active=1
    ON CONFLICT(id) DO NOTHING
  `,id,String(c),pid).run();

  const o = await q(e, `
    SELECT *
    FROM order_requests
    WHERE id=?
    AND customer_id=?
  `,id,String(c)).first();

  if (!o) {
    return menu(e,c,
      "တောင်းဆိုမှု မရရှိနိုင်ပါ။",
      [back()],mid
    );
  }

  if (r.meta.changes && e.ADMIN_ID) {
    try {
      await tg(e,"sendMessage",{
        chat_id:e.ADMIN_ID,
        text:
          "🔔 အော်ဒါတောင်းဆိုမှုအသစ်\n" +
          "━━━━━━━━━━━━━━━━━━\n\n" +
          `📦 အော်ဒါ ID: ${id}\n` +
          `🎮 ဂိမ်း: ${o.game_name}\n` +
          `💎 Package: ${o.package_name}`,
        reply_markup:{
          inline_keyboard:[
            [
              b("စစ်ဆေးရန်","V7:A:VIEW:"+id)
            ]
          ]
        }
      });
    } catch {
      console.error("Admin notification failed");
    }
  }

  return menu(e,c,
    "✅ အော်ဒါတောင်းဆိုမှု လက်ခံရရှိပါပြီ။\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `📦 အော်ဒါ ID: ${id}\n` +
    `🎮 ဂိမ်း: ${o.game_name}\n` +
    `💎 Package: ${o.package_name}\n` +
    `⏳ အခြေအနေ: ${STATUS[o.status]}\n\n` +
    "ငွေပေးချေမှု မပြုလုပ်ရသေးပါ။",
    [
      [
        b("📦 အော်ဒါများ","V7:ORDERS")
      ],
      [
        b("🧾 ပြေစာမှတ်တမ်း","R7:LIST")
      ],
      back()
    ],
    mid
  );
}

// CUSTOMER ORDER HISTORY

async function myOrders(e,c,mid) {
  const {results} = await q(e,`
    SELECT *
    FROM order_requests
    WHERE customer_id=?
    ORDER BY created_at DESC
    LIMIT 10
  `,String(c)).all();

  const text = results.map(o =>
    `📦 ${o.id}\n` +
    `🎮 ${o.game_name}\n` +
    `💎 ${o.package_name}\n` +
    `အခြေအနေ: ${STATUS[o.status]}`
  ).join("\n\n");

  return menu(e,c,
    "📦 ကျွန်ုပ်၏အော်ဒါများ\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    (text || "အော်ဒါမရှိသေးပါ။"),
    [
      [
        b("🧾 ပြေစာမှတ်တမ်း","R7:LIST")
      ],
      back()
    ],
    mid
  );
}

// PART 2 - ADMIN AND WORKER

async function adminMenu(e,c,mid) {
  if (!isAdmin(e,c)) return;

  const s = await q(e,`
    SELECT COUNT(*) AS total,
      SUM(status='REQUESTED') AS pending,
      SUM(status='ACCEPTED') AS accepted,
      SUM(status='DECLINED') AS declined
    FROM order_requests
  `).first();

  const receipts = await q(e,`
    SELECT COUNT(*) AS total,
      SUM(status='PENDING') AS pending,
      SUM(status='APPROVED') AS approved,
      SUM(status='REJECTED') AS rejected
    FROM receipt_requests
  `).first();

  return menu(e,c,
    "👑 KAVXY ADMIN PANEL\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `ဗားရှင်း: ${VERSION}\n\n` +
    "📦 အော်ဒါစာရင်း\n" +
    `စုစုပေါင်း: ${s.total}\n` +
    `စစ်ဆေးရန်: ${s.pending||0}\n` +
    `လက်ခံပြီး: ${s.accepted||0}\n` +
    `ငြင်းပယ်ထားမှု: ${s.declined||0}\n\n` +
    "🧾 ပြေစာစာရင်း\n" +
    `စုစုပေါင်း: ${receipts.total}\n` +
    `စစ်ဆေးရန်: ${receipts.pending||0}\n` +
    `အတည်ပြုပြီး: ${receipts.approved||0}\n` +
    `ငြင်းပယ်မှု: ${receipts.rejected||0}`,
    [
      [
        b("📦 စစ်ဆေးရန်အော်ဒါများ",
          "V7:A:LIST")
      ],
      [
        b("🧾 ပြေစာစစ်ဆေးရန်",
          "R7:ADMIN")
      ],
      [
        b("🔄 စာရင်းပြန်စစ်ရန်",
          "V7:A:HOME")
      ],
      back()
    ],
    mid
  );
}

// ADMIN ORDER LIST

async function adminOrders(e,c,mid) {
  if (!isAdmin(e,c)) return;

  const {results} = await q(e,`
    SELECT *
    FROM order_requests
    WHERE status='REQUESTED'
    ORDER BY created_at
    LIMIT 20
  `).all();

  const k = results.map(o => [
    b(
      o.package_name+" - "+o.id,
      "V7:A:VIEW:"+o.id
    )
  ]);

  k.push([
    b("⬅️ Admin Panel","V7:A:HOME")
  ]);

  return menu(e,c,
    results.length ?
      "📦 စစ်ဆေးရန်အော်ဒါများ" :
      "စစ်ဆေးရန် အော်ဒါမရှိပါ။",
    k,mid
  );
}

// ADMIN ORDER VIEW

async function adminView(e,c,id,mid) {
  if (!isAdmin(e,c)) return;

  const o = await q(e,`
    SELECT *
    FROM order_requests
    WHERE id=?
  `,id).first();

  if (!o) {
    return menu(e,c,
      "အော်ဒါရှာမတွေ့ပါ။",
      [
        [b("Admin Panel","V7:A:HOME")]
      ],
      mid
    );
  }

  const k = [];

  if (o.status === "REQUESTED") {
    k.push([
      b("✅ လက်ခံရန်","V7:A:YES:"+id),
      b("❌ ငြင်းပယ်ရန်","V7:A:NO:"+id)
    ]);
  }

  k.push([
    b("⬅️ အော်ဒါများ","V7:A:LIST")
  ]);

  return menu(e,c,
    "📦 အော်ဒါစစ်ဆေးရန်\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `ID: ${o.id}\n` +
    `🎮 ဂိမ်း: ${o.game_name}\n` +
    `💎 Package: ${o.package_name}\n` +
    `အခြေအနေ: ${STATUS[o.status]}\n\n` +
    "ငွေပေးချေမှု မပြုလုပ်ရသေးပါ။",
    k,mid
  );
}

// ADMIN APPROVAL

async function review(e,c,id,approved,mid) {
  if (!isAdmin(e,c)) return;

  const next = approved ?
    "ACCEPTED" : "DECLINED";

  const r = await q(e,`
    UPDATE order_requests
    SET status=?,
      reviewed_by=?,
      reviewed_at=CURRENT_TIMESTAMP
    WHERE id=?
    AND status='REQUESTED'
  `,next,String(c),id).run();

  if (r.meta.changes) {
    const o = await q(e,`
      SELECT *
      FROM order_requests
      WHERE id=?
    `,id).first();

    const text = approved ?
      "✅ အော်ဒါတောင်းဆိုမှု အတည်ပြုပါသည်။\n" +
      "━━━━━━━━━━━━━━━━━━\n\n" +
      `📦 အော်ဒါ ID: ${o.id}\n` +
      `🎮 ဂိမ်း: ${o.game_name}\n` +
      `💎 Package: ${o.package_name}\n\n` +
      "ငွေပေးချေမှု မပြုလုပ်ရသေးပါ။\n\n" +
      "Kavxy Game Shop ကို အသုံးပြုသည့်အတွက် " +
      "ကျေးဇူးတင်ပါသည်။"
      :
      "❌ အော်ဒါတောင်းဆိုမှုကို " +
      "ငြင်းပယ်ထားပါသည်။\n\n" +
      `📦 အော်ဒါ ID: ${o.id}`;

    try {
      await tg(e,"sendMessage",{
        chat_id:o.customer_id,
        text,
        reply_markup:{
          inline_keyboard:[
            [
              b("📦 အော်ဒါများ","V7:ORDERS")
            ],
            [
              b("🧾 ပြေစာမှတ်တမ်း","R7:LIST")
            ],
            back()
          ]
        }
      });
    } catch {
      console.error("Notification failed");
    }
  }

  return adminView(e,c,id,mid);
}

// UPDATE ROUTER

async function handle(e,x) {

  // RECEIPT SYSTEM ROUTER

  if (await handleReceipt(e,x,tg)) {
    return;
  }

  const m = x.message;

  if (
    m?.chat?.type === "private" &&
    m.from &&
    String(m.chat.id) === String(m.from.id)
  ) {
    const c = m.chat.id;

    const blocked = await q(e,`
      SELECT status
      FROM customers
      WHERE user_id=?
    `,String(c)).first();

    if (
      blocked &&
      blocked.status !== "ACTIVE"
    ) return;

    const command = String(m.text||"")
      .trim()
      .split(/\s+/)[0]
      .split("@")[0];

    if (command === "/start") {
      return home(e,c);
    }

    if (command === "/orders") {
      return myOrders(e,c);
    }

    if (command === "/admin") {
      if (isAdmin(e,c)) {
        return adminMenu(e,c);
      }

      return menu(e,c,
        "⛔ ဝင်ရောက်ခွင့်မရှိပါ။",
        [back()]
      );
    }

    if (m.photo || m.document) {
      return menu(e,c,
        "🧾 ပြေစာစနစ်\n\n" +
        "ခွင့်ပြုထားသော ပြေစာတင်ရန် " +
        "လမ်းညွှန်ချက်ကိုသာ အသုံးပြုပါ။\n\n" +
        "ကိုယ်ရေးအချက်အလက်များ မပို့ပါနှင့်။",
        [
          [
            b("🧾 ပြေစာမှတ်တမ်း","R7:LIST")
          ],
          back()
        ]
      );
    }

    return;
  }

  // CALLBACK ROUTER

  const cb = x.callback_query;

  if (!cb) return;

  try {
    await tg(e,"answerCallbackQuery",{
      callback_query_id:cb.id
    });
  } catch {}

  if (
    cb.message?.chat?.type !== "private" ||
    !cb.from ||
    String(cb.message.chat.id) !==
    String(cb.from.id)
  ) return;

  const c = cb.message.chat.id;
  const mid = cb.message.message_id;

  const blocked = await q(e,`
    SELECT status
    FROM customers
    WHERE user_id=?
  `,String(c)).first();

  if (
    blocked &&
    blocked.status !== "ACTIVE"
  ) return;

  const a = String(cb.data||"").split(":");

  if (a[0] !== "V7") {
    return home(e,c,mid);
  }

  // ADMIN CALLBACKS

  if (a[1] === "A") {
    if (!isAdmin(e,c)) return;

    switch(a[2]) {
      case "HOME":
        return adminMenu(e,c,mid);

      case "LIST":
        return adminOrders(e,c,mid);

      case "VIEW":
        return adminView(e,c,a[3],mid);

      case "YES":
        return review(e,c,a[3],true,mid);

      case "NO":
        return review(e,c,a[3],false,mid);
    }

    return;
  }

  // CUSTOMER CALLBACKS

  switch(a[1]) {
    case "HOME":
      return home(e,c,mid);

    case "GAMES":
      return games(e,c,mid);

    case "G":
      return packages(e,c,a[2],mid);

    case "P":
      return packageView(e,c,a[2],mid);

    case "REQ":
      return createRequest(
        e,c,a[2],a[3],mid
      );

    case "ORDERS":
      return myOrders(e,c,mid);

    case "PAYMENT":
      return menu(e,c,
        "💳 ငွေပေးချေမှုစနစ်\n" +
        "━━━━━━━━━━━━━━━━━━\n\n" +
        "လက်ရှိ ငွေပေးချေမှုစနစ် " +
        "မဖွင့်ရသေးပါ။",
        [
          [
            b("🧾 ပြေစာမှတ်တမ်း","R7:LIST")
          ],
          back()
        ],
        mid
      );

    case "ABOUT":
      return menu(e,c,
        "🎮 KAVXY GAME SHOP\n" +
        "━━━━━━━━━━━━━━━━━━\n\n" +
        `Version: ${VERSION}\n\n` +
        "အော်ဒါတောင်းဆိုမှုနှင့် " +
        "ပြေစာစစ်ဆေးမှုစနစ်",
        [back()],
        mid
      );
  }
}

// HEALTH CHECK

async function health(e) {
  let database = false;
  let telegram = false;
  let receiptSystem = false;

  try {
    await q(e,`
      SELECT id,status
      FROM order_requests
      LIMIT 1
    `).first();

    await q(e,`
      SELECT id,active
      FROM games
      LIMIT 1
    `).first();

    await q(e,`
      SELECT id,game_id,active
      FROM packages
      LIMIT 1
    `).first();

    await q(e,`
      SELECT user_id,status
      FROM customers
      LIMIT 1
    `).first();

    database = true;
  } catch {}

  try {
    await q(e,`
      SELECT id,order_id,status,
        file_id,file_unique_id
      FROM receipt_requests
      LIMIT 1
    `).first();

    receiptSystem = true;
  } catch {}

  try {
    telegram = !!(
      await tg(e,"getMe")
    ).is_bot;
  } catch {}

  const configured = !!(
    e.BOT_TOKEN &&
    e.ADMIN_ID &&
    e.WEBHOOK_SECRET
  );

  const success =
    database &&
    telegram &&
    receiptSystem &&
    configured;

  return Response.json({
    success,
    project:"Kavxy",
    version:VERSION,
    platform:"Cloudflare Workers",

    database:
      database?"Connected":"Failed",

    telegram:
      telegram?"Connected":"Failed",

    orderRequests:
      database?"Ready":"Not ready",

    receiptSystem:
      receiptSystem?"Ready":"Not ready",

    receiptUpload:
      receiptSystem &&
      e.RECEIPT_UPLOAD_ENABLED === "true"
        ? "ENABLED"
        : "DISABLED",

    adminReview:
      receiptSystem && configured
        ? "Ready"
        : "Not ready",

    paymentSystem:"DISABLED",
    mode:"PRE_LAUNCH"

  },{
    status:success?200:503,
    headers:{
      "Cache-Control":"no-store"
    }
  });
}

// CLOUDFLARE WORKER

export default {
  async fetch(request,e) {
    const path = new URL(request.url)
      .pathname;

    if (path === "/health") {
      return health(e);
    }

    if (path === "/webhook") {

      if (request.method !== "POST") {
        return new Response(
          "Method Not Allowed",
          {status:405}
        );
      }

      if (
        !e.WEBHOOK_SECRET ||
        request.headers.get(
          "X-Telegram-Bot-Api-Secret-Token"
        ) !== e.WEBHOOK_SECRET
      ) {
        return new Response(
          "Forbidden",
          {status:403}
        );
      }

      try {
        await handle(
          e,
          await request.json()
        );

        return new Response("OK");

      } catch {
        console.error(
          "V7.1 processing failed"
        );

        return new Response(
          "Processing failed",
          {status:500}
        );
      }
    }

    return new Response(
      "Kavxy Game Shop V7.1.0",
      {
        status:503,
        headers:{
          "Cache-Control":"no-store"
        }
      }
    );
  },

  async scheduled() {
    // Scheduled reports disabled.
  }
};

