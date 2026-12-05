// KAVXY V6.2.17 - DEMO ONLY
// PART 1

import { localizeTelegram } from "./language.js";
import legacy from "./index.js";
const VERSION = "6.2.17";

const b = (text, callback_data) => ({
  text, callback_data
});

const homeRow = () => [b("Main Menu", "HOME")];
const adminRow = () => [b("Admin Panel", "ADMIN_HOME")];

const money = n =>
  Number(n || 0).toLocaleString("en-US") + " Demo Ks";

const isAdmin = (e, u) =>
  !!e.ADMIN_ID &&
  String(e.ADMIN_ID) === String(u);

const uid = () =>
  crypto.randomUUID().replace(/-/g, "");

function q(e, sql, ...v) {
  const s = e.DB.prepare(sql);
  return v.length ? s.bind(...v) : s;
}

async function tg(e, method, data = {}) {
  data = await localizeTelegram(e, method, data);

  if (e.NAV_TELEGRAM) {
    return e.NAV_TELEGRAM(method, data);
  }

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
    throw Error("Telegram API failed");
  }

  return j.result;
}

function send(e, c, text, k) {
  return tg(e, "sendMessage", {
    chat_id: c,
    text,
    ...(k ? {
      reply_markup: {
        inline_keyboard: k
      }
    } : {})
  });
}

function prompt(e, c, text) {
  return tg(e, "sendMessage", {
    chat_id: c,
    text,
    reply_markup: {
      force_reply: true
    }
  });
}

async function display(e, c, image, text, k) {
  if (image) {
    try {
      return await tg(e, "sendPhoto", {
        chat_id: c,
        photo: image,
        caption: text,
        reply_markup: {
          inline_keyboard: k
        }
      });
    } catch {}
  }

  return send(e, c, text, k);
}

async function notify(e, c, text) {
  try {
    await send(e, c, text);
    return true;
  } catch {
    return false;
  }
}

async function register(e, u) {
  const id = String(u.id);

  await e.DB.batch([
    q(e, `
      INSERT INTO customers
      (user_id,first_name,username,role,status)
      VALUES(?,?,?,'CUSTOMER','ACTIVE')
      ON CONFLICT(user_id) DO UPDATE SET
        first_name=excluded.first_name,
        username=excluded.username,
        updated_at=CURRENT_TIMESTAMP
    `, id, u.first_name || "", u.username || null),

    q(e, `
      INSERT INTO customer_settings(user_id)
      VALUES(?)
      ON CONFLICT(user_id) DO NOTHING
    `, id)
  ]);

  return q(e,
    "SELECT * FROM customers WHERE user_id=?",
    id
  ).first();
}

async function prefs(e, u) {
  return q(e,
    "SELECT * FROM customer_settings WHERE user_id=?",
    String(u)
  ).first();
}

async function home(e, c, u) {
  const s = await prefs(e, u.id);

  return send(e, c,
    "KAVXY GAME SHOP V6.2.17\n\n" +
    (s?.language === "en" ?
      "Welcome " : "မင်္ဂလာပါ ") +
    (u.first_name || "Customer") +
    "\n\nDEMO ONLY",
    [
      [b("🎮 Game Top Up", "GAMES")],
      [
        b("📦 My Orders", "D:ORDERS"),
        b("💳 Demo Wallet", "D:WALLET")
      ],
      [
        b("👤 My Account", "ACCOUNT"),
        b("⚙️ Settings", "SETTINGS")
      ],
      [b("🤝 Reseller Application", "D:RESELLER")],
      [b("📢 Announcements", "D:NEWS")],
      [b("About", "D:ABOUT")]
    ]
  );
}

// DEMO WALLET

async function wallet(e, u) {
  const id = String(u);

  await q(e, `
    INSERT INTO wallets
    (user_id,balance,currency,mode,status)
    VALUES(?,50000,'MMK','DEMO','ACTIVE')
    ON CONFLICT(user_id) DO NOTHING
  `, id).run();

  return q(e, `
    SELECT * FROM wallets
    WHERE user_id=? AND mode='DEMO'
  `, id).first();
}

async function showWallet(e, c) {
  const w = await wallet(e, c);

  return send(e, c,
    "💳 KAVXY DEMO WALLET\n\n" +
    `Balance: ${money(w.balance)}\n` +
    `Status: ${w.status}\n\n` +
    "Virtual credits only.\n" +
    "No real money or withdrawals.",
    [
      [b("Transaction History", "D:HISTORY")],
      [b("My Orders", "D:ORDERS")],
      homeRow()
    ]
  );
}

async function history(e, c) {
  const { results } = await q(e, `
    SELECT type,amount,order_id,created_at
    FROM transactions
    WHERE user_id=? AND mode='DEMO'
    ORDER BY created_at DESC,id DESC
    LIMIT 10
  `, String(c)).all();

  const text = results.map(t =>
    `${t.type}: ${money(t.amount)}\n` +
    `${t.order_id || "-"}\n${t.created_at} UTC`
  ).join("\n\n");

  return send(e, c,
    "📋 DEMO TRANSACTION HISTORY\n\n" +
    (text || "No transactions yet."),
    [[b("Wallet", "D:WALLET")], homeRow()]
  );
}

