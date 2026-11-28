#!/usr/bin/env node
// Console entry point for `ril` command.
import { spawn } from "node:child_process";
import { ensureRilBinary } from "./bootstrap.mjs";

try {
  const binPath = ensureRilBinary();

  // Spawn the native binary with inherited stdio and pass through all arguments
  const child = spawn(binPath, process.argv.slice(2), {
    stdio: "inherit",
    windowsHide: true
  });

  child.on("error", (err) => {
    console.error(`ril: failed to spawn: ${err.message}`);
    process.exit(1);
  });

  child.on("exit", (code, signal) => {
    if (signal) {
      process.exit(128 + (signal === "SIGINT" ? 2 : 1));
    }
    process.exit(code ?? 1);
  });

} catch (err) {
  console.error(`ril: ${err.message}`);
  process.exit(1);
}
