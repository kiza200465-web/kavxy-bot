// KAVXY V7.1.0
// RECEIPT SYSTEM - PART 1

function q(e, sql, ...args) {
  const s = e.DB.prepare(sql);
  return args.length ? s.bind(...args) : s;
}

const btn = (text, callback_data) => ({
  text, callback_data
});

const admin = (e,c) =>
  !!e.ADMIN_ID &&
  String(e.ADMIN_ID) === String(c);

const enabled = e =>
  e.RECEIPT_UPLOAD_ENABLED === "true";

const STATUS = {
  PENDING: "စစ်ဆေးနေဆဲ",
  APPROVED: "ပြေစာအတည်ပြုပြီး",
  REJECTED: "ငြင်းပယ်ထားသည်"
};

async function send(tg,e,c,text,k=[]) {
  return tg(e,"sendMessage",{
    chat_id:c,
    text,
    protect_content:true,
    reply_markup:{
      inline_keyboard:k
    }
  });
}

async function receiptList(e,tg,c) {
  const {results} = await q(e,`
    SELECT o.id,o.game_name,o.package_name,
      (
        SELECT r.status
        FROM receipt_requests r
        WHERE r.order_id=o.id
        ORDER BY r.rowid DESC
        LIMIT 1
      ) AS receipt_status
    FROM order_requests o
    WHERE o.customer_id=?
      AND o.status='ACCEPTED'
    ORDER BY o.created_at DESC
    LIMIT 10
  `,String(c)).all();

  const k = [];

  const text = results.map(o => {
    if (
      enabled(e) &&
      (!o.receipt_status ||
       o.receipt_status === "REJECTED")
    ) {
      k.push([
        btn(
          "🧾 "+o.package_name,
          "R7:UP:"+o.id
        )
      ]);
    }

    return `${o.id}\n` +
      `${o.game_name} - ${o.package_name}\n` +
      (STATUS[o.receipt_status] ||
        "ပြေစာမတင်ရသေးပါ။");
  }).join("\n\n");

  k.push([
    btn("🏠 ပင်မစာမျက်နှာ","V7:HOME")
  ]);

  return send(tg,e,c,
    "🧾 ပြေစာမှတ်တမ်း\n\n" +
    (text || "အော်ဒါမရှိသေးပါ။") +
    (!enabled(e) ?
      "\n\nပြေစာတင်ခြင်း မဖွင့်ရသေးပါ။" :
      ""),
    k
  );
}

async function uploadPrompt(e,tg,c,id) {
  if (!enabled(e))
    return send(tg,e,c,
      "ပြေစာတင်ခြင်း မဖွင့်ရသေးပါ။"
    );

  const o = await q(e,`
    SELECT id FROM order_requests
    WHERE id=? AND customer_id=?
      AND status='ACCEPTED'
  `,id,String(c)).first();

  if (!o)
    return send(tg,e,c,
      "အော်ဒါမတွေ့ပါ။"
    );

  return tg(e,"sendMessage",{
    chat_id:c,
    text:
      `KAVXY_RECEIPT:${id}\n\n` +
      "🧾 ပြေစာပုံကို ဒီစာအား Reply လုပ်ပြီး " +
      "တင်ပေးပါ။\n\n" +
      "OTP၊ Password၊ အကောင့်နံပါတ်အပြည့်နှင့် " +
      "မလိုအပ်သော ကိုယ်ရေးအချက်အလက်များ " +
      "မပါစေပါနှင့်။",
    protect_content:true,
    reply_markup:{
      force_reply:true,
      selective:true
    }
  });
}

