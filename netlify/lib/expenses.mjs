
import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

const db = getStore({
  name: "kavxy-v6-expenses",
  consistency: "strong"
});

const CATEGORIES = [
  "SERVER",
  "ADVERTISING",
  "SERVICE",
  "MAINTENANCE",
  "OTHER"
];

function requireAdmin(userId) {
  if (
    !process.env.ADMIN_ID ||
    String(userId) !== String(process.env.ADMIN_ID)
  ) {
    throw new Error("Access denied");
  }
}

function expenseKey(expenseId) {
  const id = String(expenseId || "");

  if (!/^EX-[a-zA-Z0-9-]{1,40}$/.test(id)) {
    throw new Error("Invalid expense ID");
  }

  return `expense-${id}`;
}

// Add demo expense
export async function addExpense(
  adminId,
  data
) {
  requireAdmin(adminId);

  const category = String(
    data.category || "OTHER"
  );

  if (!CATEGORIES.includes(category)) {
    throw new Error("Invalid category");
  }

  const amount = Number(data.amount);

  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    amount > 1000000000
  ) {
    throw new Error("Invalid amount");
  }

  const description = String(
    data.description || ""
  ).trim().slice(0, 200);

  if (!description) {
    throw new Error("Description required");
  }

  const now = new Date().toISOString();

  const expense = {
    expenseId:
      `EX-${randomUUID().slice(0, 16)}`,

    category,
    description,
    amount,

    currency: "MMK",
    mode: "DEMO",
    status: "ACTIVE",

    createdBy: String(adminId),
    createdAt: now,
    updatedAt: now
  };

  await db.setJSON(
    expenseKey(expense.expenseId),
    expense
  );

  return expense;
}

// Get expense details
export async function getExpense(
  expenseId,
  adminId
) {
  requireAdmin(adminId);

  return await db.get(
    expenseKey(expenseId),
    { type: "json" }
  );
}

// Void incorrect expense
export async function voidExpense(
  expenseId,
  adminId,
  reason
) {
  requireAdmin(adminId);

  const expense = await getExpense(
    expenseId,
    adminId
  );

  if (!expense) {
    throw new Error("Expense not found");
  }

  if (expense.status !== "ACTIVE") {
    throw new Error("Expense already voided");
  }

  const note = String(reason || "")
    .trim()
    .slice(0, 200);

  if (!note) {
    throw new Error("Reason required");
  }

  expense.status = "VOID";
  expense.voidReason = note;
  expense.voidedBy = String(adminId);
  expense.voidedAt = new Date().toISOString();
  expense.updatedAt = expense.voidedAt;

  await db.setJSON(
    expenseKey(expenseId),
    expense
  );

  return expense;
}

// List expenses by report period
export async function listExpenses(
  adminId,
  startTime,
  endTime
) {
  requireAdmin(adminId);

  const start = Date.parse(startTime);
  const end = Date.parse(endTime);

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start >= end
  ) {
    throw new Error("Invalid report period");
  }

  const expenses = [];

  for await (
    const page of db.list({
      prefix: "expense-",
      paginate: true
    })
  ) {
    for (const blob of page.blobs) {
      const expense = await db.get(
        blob.key,
        { type: "json" }
      );

      if (!expense) continue;

      const time = Date.parse(
        expense.createdAt
      );

      if (
        expense.mode === "DEMO" &&
        time >= start &&
        time < end
      ) {
        expenses.push(expense);
      }
    }
  }

  return expenses.sort(
    (a, b) =>
      new Date(b.createdAt) -
      new Date(a.createdAt)
  );
}

// Expense summary
export async function getExpenseSummary(
  adminId,
  startTime,
  endTime
) {
  const expenses = await listExpenses(
    adminId,
    startTime,
    endTime
  );

  const active = expenses.filter(
    e => e.status === "ACTIVE"
  );

  const byCategory = {};

  let total = 0;

  for (const expense of active) {
    total += expense.amount;

    byCategory[expense.category] =
      (byCategory[expense.category] || 0) +
      expense.amount;
  }

  return {
    totalExpenses: total,
    expenseCount: active.length,

    voidedCount: expenses.filter(
      e => e.status === "VOID"
    ).length,

    byCategory,
    currency: "MMK",
    mode: "DEMO"
  };
}

// Admin expense menu
export function buildExpenseMenu(adminId) {
  requireAdmin(adminId);

  return {
    inline_keyboard: [
      [{
        text: "➕ Add Expense",
        callback_data: "EX:ADD"
      }],
      [{
        text: "📋 Expense History",
        callback_data: "EX:HISTORY"
      }],
      [{
        text: "📊 Expense Summary",
        callback_data: "EX:SUMMARY"
      }],
      [{
        text: "⬅️ Back to Accounting",
        callback_data: "EX:BACK"
      }]
    ]
  };
}
