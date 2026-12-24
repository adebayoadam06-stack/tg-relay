import { authorize } from "./auth.js";

export default {
  async fetch(request, env) {
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
    }
    if (!env.BOT_TOKEN || !env.CHAT_ID || !env.RELAY_KEYS) {
      return new Response("Configuration error", { status: 500 });
    }
    if (!authorize(request.headers.get("Authorization"), env.RELAY_KEYS)) {
      return new Response("Unauthorized", { status: 401 });
    }
    let file;
    try {
      file = (await request.formData()).get("document");
    } catch {
      return new Response("Invalid upload", { status: 400 });
    }
    if (!(file instanceof File)) return new Response("Invalid document", { status: 400 });

    const body = new FormData();
    body.set("chat_id", env.CHAT_ID);
    body.set("document", file);
    try {
      const response = await fetch(
        "https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendDocument",
        { method: "POST", body, redirect: "error" }
      );
      if (response.ok && (await response.json()).ok === true) return new Response("OK");
    } catch {
      // Upstream errors can contain the credential-bearing URL.
    }
    return new Response("Upstream error", { status: 502 });
  },
};