// EFFECTIVE PACKAGE PRICE

const PRICE_SQL = `
  CASE WHEN c.role='RESELLER'
    AND EXISTS(
      SELECT 1 FROM resellers r
      WHERE r.user_id=c.user_id
      AND r.status='APPROVED'
    )
  THEN COALESCE(p.reseller_price,p.customer_price)
  ELSE p.customer_price END
`;

async function product(e, c, id) {
  return q(e, `
    SELECT p.*,g.name AS game_name,
      g.server_required,
      ${PRICE_SQL} AS price
    FROM packages p
    JOIN games g ON g.id=p.game_id
    JOIN customers c ON c.user_id=?
    WHERE p.id=?
      AND p.active=1
      AND g.active=1
      AND c.status='ACTIVE'
  `, String(c), id).first();
}

async function packagePage(e, c, gid, page) {
  if (!Number.isInteger(page) ||
      page < 0 || page > 1000) return;

  const g = await q(e, `
    SELECT name FROM games WHERE id=? AND active=1
  `, gid).first();

  if (!g)
    return send(e, c, "Game unavailable.", [homeRow()]);

  const { results } = await q(e, `
    SELECT p.id,p.name,${PRICE_SQL} AS price
    FROM packages p
    JOIN customers c ON c.user_id=?
    WHERE p.game_id=? AND p.active=1
    ORDER BY price,p.name,p.id
    LIMIT 16 OFFSET ?
  `, String(c), gid, page * 15).all();

  const k = results.slice(0,15).map(p => [
    b(`${p.name} - ${money(p.price)}`, `P:${p.id}`)
  ]);

  const nav = [];

  if (page > 0)
    nav.push(b("Previous", `PL:${gid}:${page-1}`));

  if (results.length > 15)
    nav.push(b("Next", `PL:${gid}:${page+1}`));

  if (nav.length) k.push(nav);

  k.push([b("Back to Game", `G:${gid}`)], homeRow());

  return send(e, c,
    `${g.name}\n\n` +
    (results.length ? "Select Demo Package" :
      "No packages available."),
    k
  );
}

async function showPackage(e, c, id) {
  const p = await product(e, c, id);

  if (!p)
    return send(e, c, "Package unavailable.", [homeRow()]);

  const s = await prefs(e, c);

  return display(e, c,
    Number(s?.show_package_images) === 1 ?
      p.image_file_id : null,
    `${p.game_name}\n\n${p.name}\n` +
    `Demo Price: ${money(p.price)}\n\n` +
    "Use sample Game IDs only.",
    [
      [b("Enter Game ID", `V:${p.id}`)],
      [b("Back to Packages", `PL:${p.game_id}:0`)],
      homeRow()
    ]
  );
}

// ORDER CHECKOUT

async function checkout(e, c, action, messageDate) {
  const parts = action.split(":");

  if (parts.length !== 4) return;

  const [, pid, gameId, serverId] = parts;

  const p = await product(e, c, pid);

  if (!p)
    return send(e, c, "Package unavailable.", [homeRow()]);

  if (!messageDate ||
      Date.now()/1000-messageDate > 900) {
    return send(e, c, "Confirmation expired.", [
      [b("Enter ID Again", `V:${pid}`)]
    ]);
  }

  const required = Number(p.server_required) === 1;

  if (
    !/^\d{5,20}$/.test(gameId) ||
    (required ?
      !/^\d{1,10}$/.test(serverId) :
      serverId !== "-")
  ) {
    return send(e, c, "Invalid demo ID.", [
      [b("Try Again", `V:${pid}`)]
    ]);
  }

  const w = await wallet(e, c);

  const id = "KX-" + uid();

  await q(e, `
    INSERT INTO demo_checkout
    (id,user_id,package_id,game_user_id,
      server_id,price,expires_at)
    VALUES(?,?,?,?,?,?,?)
  `, id, String(c), pid, gameId,
     required ? serverId : null,
     p.price, Math.floor(Date.now()/1000)+900
  ).run();

  return send(e, c,
    "📦 DEMO ORDER CHECKOUT\n\n" +
    `Game: ${p.game_name}\n` +
    `Package: ${p.name}\n` +
    `User ID: ${gameId}\n` +
    `Server ID: ${serverId}\n` +
    `Price: ${money(p.price)}\n` +
    `Wallet: ${money(w.balance)}\n\n` +
    "Account: UNVERIFIED\n" +
    "Virtual credits only.",
    [
      [b("Confirm Demo Order", `D:BUY:${id}`)],
      [b("Change ID", `V:${pid}`)],
      [b("Cancel", `D:DROP:${id}`)],
      homeRow()
    ]
  );
}

