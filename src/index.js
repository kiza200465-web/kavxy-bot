export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/") {
      return new Response(
        "Kavxy V6 Cloudflare Online",
        {
          headers: {
            "Content-Type": "text/plain; charset=utf-8"
          }
        }
      );
    }

    if (url.pathname === "/health") {
      try {
        await env.DB.prepare("SELECT 1").first();

        return Response.json({
          success: true,
          project: "Kavxy V6",
          platform: "Cloudflare Workers",
          database: "Connected",
          mode: "DEMO"
        });
      } catch {
        return Response.json({
          success: false,
          database: "Connection failed"
        }, { status: 503 });
      }
    }

    return new Response("Not Found", {
      status: 404
    });
  }
};
