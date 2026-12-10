import { createHash, randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { workspaceLogoDirectory, workspaces, type WorkspaceSession } from "./connection";
import { workspaceInitials } from "./issueBranding";
import type { Workspace, WorkspaceRef } from "./workspaceStore";

const formats: Record<string, { extension: string; matches: (bytes: Buffer) => boolean }> = {
  "image/png": {
    extension: ".png",
    matches: (bytes) => bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a",
  },
  "image/jpeg": {
    extension: ".jpg",
    matches: (bytes) => bytes.subarray(0, 3).toString("hex") === "ffd8ff",
  },
  "image/gif": {
    extension: ".gif",
    matches: (bytes) => /^(GIF87a|GIF89a)$/.test(bytes.toString("ascii", 0, 6)),
  },
  "image/webp": {
    extension: ".webp",
    matches: (bytes) => bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP",
  },
  "image/svg+xml": {
    extension: ".svg",
    matches: (bytes) =>
      /^\s*(?:<\?xml[^?]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(bytes.toString("utf8", 0, 1024)),
  },
};
const maxLogoBytes = 1024 * 1024;
const logoSize = 96;
const cornerRadius = 20;
const fallbackColors = ["#6759D1", "#3D619C", "#22746D", "#3C7548", "#867113", "#97492E", "#983F69", "#665374"];

function svgLength(value: string | undefined, fallback: number) {
  const units: Record<string, number> = { "": 1, px: 1, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, pt: 96 / 72, pc: 16 };
  const match = value?.trim().match(/^(\d*\.?\d+(?:e[+-]?\d+)?)([a-z]*)$/i);
  const length = Number(match?.[1]) * units[match?.[2]?.toLowerCase() ?? ""];
  return Number.isFinite(length) && length > 0 ? length : fallback;
}

function normalizeSvgLogo(image: Buffer) {
  // CoreSVG renders embedded vectors at their own viewport size.
  return Buffer.from(
    image
      .toString("utf8")
      .replace(
        /^(\s*(?:<\?xml[^?]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*)<svg\b((?:[^>"']|"[^"]*"|'[^']*')*)>/i,
        (_root, prefix: string, attributes: string) => {
          const viewport = new Map<string, string>();
          const preserved = attributes.replace(
            /\s+([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,
            (attribute, name: string, doubleQuoted?: string, singleQuoted?: string) => {
              const key = name.toLowerCase();
              if (key !== "width" && key !== "height" && key !== "viewbox" && key !== "preserveaspectratio")
                return attribute;
              viewport.set(key, doubleQuoted ?? singleQuoted ?? "");
              return "";
            },
          );
          const box =
            viewport
              .get("viewbox")
              ?.trim()
              .split(/[\s,]+/)
              .map(Number) ?? [];
          const viewBox =
            box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0
              ? box.join(" ")
              : `0 0 ${svgLength(viewport.get("width"), 300)} ${svgLength(viewport.get("height"), 150)}`;
          const selfClosing = preserved.trimEnd().endsWith("/");
          const otherAttributes = selfClosing ? preserved.trimEnd().slice(0, -1) : preserved;
          return `${prefix}<svg${otherAttributes} width="${logoSize}" height="${logoSize}" viewBox="${viewBox}" preserveAspectRatio="xMidYMid slice"${selfClosing ? "/>" : ">"}`;
        },
      ),
  );
}

function roundedLogo(image: Buffer, mimeType: string) {
  const sized = mimeType === "image/svg+xml" ? normalizeSvgLogo(image) : image;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${logoSize}" height="${logoSize}" viewBox="0 0 ${logoSize} ${logoSize}">
  <defs><clipPath id="rounded"><rect width="${logoSize}" height="${logoSize}" rx="${cornerRadius}"/></clipPath></defs>
  <image width="${logoSize}" height="${logoSize}" preserveAspectRatio="xMidYMid slice" clip-path="url(#rounded)" xlink:href="data:${mimeType};base64,${sized.toString("base64")}"/>
</svg>`;
}

async function queryLogo(session: WorkspaceSession) {
  const { data } = await session.graphQLClient.rawRequest<
    {
      organization: { id: string; logoUrl?: string | null };
    },
    Record<string, never>
  >("query WorkspaceLogo { organization { id logoUrl } }");
  if (data?.organization.id.toLowerCase() !== session.workspace.id) return null;
  const logoUrl = data.organization.logoUrl ?? null;
  await workspaces.saveLogo(session.workspace, logoUrl).catch(() => {});
  return logoUrl;
}

async function readCachedLogo(directory: string, digest: string) {
  for (const [mimeType, { extension, matches }] of Object.entries(formats)) {
    const image = await readFile(join(directory, digest + extension)).catch(() => undefined);
    if (image && image.byteLength <= maxLogoBytes && matches(image)) return { image, mimeType };
  }
}

async function downloadLogo(url: URL) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5_000), redirect: "error" });
  const mimeType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  const format = formats[mimeType];
  if (!response.ok || !format || !response.body || Number(response.headers.get("content-length")) > maxLogoBytes) {
    return undefined;
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxLogoBytes) return undefined;
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const image = Buffer.concat(chunks);
  return format.matches(image) ? { image, mimeType } : undefined;
}

async function saveIcon(
  workspace: WorkspaceRef,
  filename: string,
  render: (directory: string) => string | undefined | Promise<string | undefined>,
) {
  const directory = workspaceLogoDirectory(workspace);
  const path = join(directory, filename);
  if ((await stat(path).catch(() => undefined))?.isFile()) return pathToFileURL(path).href;

  const svg = await render(directory);
  if (!svg || !(await workspaces.isConnected(workspace))) return undefined;
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, `${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, svg, { mode: 0o600 });
    await rename(temporary, path);
    if (!(await workspaces.isConnected(workspace))) {
      await rm(directory, { force: true, recursive: true });
      return undefined;
    }
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
  return pathToFileURL(path).href;
}

function logoAsset(source?: string | null) {
  if (!source) return undefined;
  let url: URL;
  try {
    url = new URL(source);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.username || url.password) return undefined;
  // Files in Linear storage keep the same path when their signatures change.
  const asset = url.origin === "https://uploads.linear.app" ? `${url.origin}${url.pathname}` : source;
  const digest = createHash("sha256").update(asset).digest("hex");
  return { url, digest, filename: `${digest}-rounded.svg` };
}

async function saveImage(workspace: WorkspaceRef, source: string) {
  const asset = logoAsset(source);
  if (!asset) return undefined;
  const { url, digest, filename } = asset;
  return saveIcon(workspace, filename, async (directory) => {
    const logo = (await readCachedLogo(directory, digest)) ?? (await downloadLogo(url));
    return logo && roundedLogo(logo.image, logo.mimeType);
  });
}

function fallbackAsset(workspace: Workspace) {
  const hash = createHash("sha256").update(workspace.id).digest().readUInt32BE(0);
  const color = fallbackColors[hash % fallbackColors.length];
  const initials = workspaceInitials(workspace.name);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${logoSize}" height="${logoSize}" viewBox="0 0 ${logoSize} ${logoSize}">
  <rect width="${logoSize}" height="${logoSize}" rx="${cornerRadius}" fill="${color}"/>
  <text x="48" y="63" font-family="sans-serif" font-size="42" font-weight="600" text-anchor="middle" fill="white">${initials}</text>
</svg>`;
  const digest = createHash("sha256").update(svg).digest("hex");
  return { svg, filename: `initials-${digest}.svg` };
}

function saveFallbackIcon(workspace: Workspace) {
  const { svg, filename } = fallbackAsset(workspace);
  return saveIcon(workspace, filename, () => svg);
}

function cachedIconUrl(directory: string, filename: string) {
  const path = join(directory, filename);
  try {
    return statSync(path, { throwIfNoEntry: false })?.isFile() ? pathToFileURL(path).href : undefined;
  } catch {
    return undefined;
  }
}

export function readCachedWorkspaceImages(workspace: Workspace) {
  const directory = workspaceLogoDirectory(workspace);
  const logo = logoAsset(workspace.logoUrl);
  return {
    logo: logo && cachedIconUrl(directory, logo.filename),
    fallback: cachedIconUrl(directory, fallbackAsset(workspace).filename),
  };
}

export async function loadWorkspaceLogo(session: WorkspaceSession) {
  const source = await queryLogo(session).catch(() => session.workspace.logoUrl);
  return source ? saveImage(session.workspace, source).catch(() => undefined) : undefined;
}

export async function loadWorkspaceImages(session: WorkspaceSession) {
  const [logo, fallback] = await Promise.all([
    loadWorkspaceLogo(session),
    saveFallbackIcon(session.workspace).catch(() => undefined),
  ]);
  return { logo, fallback };
}