async function createOrder(e, c, id) {
  const user = String(c);

  const existing = await q(e, `
    SELECT id FROM orders
    WHERE id=? AND customer_id=?
  `, id, user).first();

  if (existing)
    return orderDetails(e, c, id);

  const claim = uid();
  const now = Math.floor(Date.now()/1000);

  const result = await e.DB.batch([
    q(e, `
      UPDATE demo_checkout AS d SET claim=?
      WHERE d.id=? AND d.user_id=?
        AND d.claim IS NULL AND d.expires_at>=?
        AND EXISTS (
          SELECT 1 FROM packages p
          JOIN games g ON g.id=p.game_id
          JOIN customers c ON c.user_id=d.user_id
          JOIN wallets w ON w.user_id=c.user_id
          WHERE p.id=d.package_id
            AND p.active=1 AND g.active=1
            AND c.status='ACTIVE'
            AND w.mode='DEMO'
            AND w.status='ACTIVE'
            AND w.balance>=d.price
            AND d.price=(${PRICE_SQL})
            AND (
              (g.server_required=1 AND d.server_id IS NOT NULL)
              OR
              (g.server_required=0 AND d.server_id IS NULL)
            )
        )
    `, claim, id, user, now),

    q(e, `
      INSERT INTO orders
      (id,customer_id,game_id,package_id,
       game_user_id,server_id,verification_status,
       quantity,total_price,total_cost,
       payment_method,payment_status,status,mode)
      SELECT d.id,d.user_id,p.game_id,p.id,
        d.game_user_id,d.server_id,'UNVERIFIED',
        1,d.price,p.cost_price,
        'DEMO_WALLET','PAID','PENDING','DEMO'
      FROM demo_checkout d
      JOIN packages p ON p.id=d.package_id
      WHERE d.id=? AND d.claim=?
    `, id, claim),

    q(e, `
      UPDATE wallets
      SET balance=balance-(
        SELECT price FROM demo_checkout
        WHERE id=? AND claim=?
      ),updated_at=CURRENT_TIMESTAMP
      WHERE user_id=?
        AND EXISTS(
          SELECT 1 FROM demo_checkout
          WHERE id=? AND claim=?
        )
    `, id, claim, user, id, claim),

    q(e, `
      INSERT INTO transactions
      (id,user_id,order_id,type,amount,description,mode)
      SELECT 'DEBIT-'||id,user_id,id,'DEBIT',
        price,'Demo order payment','DEMO'
      FROM demo_checkout
      WHERE id=? AND claim=?
    `, id, claim)
  ]);

  if (!result[0].meta.changes) {
    const o = await q(e, `
      SELECT id FROM orders
      WHERE id=? AND customer_id=?
    `, id, user).first();

    if (o) return orderDetails(e, c, id);

    return send(e, c,
      "Order not created.\n\n" +
      "Checkout expired, price changed, " +
      "package unavailable or insufficient demo balance.",
      [
        [b("Wallet", "D:WALLET")],
        [b("Select Game Again", "GAMES")],
        homeRow()
      ]
    );
  }

  if (e.ADMIN_ID) {
    await notify(e, e.ADMIN_ID,
      "New DEMO Order\n" + id +
      "\nOpen /admin to review."
    );
  }

  return orderDetails(e, c, id);
}

async function dropCheckout(e, c, id) {
  await q(e, `
    DELETE FROM demo_checkout
    WHERE id=? AND user_id=? AND claim IS NULL
  `, id, String(c)).run();

  return send(e, c,
    "Checkout closed. No new order created.",
    [homeRow()]
  );
}

// ORDER HISTORY

async function orderList(e, c, adminMode=false, status="ALL") {
  if (!["ALL","PENDING","COMPLETED",
    "REJECTED","CANCELLED"].includes(status)) return;

  const cond = adminMode ?
    (status === "ALL" ? "" : "AND o.status=?") :
    "AND o.customer_id=?";

  const args = adminMode ?
    (status === "ALL" ? [] : [status]) :
    [String(c)];

  const { results } = await q(e, `
    SELECT o.id,o.status,p.name
    FROM orders o
    JOIN packages p ON p.id=o.package_id
    WHERE o.mode='DEMO' ${cond}
    ORDER BY o.created_at DESC,o.id DESC
    LIMIT 15
  `, ...args).all();

  const k = results.map(o => [
    b(`${o.name} - ${o.status}`,
      `${adminMode ? "D:A:ORDER" : "D:ORDER"}:${o.id}`)
  ]);

  k.push(adminMode ? adminRow() : homeRow());

  return send(e, c,
    (adminMode ? "ADMIN DEMO ORDERS" : "MY DEMO ORDERS") +
    "\n\n" +
    (results.length ? "Latest 15 orders" : "No orders."),
    k
  );
}

async function orderDetails(e, c, id, adminMode=false) {
  if (adminMode && !isAdmin(e,c)) return;

  const o = await q(e, `
    SELECT o.*,g.name AS game_name,p.name AS package_name
    FROM orders o
    JOIN games g ON g.id=o.game_id
    JOIN packages p ON p.id=o.package_id
    WHERE o.id=? AND o.mode='DEMO'
    ${adminMode ? "" : "AND o.customer_id=?"}
  `, id, ...(adminMode ? [] : [String(c)])).first();

  if (!o)
    return send(e, c, "Order not found.");

  const k = [];

  if (o.status === "PENDING") {
    if (adminMode) {
      k.push([
        b("Complete Demo", `D:A:DONE:${id}`),
        b("Reject & Refund", `D:A:REJECT:${id}`)
      ]);
    } else {
      k.push([b("Cancel Order", `D:CANCEL:${id}`)]);
    }
  }

  k.push(
    adminMode ?
      [b("Orders", "D:A:ORDERS:PENDING")] :
      [b("My Orders", "D:ORDERS")],
    adminMode ? adminRow() : homeRow()
  );

  return send(e, c,
    "📦 DEMO ORDER\n\n" +
    `ID: ${o.id}\n` +
    `Game: ${o.game_name}\n` +
    `Package: ${o.package_name}\n` +
    `Game ID: ${o.game_user_id}\n` +
    `Server ID: ${o.server_id || "-"}\n` +
    `Price: ${money(o.total_price)}\n` +
    `Payment: ${o.payment_status} (DEMO)\n` +
    `Status: ${o.status}\n` +
    `Created: ${o.created_at} UTC\n\n` +
    "No real fulfillment.",
    k
  );
}

