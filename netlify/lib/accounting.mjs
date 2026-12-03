
import {
  getCompletedOrders
} from "./orders.mjs";

import {
  getExpenseSummary
} from "./expenses.mjs";

const TIMEZONE = "Asia/Yangon";
const DAY_MS = 86400000;
const OFFSET_MS = 390 * 60000;

function requireAdmin(userId) {
  if (
    !process.env.ADMIN_ID ||
    String(userId) !== String(process.env.ADMIN_ID)
  ) {
    throw new Error("Access denied");
  }
}

// Myanmar business day:
// Previous day 10 PM to current day 10 PM
export function getBusinessDayPeriod(
  reference = new Date()
) {
  const now = new Date(reference);

  if (!Number.isFinite(now.getTime())) {
    throw new Error("Invalid date");
  }

  const local = new Date(
    now.getTime() + OFFSET_MS
  );

  let end = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate(),
    22, 0, 0, 0
  ) - OFFSET_MS;

  if (now.getTime() < end) {
    end -= DAY_MS;
  }

  return {
    startTime: new Date(
      end - DAY_MS
    ).toISOString(),

    endTime: new Date(end).toISOString(),

    timezone: TIMEZONE
  };
}

// Current unfinished business day
export function getCurrentBusinessPeriod(
  reference = new Date()
) {
  const now = new Date(reference);

  const previous =
    getBusinessDayPeriod(now);

  return {
    startTime: previous.endTime,
    endTime: now.toISOString(),
    timezone: TIMEZONE
  };
}

// Create empty sales bucket
function createBucket() {
  return {
    orders: 0,
    quantity: 0,
    sales: 0,
    knownCost: 0,
    knownGrossProfit: 0,
    unknownCostOrders: 0
  };
}

// Update sales bucket
function addToBucket(bucket, order) {
  bucket.orders++;
  bucket.quantity += order.quantity;
  bucket.sales += order.totalPrice;

  if (order.totalCost === null) {
    bucket.unknownCostOrders++;
  } else {
    bucket.knownCost += order.totalCost;

    bucket.knownGrossProfit +=
      order.totalPrice - order.totalCost;
  }
}

// Finalize totals
function finalizeBucket(bucket) {
  return {
    ...bucket,

    totalCost:
      bucket.unknownCostOrders > 0
        ? null
        : bucket.knownCost,

    grossProfit:
      bucket.unknownCostOrders > 0
        ? null
        : bucket.knownGrossProfit
  };
}

// Group sales by field
function groupSales(orders, getKey) {
  const groups = new Map();

  for (const order of orders) {
    const key = String(
      getKey(order) || "UNKNOWN"
    );

    if (!groups.has(key)) {
      groups.set(key, createBucket());
    }

    addToBucket(groups.get(key), order);
  }

  return [...groups.entries()]
    .map(([name, bucket]) => ({
      name,
      ...finalizeBucket(bucket)
    }))
    .sort((a, b) => b.sales - a.sales);
}

// Validate completed order accounting data
function validateOrder(order) {
  if (
    !Number.isSafeInteger(order.quantity) ||
    order.quantity < 1 ||
    !Number.isSafeInteger(order.totalPrice) ||
    order.totalPrice <= 0
  ) {
    throw new Error("Invalid order accounting data");
  }

  if (
    order.totalCost !== null &&
    (
      !Number.isSafeInteger(order.totalCost) ||
      order.totalCost < 0
    )
  ) {
    throw new Error("Invalid order cost data");
  }
}

// Generate accounting report
export async function generateSalesReport(
  adminId,
  startTime,
  endTime
) {
  requireAdmin(adminId);

  const orders = await getCompletedOrders(
    adminId,
    startTime,
    endTime
  );

  const expenses = await getExpenseSummary(
    adminId,
    startTime,
    endTime
  );

  const bucket = createBucket();

  for (const order of orders) {
    validateOrder(order);
    addToBucket(bucket, order);
  }

  const totals = finalizeBucket(bucket);

  const netProfit =
    totals.grossProfit === null
      ? null
      : totals.grossProfit -
        expenses.totalExpenses;

  const profitMargin =
    netProfit === null ||
    totals.sales === 0
      ? null
      : (netProfit / totals.sales) * 100;

  return {
    mode: "DEMO",
    currency: "MMK",
    timezone: TIMEZONE,

    startTime,
    endTime,

    totalOrders: totals.orders,
    totalQuantity: totals.quantity,
    totalSales: totals.sales,

    totalCost: totals.totalCost,
    grossProfit: totals.grossProfit,

    knownCost: totals.knownCost,
    knownGrossProfit: totals.knownGrossProfit,
    unknownCostOrders: totals.unknownCostOrders,

    totalExpenses: expenses.totalExpenses,
    expenseCount: expenses.expenseCount,

    netProfit,
    profitMargin,

    byAccount: groupSales(
      orders,
      o => o.accountRole
    ),

    byGame: groupSales(
      orders,
      o => o.gameName
    ),

    byPackage: groupSales(
      orders,
      o => `${o.gameName} / ${o.packageName}`
    ),

    byPayment: groupSales(
      orders,
      o => o.paymentMethod
    ),

    expensesByCategory:
      expenses.byCategory,

    generatedAt: new Date().toISOString()
  };
}

