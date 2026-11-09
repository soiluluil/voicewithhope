/**
 * Voice With Hope - Broadcast Scheduler
 *
 * Deploy this file as a Cloudflare Worker and add a Cron Trigger:
 *   * * * * *   (every minute)
 *
 * Worker secrets:
 *   BACKEND_API_URL          e.g. https://your-api.example.com
 *   BROADCAST_SCHEDULER_SECRET  same 32+ character secret configured in backend/.env
 */
export default {
  async scheduled(controller, env, ctx) {
    const base = (env.BACKEND_API_URL || "").replace(/\/+$/, "");
    if (!base || !env.BROADCAST_SCHEDULER_SECRET) {
      console.error("Missing BACKEND_API_URL or BROADCAST_SCHEDULER_SECRET.");
      return;
    }

    const response = await fetch(`${base}/api/internal/broadcasts/process-schedule`, {
      method: "POST",
      headers: {
        "X-Scheduler-Secret": env.BROADCAST_SCHEDULER_SECRET,
        "Content-Type": "application/json"
      }
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Broadcast scheduler failed (${response.status}): ${body.slice(0, 500)}`);
    }

    const result = await response.json();
    console.log("Broadcast scheduler result:", JSON.stringify(result));
  },

  async fetch(request) {
    return new Response("Voice With Hope broadcast scheduler is running.", {
      headers: { "content-type": "text/plain; charset=utf-8" }
    });
  }
};