// ORDER COMPLETION / REFUND

async function orderUpdate(e, c, id, next, adminMode) {
  if (adminMode && !isAdmin(e,c)) return;

  if (adminMode ?
    !["COMPLETED","REJECTED"].includes(next) :
    next !== "CANCELLED") return;

  const cond = adminMode ? "" : "AND customer_id=?";
  const args = adminMode ? [] : [String(c)];

  let changed = false;

  if (next === "COMPLETED") {
    const r = await q(e, `
      UPDATE orders SET
      status='COMPLETED',updated_at=CURRENT_TIMESTAMP
      WHERE id=? AND mode='DEMO'
        AND payment_method='DEMO_WALLET'
        AND payment_status='PAID'
        AND status='PENDING'
    `, id).run();

    changed = !!r.meta.changes;

  } else {
    const ref = "REFUND-" + uid();

    const r = await e.DB.batch([
      q(e, `
        INSERT INTO transactions
        (id,user_id,order_id,type,amount,description,mode)
        SELECT ?,customer_id,id,'REFUND',
          total_price,'Demo order refund','DEMO'
        FROM orders
        WHERE id=? AND mode='DEMO'
          AND payment_method='DEMO_WALLET'
          AND payment_status='PAID'
          AND status='PENDING' ${cond}
      `, ref, id, ...args),

      q(e, `
        UPDATE wallets SET
          balance=balance+(
            SELECT amount FROM transactions WHERE id=?
          ),
          updated_at=CURRENT_TIMESTAMP
        WHERE user_id=(
          SELECT user_id FROM transactions WHERE id=?
        ) AND mode='DEMO'
      `, ref, ref),

      q(e, `
        UPDATE orders SET status=?,
          payment_status='REFUNDED',
          updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND EXISTS(
          SELECT 1 FROM transactions
          WHERE id=? AND order_id=?
        )
      `, next, id, ref, id)
    ]);

    changed = !!r[0].meta.changes;
  }

  if (changed && adminMode) {
    const o = await q(e, `
      SELECT customer_id FROM orders WHERE id=?
    `, id).first();

    const s = await prefs(e,o.customer_id);

    if (Number(s?.order_updates)===1) {
      await notify(e,o.customer_id,
        `DEMO Order ${id}\nStatus: ${next}`
      );
    }
  }

  return orderDetails(e,c,id,adminMode);
}

// RESELLER SYSTEM

async function resellerMenu(e,c) {
  const r = await q(e, `
    SELECT * FROM resellers WHERE user_id=?
  `,String(c)).first();

  if (r) {
    return send(e,c,
      "🤝 DEMO RESELLER\n\n" +
      `Application: ${r.application_id}\n` +
      `Shop: ${r.shop_name}\n` +
      `Status: ${r.status}\n\n` +
      "No real fees or business registration.",
      [homeRow()]
    );
  }

  return send(e,c,
    "🤝 DEMO RESELLER APPLICATION\n\n" +
    "Apply for simulated reseller pricing.\n" +
    "No real documents, money or deposits required.",
    [
      [b("Apply Now","D:APPLY")],
      homeRow()
    ]
  );
}

async function resellerApply(e,c) {
  const r = await q(e, `
    SELECT user_id FROM resellers WHERE user_id=?
  `,String(c)).first();

  if (r) return resellerMenu(e,c);

  return prompt(e,c,
    "DEMO_RESELLER_APPLY\n\n" +
    "Enter a fictional shop name.\n" +
    "Example: Demo Game Shop"
  );
}

async function saveReseller(e,c,name) {
  if (!name || name.length>60 ||
      /[\r\n]/.test(name)) {
    return send(e,c,"Use a sample name, 1-60 characters.");
  }

  const r = await q(e, `
    INSERT INTO resellers
    (user_id,application_id,shop_name,status)
    VALUES(?,?,?,'PENDING')
    ON CONFLICT(user_id) DO NOTHING
  `,String(c),"RS-"+uid(),name).run();

  if (r.meta.changes && e.ADMIN_ID) {
    await notify(e,e.ADMIN_ID,
      "New demo reseller application.\nOpen /admin."
    );
  }

  return resellerMenu(e,c);
}

async function resellerList(e,c) {
  const {results} = await q(e, `
    SELECT user_id,shop_name,status
    FROM resellers
    WHERE status='PENDING'
    ORDER BY created_at DESC
    LIMIT 15
  `).all();

  const k = results.map(r=>[
    b(r.shop_name,`D:A:RSVIEW:${r.user_id}`)
  ]);

  k.push(adminRow());

  return send(e,c,
    "PENDING RESELLER APPLICATIONS\n\n" +
    (results.length?"Select application.":"No applications."),
    k
  );
}

