import { webcrypto } from "node:crypto";
import readline from "node:readline/promises";

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const enc = new TextEncoder();

const b64 = (b) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "");

const unb64 = (s) =>
  Uint8Array.from(
    atob(
      s.replace(/-/g, "+").replace(/_/g, "/") +
      "===".slice((s.length + 3) % 4)
    ),
    c => c.charCodeAt(0)
  );

const stored = await rl.question("Production hash (local only): ");
const password = await rl.question("Original password (local only): ");

try {
  const [scheme, n, salt, digest] = stored.trim().split("$");

  const key = await webcrypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = new Uint8Array(
    await webcrypto.subtle.deriveBits({
      name: "PBKDF2",
      hash: "SHA-256",
      salt: unb64(salt),
      iterations: Number(n)
    }, key, 256)
  );

  console.log(
    "Exact Worker helper verification:",
    scheme === "pbkdf2_sha256" && b64(bits) === digest
  );
} catch {
  console.log("Verification test failed.");
}

rl.close();