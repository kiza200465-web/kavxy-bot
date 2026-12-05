// KAVXY V7.2.0
// CHECKOUT - PART 1

function q(e,sql,...args) {
  const s = e.DB.prepare(sql);
  return args.length ? s.bind(...args) : s;
}

const b = (text,callback_data) => ({
  text,callback_data
});

const METHODS = {
  KPAY:"KBZPay",
  WAVE:"WavePay",
  AYA:"AYA Pay"
};

const now = () =>
  Math.floor(Date.now()/1000);

const isAdmin = (e,c) =>
  !!e.ADMIN_ID &&
  String(e.ADMIN_ID) === String(c);

async function send(e,tg,c,text,k=[]) {
  return tg(e,"sendMessage",{
    chat_id:c,
    text,
    protect_content:true,
    reply_markup:{
      inline_keyboard:k
    }
  });
}

async function session(e,c,id) {
  return q(e,`
    SELECT *
    FROM checkout_sessions
    WHERE id=?
      AND customer_id=?
      AND stage!='DONE'
      AND updated_at>=?
  `,id,String(c),now()-1800).first();
}

async function startCheckout(e,tg,c,gid) {
  const g = await q(e,`
    SELECT id,name
    FROM games
    WHERE id=? AND active=1
  `,gid).first();

  if (!g) {
    return send(e,tg,c,
      "ဂိမ်း မရရှိနိုင်ပါ။"
    );
  }

  const id = crypto.randomUUID()
    .replace(/-/g,"").slice(0,16);

  await e.DB.batch([
    q(e,`
      DELETE FROM checkout_sessions
      WHERE customer_id=?
        AND stage!='DONE'
    `,String(c)),

    q(e,`
      INSERT INTO checkout_sessions
      (id,customer_id,game_id,stage,updated_at)
      VALUES (?,?,?,'METHOD',?)
    `,id,String(c),gid,now())
  ]);

  return send(e,tg,c,
    "💳 ငွေပေးချေမှုနည်းလမ်း\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `🎮 ဂိမ်း: ${g.name}\n\n` +
    "နည်းလမ်းတစ်ခု ရွေးချယ်ပါ။\n" +
    "ငွေပေးချေမှု မဖွင့်ရသေးပါ။",
    [
      [b("🔵 KBZPay","C72:M:"+id+":KPAY")],
      [b("🟡 WavePay","C72:M:"+id+":WAVE")],
      [b("🔴 AYA Pay","C72:M:"+id+":AYA")],
      [b("⬅️ ဂိမ်းများ","V7:GAMES")]
    ]
  );
}

async function chooseMethod(e,tg,c,id,method) {
  if (!Object.hasOwn(METHODS,method)) return;

  const s = await session(e,c,id);

  if (!s || s.stage !== "METHOD") return;

  const r = await q(e,`
    UPDATE checkout_sessions
    SET payment_method=?,
        stage='PACKAGE',
        updated_at=?
    WHERE id=? AND customer_id=?
      AND stage='METHOD'
  `,method,now(),id,String(c)).run();

  if (!r.meta.changes) return;

  const {results} = await q(e,`
    SELECT p.id,p.name
    FROM packages p
    JOIN games g ON g.id=p.game_id
    WHERE p.game_id=?
      AND p.active=1
      AND g.active=1
    ORDER BY p.customer_price
    LIMIT 30
  `,s.game_id).all();

  const k = results.map(p => [
    b("💎 "+p.name,"C72:P:"+id+":"+p.id)
  ]).filter(row =>
    new TextEncoder()
      .encode(row[0].callback_data).length<=64
  );

  k.push([
    b("🏠 ပင်မစာမျက်နှာ","V7:HOME")
  ]);

  return send(e,tg,c,
    "💎 Package ရွေးချယ်ပါ\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `💳 ${METHODS[method]}\n\n` +
    (results.length?
      "လိုအပ်သော Package ကို ရွေးချယ်ပါ။":
      "Package မရှိသေးပါ။"),
    k
  );
}