async function resellerView(e,c,id) {
  const r = await q(e, `
    SELECT * FROM resellers WHERE user_id=?
  `,id).first();

  if (!r) return send(e,c,"Application not found.");

  const k = [];

  if (r.status==="PENDING") {
    k.push([
      b("Approve",`D:A:RSYES:${id}`),
      b("Reject",`D:A:RSNO:${id}`)
    ]);
  }

  k.push(adminRow());

  return send(e,c,
    "DEMO RESELLER APPLICATION\n\n" +
    `Shop: ${r.shop_name}\n` +
    `Status: ${r.status}`,
    k
  );
}

async function resellerDecision(e,c,id,approved) {
  if (!isAdmin(e,c)) return;

  const status = approved?"APPROVED":"REJECTED";

  const r = await e.DB.batch([
    q(e, `
      UPDATE resellers SET status=?,
        reviewed_by=?,updated_at=CURRENT_TIMESTAMP
      WHERE user_id=? AND status='PENDING'
    `,status,String(c),id),

    q(e, `
      UPDATE customers SET role='RESELLER',
        updated_at=CURRENT_TIMESTAMP
      WHERE user_id=? AND EXISTS(
        SELECT 1 FROM resellers
        WHERE user_id=? AND status='APPROVED'
      )
    `,id,id)
  ]);

  if (r[0].meta.changes) {
    await notify(e,id,
      `Demo reseller application: ${status}`
    );
  }

  return resellerView(e,c,id);
}

// ANNOUNCEMENT SYSTEM

async function news(e,c) {
  const s = await prefs(e,c);

  const {results} = await q(e, `
    SELECT category,message,created_at
    FROM announcements
    WHERE status='PUBLISHED'
      AND (
        (category='ANNOUNCEMENT' AND ?=1)
        OR (category='PROMOTION' AND ?=1)
      )
    ORDER BY created_at DESC
    LIMIT 3
  `,Number(s?.announcements||0),
     Number(s?.promotions||0)).all();

  const text = results.map(r=>
    `${r.category}\n${r.message}`
  ).join("\n\n");

  return send(e,c,
    "📢 KAVXY NEWS\n\n" +
    (text||"No enabled announcements."),
    [
      [b("Notification Settings","SETTINGS")],
      homeRow()
    ]
  );
}

async function announcementMenu(e,c) {
  const {results} = await q(e, `
    SELECT id,category
    FROM announcements
    WHERE status='PUBLISHED'
    ORDER BY created_at DESC
    LIMIT 10
  `).all();

  const k = [
    [b("New Announcement","D:A:ANNOUNCE")],
    [b("New Promotion","D:A:PROMOTION")]
  ];

  for(const a of results) {
    k.push([
      b(`View ${a.category}`,`D:A:NEWS:${a.id}`)
    ]);
  }

  k.push(adminRow());

  return send(e,c,
    "ADMIN ANNOUNCEMENTS\n\n" +
    "Demo messages only.\n" +
    "Broadcast respects customer settings.",
    k
  );
}

async function saveAnnouncement(e,c,category,text,updateId) {
  if(!isAdmin(e,c)) return;

  if(!text || text.length>1000) {
    return send(e,c,"Message must be 1-1000 characters.");
  }

  const id="A"+updateId;

  await q(e, `
    INSERT INTO announcements
    (id,message,category,status)
    VALUES(?,?,?,'PUBLISHED')
    ON CONFLICT(id) DO NOTHING
  `,id,text,category).run();

  return announcementView(e,c,id);
}

async function announcementView(e,c,id) {
  const a=await q(e, `
    SELECT * FROM announcements WHERE id=?
  `,id).first();

  if(!a) return send(e,c,"Message not found.");

  const stats=await q(e, `
    SELECT COUNT(*) AS total,
      SUM(status='SENT') AS sent,
      SUM(status='FAILED') AS failed
    FROM demo_delivery
    WHERE kind='NEWS' AND item_id=?
  `,id).first();

  return send(e,c,
    `${a.category}\n\n${a.message}\n\n`+
    `Sent: ${stats.sent||0}\n`+
    `Failed: ${stats.failed||0}\n`+
    `Claimed: ${stats.total||0}`,
    [
      [b("Send Next 10",`D:A:SEND:${id}`)],
      [b("Announcements","D:A:NEWSMENU")],
      adminRow()
    ]
  );
}