async function upload(e,tg,m,id) {
  const c = m.chat.id;

  if (!enabled(e))
    return send(tg,e,c,
      "ပြေစာတင်ခြင်း မဖွင့်ရသေးပါ။"
    );

  const photo = m.photo?.at(-1);

  if (!photo?.file_id ||
      !photo?.file_unique_id)
    return send(tg,e,c,
      "ပြေစာကို ပုံအဖြစ် တင်ပေးပါ။"
    );

  const rid = "RC-" +
    crypto.randomUUID().replace(/-/g,"");

  const r = await q(e,`
    INSERT INTO receipt_requests
    (id,order_id,customer_id,
      file_id,file_unique_id)
    SELECT ?,id,customer_id,?,?
    FROM order_requests
    WHERE id=? AND customer_id=?
      AND status='ACCEPTED'
    ON CONFLICT DO NOTHING
  `,
    rid,
    photo.file_id,
    photo.file_unique_id,
    id,
    String(c)
  ).run();

  if (!r.meta.changes)
    return send(tg,e,c,
      "ပြေစာတင်၍ မရပါ။\n" +
      "ပြေစာတင်ပြီးသား သို့မဟုတ် " +
      "အော်ဒါမမှန်ခြင်း ဖြစ်နိုင်ပါသည်။"
    );

  try {
    await showReceipt(
      e,tg,e.ADMIN_ID,rid
    );
  } catch {
    console.error(
      "Admin receipt notification failed"
    );
  }

  return send(tg,e,c,
    "✅ ပြေစာပုံ လက်ခံရရှိပါပြီ။\n\n" +
    `📦 အော်ဒါ ID: ${id}\n` +
    "⏳ အခြေအနေ: စစ်ဆေးနေဆဲ\n\n" +
    "Admin မှ ပြေစာကို စစ်ဆေးပေးပါမည်။",
    [[btn("🧾 ပြေစာမှတ်တမ်း","R7:LIST")]]
  );
}

// RECEIPT SYSTEM - PART 2

async function showReceipt(e,tg,c,id) {
  if (!admin(e,c)) return;

  const o = await q(e,`
    SELECT r.*,o.game_name,o.package_name
    FROM receipt_requests r
    JOIN order_requests o
      ON o.id=r.order_id
    WHERE r.id=?
  `,id).first();

  if (!o)
    return send(tg,e,c,
      "ပြေစာရှာမတွေ့ပါ။"
    );

  const k = [];

  if (o.status === "PENDING") {
    k.push([
      btn("✅ အတည်ပြုရန်","R7:YES:"+id),
      btn("❌ ငြင်းပယ်ရန်","R7:NO:"+id)
    ]);
  }

  k.push([
    btn("📋 ပြေစာများ","R7:ADMIN")
  ]);

  return tg(e,"sendPhoto",{
    chat_id:c,
    photo:o.file_id,
    protect_content:true,
    caption:
      "🧾 KAVXY RECEIPT REVIEW\n\n" +
      `📦 အော်ဒါ: ${o.order_id}\n` +
      `🎮 ဂိမ်း: ${o.game_name}\n` +
      `💎 Package: ${o.package_name}\n` +
      `အခြေအနေ: ${STATUS[o.status]}\n\n` +
      "ပြေစာပုံသည် ငွေလက်ခံရရှိကြောင်း " +
      "အတည်ပြုချက် မဟုတ်ပါ။",
    reply_markup:{
      inline_keyboard:k
    }
  });
}

async function adminList(e,tg,c) {
  if (!admin(e,c)) return;

  const {results} = await q(e,`
    SELECT id,order_id
    FROM receipt_requests
    WHERE status='PENDING'
    ORDER BY created_at
    LIMIT 20
  `).all();

  const k = results.map(r => [
    btn(
      "🧾 "+r.order_id,
      "R7:VIEW:"+r.id
    )
  ]);

  return send(tg,e,c,
    results.length ?
      "👑 စစ်ဆေးရန် ပြေစာများ" :
      "စစ်ဆေးရန် ပြေစာမရှိပါ။",
    k
  );
}