async function choosePackage(e,tg,c,id,pid) {
  const s = await session(e,c,id);

  if (!s || s.stage !== "PACKAGE") return;

  const p = await q(e,`
    SELECT p.id,p.name,g.server_required
    FROM packages p
    JOIN games g ON g.id=p.game_id
    WHERE p.id=? AND p.game_id=?
      AND p.active=1 AND g.active=1
  `,pid,s.game_id).first();

  if (!p) {
    return send(e,tg,c,
      "Package မရရှိနိုင်ပါ။"
    );
  }

  const r = await q(e,`
    UPDATE checkout_sessions
    SET package_id=?,
        stage='ID',
        updated_at=?
    WHERE id=? AND customer_id=?
      AND stage='PACKAGE'
  `,pid,now(),id,String(c)).run();

  if (!r.meta.changes) return;

  return tg(e,"sendMessage",{
    chat_id:c,
    protect_content:true,
    text:
      `KAVXY_C72_ID:${id}\n\n` +
      `💎 Package: ${p.name}\n\n` +
      "🆔 Game ID ထည့်ပေးပါ။\n\n" +
      (p.server_required?
        "ဥပမာ: 123456789 (1234)":
        "ဥပမာ: 123456789") +
      "\n\nPassword သို့မဟုတ် OTP မပို့ပါနှင့်။",
    reply_markup:{
      force_reply:true,
      selective:true
    }
  });
}

// CHECKOUT - PART 2

async function saveGameId(e,tg,m,id) {
  const c = m.chat.id;
  const s = await session(e,c,id);

  if (!s || s.stage !== "ID") return;

  const p = await q(e,`
    SELECT p.name AS package_name,
      g.name AS game_name,
      g.server_required
    FROM packages p
    JOIN games g ON g.id=p.game_id
    WHERE p.id=? AND p.game_id=?
      AND p.active=1 AND g.active=1
  `,s.package_id,s.game_id).first();

  if (!p) return;

  const input = String(m.text||"")
    .replace(/[၀-၉]/g,ch =>
      String(ch.charCodeAt(0)-0x1040)
    ).trim();

  const match = input.match(
    /^(\d{5,20})(?:\s*\((\d{1,10})\)|\s+(\d{1,10}))?$/
  );

  const uid = match?.[1];
  const sid = match?.[2] || match?.[3] || "";

  if (
    !uid ||
    (p.server_required && !sid)
  ) {
    return tg(e,"sendMessage",{
      chat_id:c,
      text:
        `KAVXY_C72_ID:${id}\n\n` +
        "❌ Game ID Format မမှန်ပါ။\n\n" +
        (p.server_required?
          "ဥပမာ: 123456789 (1234)":
          "ဥပမာ: 123456789"),
      reply_markup:{
        force_reply:true
      }
    });
  }

  const r = await q(e,`
    UPDATE checkout_sessions
    SET game_user_id=?,
        server_id=?,
        stage='PHOTO',
        updated_at=?
    WHERE id=? AND customer_id=?
      AND stage='ID'
  `,uid,sid,now(),id,String(c)).run();

  if (!r.meta.changes) return;

  return photoPrompt(e,tg,c,id);
}