async function broadcast(e,c,id) {
  if(!isAdmin(e,c)) return;

  const a=await q(e, `
    SELECT * FROM announcements
    WHERE id=? AND status='PUBLISHED'
  `,id).first();

  if(!a) return send(e,c,"Message unavailable.");

  const field=a.category==="PROMOTION"?
    "promotions":"announcements";

  const {results}=await q(e, `
    SELECT c.user_id
    FROM customers c
    JOIN customer_settings s
      ON s.user_id=c.user_id
    WHERE c.status='ACTIVE'
      AND s.${field}=1
      AND NOT EXISTS(
        SELECT 1 FROM demo_delivery d
        WHERE d.kind='NEWS'
          AND d.item_id=?
          AND d.user_id=c.user_id
      )
    LIMIT 10
  `,id).all();

  for(const u of results) {
    const claim=await q(e, `
      INSERT INTO demo_delivery
      (kind,item_id,user_id,status)
      SELECT 'NEWS',?,c.user_id,'CLAIMED'
      FROM customers c
      JOIN customer_settings s
        ON s.user_id=c.user_id
      WHERE c.user_id=?
        AND c.status='ACTIVE'
        AND s.${field}=1
      ON CONFLICT(kind,item_id,user_id) DO NOTHING
    `,id,u.user_id).run();

    if(!claim.meta.changes) continue;

    const ok=await notify(e,u.user_id,
      "KAVXY DEMO\n\n"+a.message
    );

    await q(e, `
      UPDATE demo_delivery SET status=?
      WHERE kind='NEWS'
        AND item_id=? AND user_id=?
    `,ok?"SENT":"FAILED",id,u.user_id).run();
  }

  return announcementView(e,c,id);
}

// DAILY REPORT SYSTEM

function reportPeriod(ms=Date.now()) {
  const day=86400000;
  const cutoff=55800000;

  const end=
    Math.floor((ms-cutoff)/day)*day+cutoff;

  const sqlDate=t=>
    new Date(t).toISOString()
      .slice(0,19).replace("T"," ");

  return {
    date:new Date(end+23400000)
      .toISOString().slice(0,10),
    start:sqlDate(end-day),
    end:sqlDate(end)
  };
}

async function calculateReport(e,ms) {
  const p=reportPeriod(ms);

  const orders=await q(e, `
    SELECT COUNT(*) AS total
    FROM orders
    WHERE mode='DEMO'
      AND created_at>=? AND created_at<?
  `,p.start,p.end).first();

  const sales=await q(e, `
    SELECT COUNT(*) AS completed,
      COALESCE(SUM(total_price),0) AS sales,
      COALESCE(SUM(total_cost),0) AS cost,
      SUM(CASE WHEN total_cost IS NULL
        THEN 1 ELSE 0 END) AS unknown_cost
    FROM orders
    WHERE mode='DEMO'
      AND status='COMPLETED'
      AND updated_at>=? AND updated_at<?
  `,p.start,p.end).first();

  const expenses=await q(e, `
    SELECT COALESCE(SUM(amount),0) AS total
    FROM expenses
    WHERE mode='DEMO'
      AND created_at>=? AND created_at<?
  `,p.start,p.end).first();

  return {
    ...p,
    total:orders.total||0,
    completed:sales.completed||0,
    sales:sales.sales||0,
    cost:sales.cost||0,
    unknownCost:sales.unknown_cost||0,
    expenses:expenses.total||0,
    profit:(sales.sales||0)-
      (sales.cost||0)-(expenses.total||0)
  };
}

function reportText(r) {
  return "📊 KAVXY DAILY DEMO REPORT\n\n"+
    `Report Date: ${r.date}\n`+
    "Myanmar: Previous 10 PM - Current 10 PM\n\n"+
    `Orders Created: ${r.total}\n`+
    `Orders Completed: ${r.completed}\n`+
    `Demo Sales: ${money(r.sales)}\n`+
    `Known Cost: ${money(r.cost)}\n`+
    `Expenses: ${money(r.expenses)}\n`+
    (r.unknownCost?
      "Net Profit: Incomplete (missing cost data)\n":
      `Net Profit: ${money(r.profit)}\n`)+
    "\nSimulation only. No real revenue.";
}

async function reportPreview(e,c) {
  const r=await calculateReport(e,Date.now());

  return send(e,c,reportText(r),[adminRow()]);
}

async function dailyReport(e,ms) {
  if(!e.ADMIN_ID) return;

  const r=await calculateReport(e,ms);

  const claim=await q(e, `
    INSERT INTO demo_delivery
    (kind,item_id,user_id,status)
    VALUES('REPORT',?,?,'CLAIMED')
    ON CONFLICT(kind,item_id,user_id) DO NOTHING
  `,r.date,String(e.ADMIN_ID)).run();

  if(!claim.meta.changes) return;

  await q(e, `
    INSERT INTO daily_reports
    (report_date,total_orders,completed_orders,
     total_sales,total_cost,total_expenses,net_profit)
    VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(report_date) DO NOTHING
  `,r.date,r.total,r.completed,r.sales,
    r.cost,r.expenses,
    r.unknownCost?null:r.profit).run();

  const ok=await notify(e,e.ADMIN_ID,reportText(r));

  await q(e, `
    UPDATE demo_delivery SET status=?
    WHERE kind='REPORT'
      AND item_id=? AND user_id=?
  `,ok?"SENT":"FAILED",r.date,String(e.ADMIN_ID)).run();

  if(ok) {
    await q(e, `
      UPDATE daily_reports
      SET sent_at=CURRENT_TIMESTAMP
      WHERE report_date=?
    `,r.date).run();
  }
}

// DEMO EXPENSES