async function review(e,tg,c,id,approve,mid) {
  if (!admin(e,c)) return;

  const next = approve ?
    "APPROVED" : "REJECTED";

  const r = await q(e,`
    UPDATE receipt_requests
    SET status=?,
        reviewed_at=CURRENT_TIMESTAMP,
        reviewed_by=?
    WHERE id=? AND status='PENDING'
  `,next,String(c),id).run();

  if (!r.meta.changes)
    return send(tg,e,c,
      "စစ်ဆေးပြီးသား ပြေစာဖြစ်ပါသည်။"
    );

  const o = await q(e,`
    SELECT * FROM receipt_requests
    WHERE id=?
  `,id).first();

  const text = approve ?
    "✅ ပြေစာအတည်ပြုမှု အောင်မြင်ပါသည်။\n\n" +
    `📦 အော်ဒါ ID: ${o.order_id}\n` +
    "🧾 ပြေစာ: အတည်ပြုပြီး\n\n" +
    "ငွေလက်ခံရရှိမှုနှင့် အော်ဒါပြီးစီးမှုကို " +
    "သီးခြားအတည်ပြုရန် လိုအပ်ပါသည်။\n\n" +
    "Kavxy Game Shop ကို အသုံးပြုသည့်အတွက် " +
    "ကျေးဇူးတင်ပါသည်။"
    :
    "❌ ပြေစာအတည်ပြုမှု မအောင်မြင်ပါ။\n\n" +
    `📦 အော်ဒါ ID: ${o.order_id}\n\n` +
    "ပြေစာကို ပြန်လည်စစ်ဆေးပေးပါ။";

  let delivered = true;

  try {
    await send(tg,e,o.customer_id,text,[
      [btn("🧾 ပြေစာမှတ်တမ်း","R7:LIST")]
    ]);
  } catch {
    delivered = false;
  }

  if (mid) {
    try {
      await tg(e,"editMessageReplyMarkup",{
        chat_id:c,
        message_id:mid,
        reply_markup:{
          inline_keyboard:[]
        }
      });
    } catch {}
  }

  return send(tg,e,c,
    "✅ ပြေစာအခြေအနေ ပြောင်းလဲပြီးပါပြီ။\n\n" +
    `Status: ${STATUS[next]}\n` +
    (delivered ?
      "Customer ဆီ Notification ပို့ပြီးပါပြီ။" :
      "Customer ဆီ Notification မပို့နိုင်ပါ။"),
    [[btn("📋 ပြေစာများ","R7:ADMIN")]]
  );
}

export async function handleReceipt(e,x,tg) {
  const m = x.message;
  const cb = x.callback_query;
  const chat = m?.chat || cb?.message?.chat;
  const from = m?.from || cb?.from;

  if (
    chat?.type !== "private" ||
    !from ||
    String(chat.id) !== String(from.id)
  ) return false;

  const c = chat.id;
  const action = String(cb?.data || "");
  const command = String(m?.text || "")
    .trim().split(/\s+/)[0].split("@")[0];

  const prompt = m?.reply_to_message;
  const botId = String(e.BOT_TOKEN || "")
    .split(":")[0];

  const match = String(prompt?.text || "")
    .match(/^KAVXY_RECEIPT:(KX-[a-f0-9]{16})\n/);

  const isUpload =
    !!match &&
    prompt?.from?.is_bot === true &&
    String(prompt.from.id) === botId;

  if (
    !action.startsWith("R7:") &&
    command !== "/receipt" &&
    command !== "/receipts" &&
    !isUpload
  ) return false;

  if (cb) {
    try {
      await tg(e,"answerCallbackQuery",{
        callback_query_id:cb.id
      });
    } catch {}
  }

  const customer = await q(e,`
    SELECT status FROM customers
    WHERE user_id=?
  `,String(c)).first();

  if (customer &&
      customer.status !== "ACTIVE")
    return true;

  if (command === "/receipt") {
    await receiptList(e,tg,c);
    return true;
  }

  if (command === "/receipts") {
    await adminList(e,tg,c);
    return true;
  }

  if (isUpload) {
    const age = Date.now()/1000 - prompt.date;

    if (age > 900 || age < 0) {
      await send(tg,e,c,
        "ပြေစာတင်ရန် အချိန်ကုန်သွားပါပြီ။\n" +
        "/receipt ပြန်ပို့ပါ။"
      );
    } else {
      await upload(e,tg,m,match[1]);
    }

    return true;
  }

  const a = action.split(":");

  switch(a[1]) {
    case "LIST":
      await receiptList(e,tg,c);
      break;

    case "UP":
      await uploadPrompt(e,tg,c,a[2]);
      break;

    case "ADMIN":
      await adminList(e,tg,c);
      break;

    case "VIEW":
      await showReceipt(e,tg,c,a[2]);
      break;

    case "YES":
      await review(
        e,tg,c,a[2],true,
        cb.message.message_id
      );
      break;

    case "NO":
      await review(
        e,tg,c,a[2],false,
        cb.message.message_id
      );
      break;
  }

  return true;
}
