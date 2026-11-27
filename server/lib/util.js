// Petits outils partagés par toutes les démos (aucune dépendance).
import { exec } from "node:child_process";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function json(res, code, obj, headers = {}) {
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", ...headers });
  res.end(JSON.stringify(obj));
}

export function html(res, body) {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(body);
}

export async function readBody(req) {
  let data = "";
  for await (const chunk of req) data += chunk;
  try { return data ? JSON.parse(data) : {}; } catch { return {}; }
}

export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k) out[k] = decodeURIComponent(v.join("="));
  }
  return out;
}

// Couleurs de terminal
const C = { reset: "\x1b[0m", dim: "\x1b[2m", bold: "\x1b[1m", orange: "\x1b[38;5;208m", green: "\x1b[32m", red: "\x1b[31m", blue: "\x1b[34m", magenta: "\x1b[35m", cyan: "\x1b[36m", yellow: "\x1b[33m" };
export const color = (name, s) => `${C[name] || ""}${s}${C.reset}`;
export const time = () => new Date().toLocaleTimeString("fr-FR");

// Un serveur lancé par le load balancer s'arrête tout seul si le LB s'arrête
export function exitWithParent() {
  if (process.send) process.on("disconnect", () => process.exit(0));
}