async function saveExpense(e,c,text,updateId) {
  if(!isAdmin(e,c)) return;

  const p=text.split("|").map(v=>v.trim());

  const amount=/^\d+$/.test(p[1]||"")?
    Number(p[1]):NaN;

  if(p.length!==2 ||
     !p[0] || p[0].length>80 ||
     !Number.isSafeInteger(amount) ||
     amount<0 || amount>100000000) {
    return send(e,c,
      "Use: Demo Expense | 1000"
    );
  }

  await q(e, `
    INSERT INTO expenses
    (id,title,amount,mode)
    VALUES(?,?,?,'DEMO')
    ON CONFLICT(id) DO NOTHING
  `,"E"+updateId,p[0],amount).run();

  return send(e,c,"Demo expense saved.",[adminRow()]);
}

// ADMIN MAIN MENU

async function adminMenu(e,c) {
  return send(e,c,
    "👑 KAVXY ADMIN PANEL\n\n"+
    `Version: ${VERSION}\n`+
    "Cloudflare + D1\nDEMO ONLY",
    [
      [b("Game Management","ADMIN_GAMES")],
      [b("Package Management","ADMIN_PACKAGES")],
      [b("Pending Orders","D:A:ORDERS:PENDING")],
      [
        b("Completed","D:A:ORDERS:COMPLETED"),
        b("All Orders","D:A:ORDERS:ALL")
      ],
      [b("Reseller Applications","D:A:RESELLERS")],
      [b("Announcements","D:A:NEWSMENU")],
      [
        b("Daily Report","D:A:REPORT"),
        b("Add Expense","D:A:EXPENSE")
      ],
      [b("Customer Statistics","ADMIN_CUSTOMERS")],
      [b("Database Status","ADMIN_DB")],
      homeRow()
    ]
  );
}

// ADMIN ACTION ROUTER

async function adminAction(e,c,a) {
  if(!isAdmin(e,c))
    return send(e,c,"Access denied.");

  const [, ,t,id]=a.split(":");

  switch(t) {
    case "ORDERS":
      return orderList(e,c,true,id);

    case "ORDER":
      return orderDetails(e,c,id,true);

    case "DONE":
      return orderUpdate(e,c,id,"COMPLETED",true);

    case "REJECT":
      return orderUpdate(e,c,id,"REJECTED",true);

    case "RESELLERS":
      return resellerList(e,c);

    case "RSVIEW":
      return resellerView(e,c,id);

    case "RSYES":
      return resellerDecision(e,c,id,true);

    case "RSNO":
      return resellerDecision(e,c,id,false);

    case "NEWSMENU":
      return announcementMenu(e,c);

    case "ANNOUNCE":
      return prompt(e,c,
        "DEMO_ANNOUNCEMENT\n\nEnter demo message."
      );

    case "PROMOTION":
      return prompt(e,c,
        "DEMO_PROMOTION\n\nEnter demo promotion."
      );

    case "NEWS":
      return announcementView(e,c,id);

    case "SEND":
      return broadcast(e,c,id);

    case "REPORT":
      return reportPreview(e,c);

    case "EXPENSE":
      return prompt(e,c,
        "DEMO_EXPENSE\n\n"+
        "Example: Demo Expense | 1000"
      );

    default:
      return adminMenu(e,c);
  }
}

// CUSTOMER ACTION ROUTER

async function customerAction(e,c,u,a) {
  const [,t,id]=a.split(":");

  switch(t) {
    case "WALLET":
      return showWallet(e,c);

    case "HISTORY":
      return history(e,c);

    case "BUY":
      return createOrder(e,c,id);

    case "DROP":
      return dropCheckout(e,c,id);

    case "ORDERS":
      return orderList(e,c);

    case "ORDER":
      return orderDetails(e,c,id);

    case "CANCEL":
      return send(e,c,"Cancel this demo order?",[[
        b("Confirm",`D:CANCELYES:${id}`),
        b("Back",`D:ORDER:${id}`)
      ]]);

    case "CANCELYES":
      return orderUpdate(e,c,id,"CANCELLED",false);

    case "RESELLER":
      return resellerMenu(e,c);

    case "APPLY":
      return resellerApply(e,c);

    case "NEWS":
      return news(e,c);

    case "ABOUT":
      return send(e,c,
        `Kavxy ${VERSION}\nDEMO ONLY\n`+
        "No real money or game fulfillment.",
        [homeRow()]
      );

    default:
      return home(e,c,u);
  }
}

// NEW UPDATE HANDLER

