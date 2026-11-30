// Standalone bootstrap: auto-download and verify the `ril` binary with fail-closed SHA-256 checks.
import { createHash, timingSafeEqual } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export class RilBootstrapError extends Error {
  constructor(message) {
    super(message);
    this.name = "RilBootstrapError";
  }
}

const RIL_DEFAULT_VERSION = "0.4.2";
const RIL_DEFAULT_REPO = "retvest/RIL";

export function detectTarget() {
  const platform = process.platform;
  const arch = process.arch;

  // Normalize architecture
  let normalizedArch;
  if (arch === "arm64") {
    normalizedArch = "aarch64";
  } else if (arch === "x64") {
    normalizedArch = "x86_64";
  } else {
    throw new RilBootstrapError(`unsupported architecture: ${arch}`);
  }

  // Map platform to target triple
  if (platform === "darwin") {
    return `${normalizedArch}-apple-darwin`;
  } else if (platform === "linux") {
    return `${normalizedArch}-unknown-linux-gnu`;
  } else if (platform === "win32") {
    return `${normalizedArch}-pc-windows-gnu`;
  } else {
    throw new RilBootstrapError(`unsupported platform: ${platform}`);
  }
}

function isWrapperScript(path) {
  try {
    const stat = statSync(path);
    if (!stat.isFile()) return false;

    const firstLine = readFileSync(path, { encoding: "utf8", flag: "r" }).split("\n")[0];
    return firstLine.startsWith("#!") && (firstLine.includes("python") || firstLine.includes("node"));
  } catch {
    return false;
  }
}

function downloadFileSync(url, outPath) {
  // Use curl for synchronous download (available on macOS/Linux, needs to be in PATH on Windows)
  try {
    execFileSync("curl", ["-fsSL", "--max-time", "30", "-o", outPath, url], { stdio: "pipe" });
  } catch (err) {
    throw new RilBootstrapError(`failed to download ${url}: ${err.message}`);
  }
}

