// Comprehensive tests for bootstrap.mjs: auto-download with fail-closed SHA-256 verification.
import assert from "node:assert";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { execFileSync, spawn } from "node:child_process";

import { ensureRilBinary, RilBootstrapError, RilClient, RilError, detectTarget } from "../src/index.mjs";

// Helper to create a tar.gz with a test binary
function createTestArchive(archivePath, binName = "ril") {
  const tmpDir = join(tmpdir(), `test-ril-${Date.now()}`);
  mkdirSync(tmpDir, { recursive: true });

  try {
    // Create a minimal test executable
    const testBinPath = join(tmpDir, binName);
    writeFileSync(testBinPath, "#!/bin/sh\necho 'test-ril-binary'\n", { mode: 0o755 });

    // Create tar.gz using the system tar command
    execFileSync("tar", ["-czf", archivePath, "-C", tmpDir, binName], { stdio: "pipe" });
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

// Helper to spawn a static HTTP server in a child process (avoids event-loop deadlock)
function spawnHttpServer(serverDir) {
  const serverCode = `
    const http = require("http");
    const fs = require("fs");
    const path = require("path");
    const serverDir = process.argv[1];
    const server = http.createServer((req, res) => {
      const filePath = path.join(serverDir, req.url.slice(1));
      if (fs.existsSync(filePath)) {
        res.writeHead(200);
        res.end(fs.readFileSync(filePath));
      } else {
        res.writeHead(404);
        res.end("Not Found");
      }
    });
    server.listen(0, "127.0.0.1", () => {
      console.log(server.address().port);
    });
  `;

  const child = spawn(process.execPath, ["-e", serverCode, serverDir], {
    stdio: ["ignore", "pipe", "pipe"]
  });

  return new Promise((resolve, reject) => {
    let output = "";
    child.stdout.on("data", (data) => {
      output += data.toString();
      const port = parseInt(output.trim(), 10);
      if (!isNaN(port)) {
        resolve({ child, port });
      }
    });

    child.stderr.on("data", (data) => {
      reject(new Error(`Server spawn error: ${data}`));
    });

    child.on("error", reject);
  });
}

test("bootstrap: happy path download, verify SHA-256, extract to cache, second call hits cache", async () => {
  // Set up a local HTTP server serving a test .tar.gz with SHA256SUMS.txt
  const serverDir = join(tmpdir(), `ril-test-server-${Date.now()}`);
  const cacheDir = join(tmpdir(), `ril-test-cache-${Date.now()}`);
  let serverChild = null;

  try {
    mkdirSync(serverDir, { recursive: true });

    // Use detectTarget to create platform-appropriate archive name
    const target = detectTarget();
    const archiveName = `ril-0.3.1-${target}.tar.gz`;
    const archivePath = join(serverDir, archiveName);
    createTestArchive(archivePath);

    // Compute SHA-256
    const archiveData = readFileSync(archivePath);
    const correctSha256 = createHash("sha256").update(archiveData).digest("hex");

    // Create SHA256SUMS.txt
    writeFileSync(join(serverDir, "SHA256SUMS.txt"), `${correctSha256}  ${archiveName}\n`);

    // Spawn HTTP server in child process (avoids event-loop deadlock with execFileSync curl)
    const { child, port } = await spawnHttpServer(serverDir);
    serverChild = child;
    const serverUrl = `http://127.0.0.1:${port}`;

    try {
      // Override environment variables and limit PATH to system binaries only
      const oldEnv = { ...process.env };
      process.env.RIL_CACHE_DIR = cacheDir;
      process.env.RIL_VERSION = "0.3.1";
      process.env.RIL_DOWNLOAD_BASE_URL = serverUrl;
      process.env.PATH = "/usr/bin:/bin"; // Keep only system binaries (curl, tar) but not user bins
      delete process.env.RIL_BIN;
      delete process.env.RIL_NO_AUTO_DOWNLOAD;

      try {
        // First call: download and cache
        const binPath1 = ensureRilBinary();
        assert.ok(existsSync(binPath1), "Binary should exist after download");
        assert.ok(binPath1.includes(cacheDir), "Binary should be in cache directory");

        // Second call: should hit cache without downloading again
        const binPath2 = ensureRilBinary();
        assert.strictEqual(binPath1, binPath2, "Second call should return same cached path");

      } finally {
        Object.assign(process.env, oldEnv);
      }

    } finally {
      if (serverChild) serverChild.kill();
    }

  } finally {
    rmSync(serverDir, { recursive: true, force: true });
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("bootstrap: tampered SHA-256 rejected cleanly, no cached binary", async () => {
  const serverDir = join(tmpdir(), `ril-test-server-${Date.now()}`);
  const cacheDir = join(tmpdir(), `ril-test-cache-${Date.now()}`);
  let serverChild = null;

  try {
    mkdirSync(serverDir, { recursive: true });

    // Use detectTarget to create platform-appropriate archive name
    const target = detectTarget();
    const archiveName = `ril-0.3.1-${target}.tar.gz`;
    const archivePath = join(serverDir, archiveName);
    createTestArchive(archivePath);

    // Compute correct SHA-256 and create tampered version
    const archiveData = readFileSync(archivePath);
    const correctSha256 = createHash("sha256").update(archiveData).digest("hex");
    const tamperedSha256 = correctSha256.slice(0, -1) + (correctSha256[correctSha256.length - 1] === "0" ? "1" : "0");

    // Create tampered SHA256SUMS.txt
    writeFileSync(join(serverDir, "SHA256SUMS.txt"), `${tamperedSha256}  ${archiveName}\n`);

    // Spawn HTTP server in child process (avoids event-loop deadlock with execFileSync curl)
    const { child, port } = await spawnHttpServer(serverDir);
    serverChild = child;
    const serverUrl = `http://127.0.0.1:${port}`;

    try {
      const oldEnv = { ...process.env };
      process.env.RIL_CACHE_DIR = cacheDir;
      process.env.RIL_VERSION = "0.3.1";
      process.env.RIL_DOWNLOAD_BASE_URL = serverUrl;
      process.env.PATH = "/usr/bin:/bin"; // Keep only system binaries
      delete process.env.RIL_BIN;
      delete process.env.RIL_NO_AUTO_DOWNLOAD;

      try {
        assert.throws(
          () => ensureRilBinary(),
          (err) => err instanceof RilBootstrapError && err.message.includes("SHA-256 mismatch"),
          "Should reject tampered checksum"
        );

        // Verify no binary was cached (use detectTarget for cache path check)
        const cachePath = join(cacheDir, "ril", "v0.3.1", target, "ril");
        assert.ok(!existsSync(cachePath), "Binary should not be cached after checksum failure");

      } finally {
        Object.assign(process.env, oldEnv);
      }

    } finally {
      if (serverChild) serverChild.kill();
    }

  } finally {
    rmSync(serverDir, { recursive: true, force: true });
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("bootstrap: missing checksum entry raises RilBootstrapError", () => {
  const cacheDir = join(tmpdir(), `ril-test-cache-${Date.now()}`);

  try {
    const oldEnv = { ...process.env };
    process.env.RIL_CACHE_DIR = cacheDir;
    process.env.RIL_VERSION = "0.3.1";
    process.env.RIL_DOWNLOAD_BASE_URL = "http://localhost:9999/nonexistent";
    process.env.PATH = "/usr/bin:/bin"; // Keep only system binaries
    delete process.env.RIL_BIN;
    delete process.env.RIL_NO_AUTO_DOWNLOAD;

    try {
      assert.throws(
        () => ensureRilBinary(),
        (err) => err instanceof RilBootstrapError,
        "Should fail when download fails"
      );
    } finally {
      Object.assign(process.env, oldEnv);
    }

  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("bootstrap: RIL_NO_AUTO_DOWNLOAD=1 refuses to download", () => {
  const cacheDir = join(tmpdir(), `ril-test-cache-${Date.now()}`);

  try {
    const oldEnv = { ...process.env };
    process.env.RIL_CACHE_DIR = cacheDir;
    process.env.RIL_NO_AUTO_DOWNLOAD = "1";
    process.env.RIL_VERSION = "0.3.1";
    process.env.PATH = "/usr/bin:/bin"; // Keep only system binaries
    delete process.env.RIL_BIN;

    try {
      assert.throws(
        () => ensureRilBinary(),
        (err) => err instanceof RilBootstrapError && err.message.includes("not found"),
        "Should refuse to auto-download when disabled"
      );
    } finally {
      Object.assign(process.env, oldEnv);
    }

  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("bootstrap: explicit bin path does not trigger auto-download", () => {
  // This preserves existing test behavior
  const bogusPath = "/nonexistent/ril-binary-that-does-not-exist";

  assert.throws(
    () => {
      const client = new RilClient({ bin: bogusPath });
      client.spec(); // Try to run it
    },
    (err) => err instanceof RilError && err.message.includes("cannot run"),
    "Explicit bogus path should raise RilError when actually used"
  );
});

test("bootstrap: RIL_BIN env var does not trigger auto-download", () => {
  const oldEnv = { ...process.env };
  process.env.RIL_BIN = "/nonexistent/ril-from-env";

  try {
    assert.throws(
      () => {
        const client = new RilClient();
        client.spec();
      },
      (err) => err instanceof RilError && err.message.includes("cannot run"),
      "RIL_BIN set to nonexistent path should raise RilError when used"
    );
  } finally {
    Object.assign(process.env, oldEnv);
  }
});