async function photoPrompt(e,tg,c,id) {
  const s = await session(e,c,id);

  if (!s || s.stage !== "PHOTO") return;

  const p = await q(e,`
    SELECT p.name AS package_name,
      g.name AS game_name
    FROM packages p
    JOIN games g ON g.id=p.game_id
    WHERE p.id=? AND p.game_id=?
      AND p.active=1 AND g.active=1
  `,s.package_id,s.game_id).first();

  if (!p) return;

  const text =
    "🧾 ပြေစာပုံတင်ရန်\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `🎮 ဂိမ်း: ${p.game_name}\n` +
    `💎 Package: ${p.package_name}\n` +
    `🆔 User ID: ${s.game_user_id}\n` +
    `🌐 Server ID: ${s.server_id||"-"}\n` +
    `💳 Payment: ${METHODS[s.payment_method]}\n\n`;

  if (!isAdmin(e,c)) {
    return send(e,tg,c,
      text +
      "ငွေပေးချေမှုနှင့် ပြေစာလက်ခံမှု " +
      "မဖွင့်ရသေးပါ။",
      [[b("🏠 ပင်မစာမျက်နှာ","V7:HOME")]]
    );
  }

  return tg(e,"sendMessage",{
    chat_id:c,
    protect_content:true,
    text:
      `KAVXY_C72_PHOTO:${id}\n\n` +
      text +
      "📷 ဒီစာကို Reply လုပ်ပြီး ပုံတင်ပါ။\n\n" +
      "ကိုယ်ရေးအချက်အလက်မပါသော " +
      "နမူနာပုံသာ အသုံးပြုပါ။",
    reply_markup:{
      force_reply:true,
      selective:true
    }
  });
}

async function submitPhoto(e,tg,m,id) {
  const c = m.chat.id;

  if (!isAdmin(e,c)) return;

  const s = await session(e,c,id);

  if (!s || s.stage !== "PHOTO") return;

  const photo = m.photo?.at(-1);

  if (
    !photo?.file_id ||
    !photo?.file_unique_id
  ) {
    return photoPrompt(e,tg,c,id);
  }

  const oid = "KX-"+id;

  const rid = "RC-"+
    crypto.randomUUID().replace(/-/g,"");

  try {
    const result = await e.DB.batch([
      q(e,`
        INSERT INTO order_requests
        (id,customer_id,package_id,
         game_name,package_name,status)
        SELECT ?,s.customer_id,p.id,
          g.name,p.name,'REQUESTED'
        FROM checkout_sessions s
        JOIN packages p ON p.id=s.package_id
        JOIN games g ON g.id=s.game_id
          AND p.game_id=g.id
        WHERE s.id=? AND s.customer_id=?
          AND s.stage='PHOTO'
          AND p.active=1 AND g.active=1
      `,oid,id,String(c)),

      q(e,`
        INSERT INTO receipt_requests
        (id,order_id,customer_id,
         file_id,file_unique_id,status)
        SELECT ?,o.id,o.customer_id,
          ?,?,'PENDING'
        FROM order_requests o
        JOIN checkout_sessions s
          ON o.id=('KX-'||s.id)
        WHERE o.id=? AND o.customer_id=?
          AND s.stage='PHOTO'
      `,rid,photo.file_id,
        photo.file_unique_id,oid,String(c)),

      q(e,`
        UPDATE checkout_sessions
        SET stage='DONE',updated_at=?
        WHERE id=? AND customer_id=?
          AND stage='PHOTO'
          AND EXISTS (
            SELECT 1 FROM receipt_requests
            WHERE id=?
          )
      `,now(),id,String(c),rid)
    ]);

    if (
      !result[0].meta.changes ||
      !result[1].meta.changes ||
      !result[2].meta.changes
    ) {
      return send(e,tg,c,
        "အော်ဒါလက်ခံ၍ မရပါ။"
      );
    }

  } catch {
    return send(e,tg,c,
      "❌ ပုံတင်၍ မရပါ။\n" +
      "ပုံထပ်နေခြင်း သို့မဟုတ် " +
      "အော်ဒါသက်တမ်းကုန်ခြင်း ဖြစ်နိုင်ပါသည်။"
    );
  }

  const order = await q(e,`
    SELECT * FROM order_requests
    WHERE id=?
  `,oid).first();

  let delivered = false;

  try {
    await tg(e,"sendPhoto",{
      chat_id:e.ADMIN_ID,
      photo:photo.file_id,
      protect_content:true,
      caption:
        "🔔 အော်ဒါပုံအသစ် ရောက်ရှိပါသည်။\n" +
        "━━━━━━━━━━━━━━━━━━\n\n" +
        `📦 Order ID: ${oid}\n` +
        `👤 Customer: ${c}\n` +
        `🎮 Game: ${order.game_name}\n` +
        `💎 Package: ${order.package_name}\n` +
        `🆔 ID: ${s.game_user_id}\n` +
        `🌐 Server: ${s.server_id||"-"}\n` +
        `💳 Method: ${METHODS[s.payment_method]}\n\n` +
        "⏳ စစ်ဆေးနေဆဲ\n" +
        "ငွေလက်ခံရရှိကြောင်း အတည်မပြုရသေးပါ။",
      reply_markup:{
        inline_keyboard:[
          [
            b("✅ Approve","R7:YES:"+rid),
            b("❌ Reject","R7:NO:"+rid)
          ],
          [
            b("📋 ပြေစာများ","R7:ADMIN")
          ]
        ]
      }
    });

    delivered = true;

  } catch {
    console.error("Admin photo delivery failed");
  }

  return send(e,tg,c,
    "✅ ပုံလက်ခံရရှိပါပြီ။\n" +
    "━━━━━━━━━━━━━━━━━━\n\n" +
    `📦 Order ID: ${oid}\n` +
    "⏳ အခြေအနေ: စစ်ဆေးနေဆဲ\n\n" +
    (delivered?
      "Admin ဆီ ပုံပေးပို့ပြီးပါပြီ။":
      "Admin ဆီ အသိပေးချက် ပို့မရသေးပါ။"),
    [
      [b("📦 အော်ဒါများ","V7:ORDERS")],
      [b("🏠 ပင်မစာမျက်နှာ","V7:HOME")]
    ]
  );
}

