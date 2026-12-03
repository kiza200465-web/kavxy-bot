import {
  runDailyReport
} from "../lib/reports.mjs";

// UTC 15:30 = Myanmar 10:00 PM
export const config = {
  schedule: "30 15 * * *"
};

export default async function handler() {
  const enabled =
    process.env.DAILY_REPORT_ENABLED === "true";

  if (!enabled) {
    return new Response(
      "Daily report disabled",
      { status: 200 }
    );
  }

  const adminId = process.env.ADMIN_ID;

  if (
    !adminId ||
    !/^[1-9]\d{0,19}$/.test(adminId)
  ) {
    console.error(
      "Daily report: Admin ID missing or invalid"
    );

    return new Response(
      "Configuration error",
      { status: 500 }
    );
  }

  try {
    const result = await runDailyReport(
      adminId,
      new Date()
    );

    console.log(
      "Daily report result:",
      result
    );

    return new Response(
      JSON.stringify({
        success: result.success,
        reportId: result.reportId,
        skipped: result.skipped || false
      }),
      {
        status: result.success ? 200 : 500,

        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store"
        }
      }
    );

  } catch {
    console.error(
      "Daily report generation failed"
    );

    return new Response(
      "Daily report failed",
      { status: 500 }
    );
  }
}