// Format currency
function money(value) {
  if (value === null) {
    return "Unknown";
  }

  return `${value.toLocaleString("en-US")} Ks`;
}

// Format Myanmar date and time
function formatDate(value) {
  return new Intl.DateTimeFormat(
    "en-GB",
    {
      timeZone: TIMEZONE,
      dateStyle: "medium",
      timeStyle: "short"
    }
  ).format(new Date(value));
}

// Telegram report text
export function formatSalesReport(report) {
  const lines = [
    "📊 KAVXY DAILY SALES REPORT",
    "━━━━━━━━━━━━━━━━━━━━",
    "",
    "Simulation Only",
    "",
    `From: ${formatDate(report.startTime)}`,
    `To: ${formatDate(report.endTime)}`,
    "Timezone: Myanmar (MMT)",
    "",
    "💰 FINANCIAL SUMMARY",
    "",
    `Completed Orders: ${report.totalOrders}`,
    `Packages Sold: ${report.totalQuantity}`,
    "",
    `Total Sales: ${money(report.totalSales)}`,
    `Total Cost: ${money(report.totalCost)}`,
    `Gross Profit: ${money(report.grossProfit)}`,
    `Expenses: ${money(report.totalExpenses)}`,
    `Net Profit: ${money(report.netProfit)}`,
    "",
    "👥 ACCOUNT SALES"
  ];

  for (const group of report.byAccount) {
    lines.push(
      `${group.name}: ${money(group.sales)}`
    );
  }

  lines.push("", "🎮 GAME SALES");

  for (const group of report.byGame) {
    lines.push(
      `${group.name}: ${money(group.sales)}`
    );
  }

  lines.push("", "💳 PAYMENT METHODS");

  for (const group of report.byPayment) {
    lines.push(
      `${group.name}: ${money(group.sales)}`
    );
  }

  if (report.unknownCostOrders > 0) {
    lines.push(
      "",
      "⚠️ Missing cost information",
      `Orders: ${report.unknownCostOrders}`,
      "Final profit cannot be calculated."
    );
  }

  lines.push(
    "",
    "━━━━━━━━━━━━━━━━━━━━",
    "KAVXY ACCOUNTING SYSTEM"
  );

  return lines.join("\n");
}

// Accounting admin keyboard
export function buildAccountingMenu(adminId) {
  requireAdmin(adminId);

  return {
    inline_keyboard: [
      [{
        text: "📅 Current Business Day",
        callback_data: "AC:TODAY"
      }],
      [{
        text: "📋 Last Daily Report",
        callback_data: "AC:DAILY"
      }],
      [{
        text: "📆 Weekly Report",
        callback_data: "AC:WEEKLY"
      }],
      [{
        text: "🗓 Monthly Report",
        callback_data: "AC:MONTHLY"
      }],
      [{
        text: "👤 Customer Sales",
        callback_data: "AC:CUSTOMERS"
      }],
      [{
        text: "🏪 Reseller Sales",
        callback_data: "AC:RESELLERS"
      }],
      [{
        text: "🎮 Game Sales",
        callback_data: "AC:GAMES"
      }],
      [{
        text: "💳 Payment Report",
        callback_data: "AC:PAYMENTS"
      }],
      [{
        text: "💸 Expense Management",
        callback_data: "AC:EXPENSES"
      }],
      [{
        text: "⏰ Auto Daily Report",
        callback_data: "AC:AUTO"
      }],
      [{
        text: "⬅️ Back to Admin",
        callback_data: "AC:BACK"
      }]
    ]
  };
}
  