// CHECKOUT - PART 3

export async function handleCheckout(e,x,tg) {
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

  const action = String(cb?.data||"");
  const reply = m?.reply_to_message;

  const botId = String(e.BOT_TOKEN||"")
    .split(":")[0];

  const validReply =
    reply?.from?.is_bot === true &&
    String(reply.from.id) === botId;

  const match = validReply ?
    String(reply.text||"").match(
      /^KAVXY_C72_(ID|PHOTO):([a-f0-9]{16})\n/
    ) : null;

  if (
    !action.startsWith("C72:") &&
    !action.startsWith("V7:G:") &&
    !action.startsWith("V7:P:") &&
    !action.startsWith("V7:REQ:") &&
    !match
  ) return false;

  const customer = await q(e,`
    SELECT status FROM customers
    WHERE user_id=?
  `,String(c)).first();

  if (
    customer &&
    customer.status !== "ACTIVE"
  ) return true;

  if (cb) {
    try {
      await tg(e,"answerCallbackQuery",{
        callback_query_id:cb.id
      });
    } catch {}
  }

  if (match) {
    const age = now()-reply.date;

    if (age<0 || age>1800) {
      await send(e,tg,c,
        "အချိန်ကုန်သွားပါပြီ။\n" +
        "/start မှ ပြန်စတင်ပါ။"
      );

      return true;
    }

    if (match[1]==="ID") {
      await saveGameId(e,tg,m,match[2]);
    }

    if (match[1]==="PHOTO") {
      await submitPhoto(e,tg,m,match[2]);
    }

    return true;
  }

  const a = action.split(":");

  if (a[0]==="V7" && a[1]==="G") {
    await startCheckout(e,tg,c,a[2]);
    return true;
  }

  if (a[0]==="V7") {
    await send(e,tg,c,
      "Menu အသစ်မှ ပြန်ရွေးချယ်ပါ။",
      [[b("🎮 ဂိမ်းများ","V7:GAMES")]]
    );

    return true;
  }

  switch(a[1]) {
    case "M":
      await chooseMethod(
        e,tg,c,a[2],a[3]
      );
      break;

    case "P":
      await choosePackage(
        e,tg,c,a[2],a[3]
      );
      break;

    case "PHOTO":
      await photoPrompt(e,tg,c,a[2]);
      break;
  }

  return true;
}

// END OF KAVXY CHECKOUT V7.2.0