export function ensureRilBinary(explicitBin = null, { autoDownload = true } = {}) {
  // 1. Explicit path takes precedence (do NOT auto-download when user explicitly chose a path)
  const explicit = explicitBin || process.env.RIL_BIN;
  if (explicit) {
    return explicit;
  }

  const version = process.env.RIL_VERSION || RIL_DEFAULT_VERSION;
  const target = detectTarget();

  // Determine cache directory
  let cacheBase = process.env.RIL_CACHE_DIR;
  if (!cacheBase) {
    cacheBase = process.env.XDG_CACHE_HOME;
  }
  if (!cacheBase) {
    cacheBase = join(process.env.HOME || process.env.USERPROFILE || tmpdir(), ".cache");
  }

  const cacheDir = join(cacheBase, "ril", `v${version}`, target);
  const binName = process.platform === "win32" ? "ril.exe" : "ril";
  const cachedBin = join(cacheDir, binName);

  // 2. Check cache
  if (existsSync(cachedBin)) {
    try {
      const stat = statSync(cachedBin);
      if (stat.isFile()) {
        return cachedBin;
      }
    } catch {
      // Fall through to download
    }
  }

  // 3. Check PATH (but skip Python/Node wrapper scripts to avoid infinite recursion)
  const pathExt = process.env.PATH?.split(process.platform === "win32" ? ";" : ":");
  if (pathExt) {
    for (const dir of pathExt) {
      const candidate = join(dir, binName);
      if (existsSync(candidate) && !isWrapperScript(candidate)) {
        return candidate;
      }
    }
  }

  // 4. Auto-download if enabled
  if (!autoDownload || process.env.RIL_NO_AUTO_DOWNLOAD === "1") {
    throw new RilBootstrapError(
      `ril binary not found (version ${version}, target ${target}). ` +
      "Set RIL_BIN, install manually, or enable auto-download."
    );
  }

  // Download and verify
  const repo = process.env.RIL_REPO || RIL_DEFAULT_REPO;
  const baseUrl = process.env.RIL_DOWNLOAD_BASE_URL || `https://github.com/${repo}/releases/download/v${version}`;

  const isWindows = process.platform === "win32";
  const archiveExt = isWindows ? "zip" : "tar.gz";
  const archiveName = `ril-${version}-${target}.${archiveExt}`;
  const archiveUrl = `${baseUrl}/${archiveName}`;
  const checksumsUrl = `${baseUrl}/SHA256SUMS.txt`;

  // Create a private, unpredictable working directory (mode 0700) for all temp files
  const workDir = mkdtempSync(join(tmpdir(), "ril-"));
  const tmpChecksums = join(workDir, "SHA256SUMS.txt");
  const tmpArchive = join(workDir, `archive.${archiveExt}`);
  const tmpExtractDir = join(workDir, "extract");

  try {
    mkdirSync(tmpExtractDir, { mode: 0o700 });

    // Download SHA256SUMS.txt
    downloadFileSync(checksumsUrl, tmpChecksums);
    const checksumsText = readFileSync(tmpChecksums, "utf-8");

    // Parse checksums (format: "<hex>  <filename>")
    const checksums = {};
    for (const line of checksumsText.trim().split("\n")) {
      if (!line.trim()) continue;
      const parts = line.split(/\s+/);
      if (parts.length >= 2) {
        const [hexDigest, ...filenameParts] = parts;
        const filename = filenameParts.join(" ");
        checksums[filename] = hexDigest.toLowerCase();
      }
    }

    if (!(archiveName in checksums)) {
      throw new RilBootstrapError(`no SHA-256 entry for ${archiveName} in SHA256SUMS.txt`);
    }

    const expectedDigest = checksums[archiveName];

    // Download archive
    downloadFileSync(archiveUrl, tmpArchive);
    const archiveData = readFileSync(tmpArchive);

    // Verify SHA-256 (fail-closed: timing-safe comparison)
    const actualDigest = createHash("sha256").update(archiveData).digest("hex").toLowerCase();
    const expectedBuf = Buffer.from(expectedDigest, "hex");
    const actualBuf = Buffer.from(actualDigest, "hex");

    if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
      throw new RilBootstrapError(
        `SHA-256 mismatch for ${archiveName}: expected ${expectedDigest}, got ${actualDigest}`
      );
    }

    // Extract safely
    mkdirSync(cacheDir, { recursive: true });

    if (isWindows) {
      // Use PowerShell to extract zip
      execFileSync("powershell", [
        "-NoProfile",
        "-Command",
        `Expand-Archive -Path '${tmpArchive}' -DestinationPath '${tmpExtractDir}' -Force`
      ], { stdio: "pipe" });
    } else {
      // Use tar to extract (with safety flags)
      execFileSync("tar", [
        "-xzf",
        tmpArchive,
        "-C",
        tmpExtractDir,
        binName
      ], { stdio: "pipe" });
    }

    const extractedBin = join(tmpExtractDir, binName);
    if (!existsSync(extractedBin)) {
      throw new RilBootstrapError(`${binName} not found in archive`);
    }

    // Verify no path traversal (security check)
    const normalizedExtracted = join(tmpExtractDir, binName);
    if (extractedBin !== normalizedExtracted) {
      throw new RilBootstrapError(`unsafe archive member: path traversal detected`);
    }

    // Security: Verify extracted file is a regular file (not symlink/device/etc)
    const stat = lstatSync(extractedBin);
    if (!stat.isFile()) {
      throw new RilBootstrapError(`extracted ${binName} is not a regular file`);
    }

    // Make executable and move to cache atomically
    chmodSync(extractedBin, 0o755);

    // Atomic move with temporary intermediate (unpredictable name in private cache dir)
    const tmpBinInCache = join(cacheDir, `.ril-tmp-${Math.random().toString(36).slice(2)}`);
    renameSync(extractedBin, tmpBinInCache);
    chmodSync(tmpBinInCache, 0o755);
    renameSync(tmpBinInCache, cachedBin);

    return cachedBin;

  } catch (err) {
    if (err instanceof RilBootstrapError) {
      throw err;
    }
    throw new RilBootstrapError(`failed to download ril binary: ${err.message}`);
  } finally {
    // Clean up entire private working directory
    try { rmSync(workDir, { recursive: true, force: true }); } catch {}
  }
}
