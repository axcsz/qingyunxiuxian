import fs from "node:fs";
import path from "node:path";

const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
const rawDomain = process.env.CUSTOM_DOMAIN?.trim() ?? "";

if (!token) {
  throw new Error("Missing CLOUDFLARE_API_TOKEN secret.");
}
if (!accountId) {
  throw new Error("Missing CLOUDFLARE_ACCOUNT_ID secret.");
}

const DB_NAME = "moyuan-xiantu-db";
const KV_TITLE = "moyuan-xiantu-kv";

async function cfRequest(endpoint, options = {}) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}${endpoint}`;
  const resp = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });
  const data = await resp.json();
  if (!resp.ok || !data?.success) {
    const errText = JSON.stringify(data?.errors ?? data);
    throw new Error(`Cloudflare API error on ${endpoint}: ${resp.status} ${errText}`);
  }
  return data;
}

async function ensureD1Database() {
  const listResp = await cfRequest(`/d1/database?name=${encodeURIComponent(DB_NAME)}`);
  const existing = (listResp.result ?? []).find((db) => db.name === DB_NAME);
  if (existing?.uuid) {
    console.log(`Found existing D1 database "${DB_NAME}": ${existing.uuid}`);
    return existing.uuid;
  }

  const createResp = await cfRequest("/d1/database", {
    method: "POST",
    body: JSON.stringify({ name: DB_NAME }),
  });
  const createdId = createResp.result?.uuid;
  if (!createdId) {
    throw new Error("Failed to create D1 database: missing uuid in response.");
  }
  console.log(`Created new D1 database "${DB_NAME}": ${createdId}`);
  return createdId;
}

async function ensureKVNamespace() {
  let page = 1;
  while (page <= 10) {
    const listResp = await cfRequest(`/storage/kv/namespaces?page=${page}&per_page=100`);
    const items = listResp.result ?? [];
    const existing = items.find((ns) => ns.title === KV_TITLE);
    if (existing?.id) {
      console.log(`Found existing KV namespace "${KV_TITLE}": ${existing.id}`);
      return existing.id;
    }
    const totalPages = listResp.result_info?.total_pages ?? 1;
    if (page >= totalPages || items.length === 0) break;
    page += 1;
  }

  const createResp = await cfRequest("/storage/kv/namespaces", {
    method: "POST",
    body: JSON.stringify({ title: KV_TITLE }),
  });
  const createdId = createResp.result?.id;
  if (!createdId) {
    throw new Error("Failed to create KV namespace: missing id in response.");
  }
  console.log(`Created new KV namespace "${KV_TITLE}": ${createdId}`);
  return createdId;
}

function normalizeCustomDomain(input) {
  if (!input) return "";
  const cleaned = input
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .trim();
  if (!cleaned) return "";
  if (!/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleaned)) {
    throw new Error(`Invalid CUSTOM_DOMAIN format: "${input}"`);
  }
  return cleaned;
}

async function main() {
  const [d1Id, kvId] = await Promise.all([ensureD1Database(), ensureKVNamespace()]);
  const customDomain = normalizeCustomDomain(rawDomain);

  const wranglerPath = path.resolve(process.cwd(), "wrangler.toml");
  let content = fs.readFileSync(wranglerPath, "utf8");
  content = content.replace("__D1_DATABASE_ID__", d1Id).replace("__KV_NAMESPACE_ID__", kvId);

  if (customDomain) {
    content = content.replace(
      "# __CUSTOM_DOMAIN_ROUTES__",
      `routes = [{ pattern = "${customDomain}", custom_domain = true }]`
    );
    console.log(`Configured custom domain route: ${customDomain}`);
  } else {
    content = content.replace("# __CUSTOM_DOMAIN_ROUTES__\n", "");
    console.log("CUSTOM_DOMAIN not set; deploying to default *.workers.dev subdomain.");
  }

  fs.writeFileSync(wranglerPath, content, "utf8");
  console.log("Updated wrangler.toml successfully.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