async function handle(e,x) {
  const m=x.message;

  if(m?.chat?.type==="private" &&
     m.from &&
     String(m.chat.id)===String(m.from.id)) {

    const c=m.chat.id;
    const u=m.from;

    const command=String(m.text||"")
      .trim().split(/\s+/)[0].split("@")[0];

    if(command==="/admin") {
      if(!isAdmin(e,c))
        await send(e,c,"Access denied.");
      else
        await adminMenu(e,c);

      return true;
    }

    if(["/start","/wallet","/orders"].includes(command)) {
      const customer=await register(e,u);

      if(customer.status!=="ACTIVE") {
        await send(e,c,"Account unavailable.");
        return true;
      }

      if(command==="/wallet")
        await showWallet(e,c);
      else if(command==="/orders")
        await orderList(e,c);
      else
        await home(e,c,u);

      return true;
    }

    const reply=m.reply_to_message;

    const marker=String(reply?.text||"")
      .split("\n")[0];

    const markers=[
      "DEMO_RESELLER_APPLY",
      "DEMO_ANNOUNCEMENT",
      "DEMO_PROMOTION",
      "DEMO_EXPENSE"
    ];

    if(
      reply?.from?.is_bot &&
      String(reply.from.id)===
        String(e.BOT_TOKEN).split(":")[0] &&
      markers.includes(marker)
    ) {
      if(!reply.date ||
         Date.now()/1000-reply.date>900) {
        await send(e,c,"Input expired.");
        return true;
      }

      const text=String(m.text||"").trim();

      if(marker==="DEMO_RESELLER_APPLY") {
        const customer=await register(e,u);

        if(customer.status==="ACTIVE")
          await saveReseller(e,c,text);
        else
          await send(e,c,"Account unavailable.");

      } else if(isAdmin(e,c)) {
        if(marker==="DEMO_EXPENSE") {
          await saveExpense(e,c,text,x.update_id);
        } else {
          await saveAnnouncement(e,c,
            marker==="DEMO_PROMOTION"?
              "PROMOTION":"ANNOUNCEMENT",
            text,x.update_id
          );
        }
      }

      return true;
    }

    return false;
  }

  const cb=x.callback_query;

  if(!cb ||
     cb.message?.chat?.type!=="private" ||
     !cb.from ||
     String(cb.message.chat.id)!==String(cb.from.id))
    return false;

  const a=String(cb.data||"");

  if(
    a!=="HOME" &&
    a!=="ADMIN_HOME" &&
    !a.startsWith("D:") &&
    !a.startsWith("VC:") &&
    !a.startsWith("PL:") &&
    !a.startsWith("P:")
  ) return false;

  try {
    await tg(e,"answerCallbackQuery",{
      callback_query_id:cb.id
    });
  } catch {}

  const c=cb.message.chat.id;
  const u=cb.from;

  if(a==="ADMIN_HOME" || a.startsWith("D:A:")) {
    if(!isAdmin(e,c)) {
      await send(e,c,"Access denied.");
      return true;
    }

    if(a==="ADMIN_HOME")
      await adminMenu(e,c);
    else
      await adminAction(e,c,a);

    return true;
  }

  const customer=await register(e,u);

  if(customer.status!=="ACTIVE") {
    await send(e,c,"Account unavailable.");
    return true;
  }

  if(a==="HOME") {
    await home(e,c,u);

  } else if(a.startsWith("VC:")) {
    await checkout(e,c,a,cb.message.edit_date || cb.message.date);

  } else if(a.startsWith("PL:")) {
    const [,gid,page]=a.split(":");
    await packagePage(e,c,gid,Number(page));

  } else if(a.startsWith("P:")) {
    await showPackage(e,c,a.slice(2));

  } else {
    await customerAction(e,c,u,a);
  }

  return true;
}

// HEALTH CHECK

async function health(request,e,ctx) {
  const response=await legacy.fetch(request,e,ctx);

  const old=await response.json();

  const checks={
    orderSystem:"SELECT id,status,payment_status FROM orders LIMIT 1",
    walletSystem:"SELECT user_id,balance,mode FROM wallets LIMIT 1",
    transactionSystem:"SELECT id,amount,order_id FROM transactions LIMIT 1",
    resellerSystem:"SELECT user_id,status FROM resellers LIMIT 1",
    announcementSystem:"SELECT id,message,status FROM announcements LIMIT 1",
    expenseSystem:"SELECT id,amount FROM expenses LIMIT 1",
    reportSystem:"SELECT report_date,sent_at FROM daily_reports LIMIT 1",
    checkoutSystem:"SELECT id,claim,expires_at FROM demo_checkout LIMIT 1",
    deliverySystem:"SELECT kind,item_id,status FROM demo_delivery LIMIT 1"
  };

  const states={};

  for(const [name,sql] of Object.entries(checks)) {
    try {
      await q(e,sql).first();
      states[name]="Ready";
    } catch {
      states[name]="Not ready";
    }
  }

  const success=old.success===true &&
    Object.values(states).every(v=>v==="Ready");

  return Response.json({
    ...old,
    ...states,
    success,
    version:VERSION,
    baseVersion:old.version,
    reportSchedule:"22:00 Asia/Yangon",
    mode:"DEMO"
  },{
    status:success?200:503,
    headers:{"Cache-Control":"no-store"}
  });
}

// CLOUDFLARE WORKER ENTRYPOINT

export default {
  async fetch(request,e,ctx) {
    const p=new URL(request.url).pathname;

    if(p==="/health")
      return health(request,e,ctx);

    if(p==="/webhook" &&
       request.method==="POST" &&
       e.WEBHOOK_SECRET &&
       request.headers.get(
         "X-Telegram-Bot-Api-Secret-Token"
       )===e.WEBHOOK_SECRET) {
      try {
        const update=await request.clone().json();

        if(await handle(e,update))
          return new Response("OK");

      } catch {
        console.error("V6.2.17 processing failed");

        return new Response(
          "Processing failed",{status:500}
        );
      }
    }

    return legacy.fetch(request,e,ctx);
  },

  async scheduled(controller,e,ctx) {
    if(controller.cron==="30 15 * * *") {
      ctx.waitUntil(
        dailyReport(e,controller.scheduledTime)
      );
    }
  }
};
