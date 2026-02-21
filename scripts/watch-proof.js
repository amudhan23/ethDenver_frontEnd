#!/usr/bin/env node
/**
 * watch-proof.js
 *
 * Watches the Rust host's output for a new proof_output.json and copies
 * JOURNAL_HEX / SEAL_HEX into packages/nextjs/public/proof_metadata.json
 * so the dashboard auto-fills the Submit Proof form.
 *
 * Usage:
 *   node scripts/watch-proof.js [--rust-output <path>]
 *
 * Default watched path: ../zkvm/host/target/release/proof_output.json
 * Override with: PROOF_OUTPUT_PATH env var or --rust-output flag
 */

const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const flagIdx = args.indexOf("--rust-output");
const rustOutputPath =
  flagIdx !== -1
    ? args[flagIdx + 1]
    : process.env.PROOF_OUTPUT_PATH ||
      path.resolve(__dirname, "..", "..", "zkvm", "host", "target", "release", "proof_output.json");

const frontendPublicDir = path.resolve(__dirname, "..", "packages", "nextjs", "public");
const metadataOutputPath = path.join(frontendPublicDir, "proof_metadata.json");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function normaliseHex(value) {
  if (typeof value !== "string") return null;
  return value.startsWith("0x") ? value : `0x${value}`;
}

function processProofFile(filePath) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch (err) {
    console.error(`[watch-proof] Could not read ${filePath}:`, err.message);
    return;
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    console.error("[watch-proof] proof_output.json is not valid JSON:", err.message);
    return;
  }

  // Support both snake_case and camelCase field names from the Rust host
  const journalHex =
    normaliseHex(data.journal_hex) ||
    normaliseHex(data.journalHex) ||
    normaliseHex(data.journal);

  const sealHex =
    normaliseHex(data.seal_hex) ||
    normaliseHex(data.sealHex) ||
    normaliseHex(data.seal);

  if (!journalHex || !sealHex) {
    console.warn(
      "[watch-proof] proof_output.json missing journal_hex or seal_hex fields.",
      "Keys found:",
      Object.keys(data).join(", "),
    );
    return;
  }

  const metadata = {
    journal_hex: journalHex,
    seal_hex: sealHex,
    generated_at: new Date().toISOString(),
    source_file: filePath,
  };

  ensureDir(frontendPublicDir);
  fs.writeFileSync(metadataOutputPath, JSON.stringify(metadata, null, 2));
  console.log(`[watch-proof] ✓ proof_metadata.json updated at ${new Date().toLocaleTimeString()}`);
  console.log(`              journal: ${journalHex.slice(0, 18)}…  seal: ${sealHex.slice(0, 18)}…`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
console.log("[watch-proof] DAO Sortition proof bridge starting…");
console.log(`[watch-proof] Watching: ${rustOutputPath}`);
console.log(`[watch-proof] Output:   ${metadataOutputPath}`);
console.log("");

// Process immediately if the file already exists
if (fs.existsSync(rustOutputPath)) {
  console.log("[watch-proof] Found existing proof file — processing immediately.");
  processProofFile(rustOutputPath);
}

// Watch the parent directory (more reliable than watching a single file)
const watchDir = path.dirname(rustOutputPath);
const watchFile = path.basename(rustOutputPath);

ensureDir(watchDir); // create dir if it doesn't exist yet (cargo hasn't run)

let debounceTimer = null;

try {
  fs.watch(watchDir, (eventType, filename) => {
    if (filename !== watchFile) return;
    // Debounce: cargo may write the file in chunks
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      console.log(`[watch-proof] Detected change in ${filename} (${eventType})`);
      processProofFile(rustOutputPath);
    }, 200);
  });
  console.log("[watch-proof] Watching for new proofs… (Ctrl+C to stop)\n");
} catch (err) {
  console.error("[watch-proof] fs.watch failed:", err.message);
  console.error(
    "[watch-proof] Tip: ensure the parent directory exists and try again after running `cargo build --release`.",
  );
  process.exit(1);
}
