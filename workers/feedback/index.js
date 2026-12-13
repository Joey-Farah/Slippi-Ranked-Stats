export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return corsResponse(null, 204);
    }

    if (request.method !== "POST") {
      return corsResponse("Method not allowed", 405);
    }

    const client = ipBucket(request.headers.get("CF-Connecting-IP") ?? "unknown");
    if (env.FEEDBACK_LIMITER && !(await env.FEEDBACK_LIMITER.limit({ key: client })).success) {
      return corsResponse("Too many messages, try again in a minute", 429);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return corsResponse("Invalid JSON", 400);
    }

    const name = (body.name ?? "").toString().trim().slice(0, 100);
    const message = (body.message ?? "").toString().trim().slice(0, 2000);
    const type = (body.type ?? "feedback").toString().trim();

    if (!message) {
      return corsResponse("Message is required", 400);
    }

    const color = type === "bug" ? 0xe74c3c : 0x7c3aed;
    const label = type === "bug" ? "Bug Report" : "Suggestion";

    const embed = {
      title: label,
      description: message,
      color,
      fields: name ? [{ name: "From", value: name, inline: true }] : [],
      timestamp: new Date().toISOString(),
      footer: { text: "Slippi Ranked Stats" },
    };

    const webhookUrl = type === "bug" ? env.DISCORD_BUG_WEBHOOK_URL : env.DISCORD_WEBHOOK_URL;
    if (!webhookUrl) {
      return corsResponse(`Missing secret: ${type === "bug" ? "DISCORD_BUG_WEBHOOK_URL" : "DISCORD_WEBHOOK_URL"}`, 500);
    }
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ embeds: [embed] }),
    });

    if (!res.ok) {
      return corsResponse("Failed to send to Discord", 502);
    }

    return corsResponse("ok", 200);
  },
};

// The rate-limit key for a client address: IPv4 as is, IPv6 by its /64, since one user is routinely
// handed a whole /64 and could otherwise use a fresh address per request. Same as billing's rateBucket.
function ipBucket(ip) {
  if (!ip.includes(":")) return ip;
  if (ip.includes(".")) return ip.slice(ip.lastIndexOf(":") + 1); // IPv4-mapped
  const [head, tail] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

function corsResponse(body, status) {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json",
  };
  return new Response(body ? JSON.stringify(body) : null, { status, headers });
}
