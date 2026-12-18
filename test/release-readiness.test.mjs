import { existsSync, readFileSync } from "node:fs";
import { URL } from "node:url";
import { describe, expect, it } from "vitest";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const version = String(pkg.version ?? "");
const tag = `v${version}`;
const readme = readFileSync("README.md", "utf8");
const changelog = readFileSync("CHANGELOG.md", "utf8");
const migration = readFileSync("MIGRATION.md", "utf8");
const releasing = readFileSync("RELEASING.md", "utf8");
const hacs = JSON.parse(readFileSync("hacs.json", "utf8"));

describe("release readiness", () => {
  it("documents catalog installation and links the Marketplace button to this plugin", () => {
    const installation = readFileSync("docs/installation.md", "utf8");
    expect(readme).toContain("https://img.shields.io/badge/HACS-Default-41BDF5.svg");
    expect(readme).toContain("[![Marketplace](https://img.shields.io/badge/Home_Assistant-Marketplace-41BDF5?style=flat-square)](https://contributors.home-assistant.io/marketplace/)");
    for (const document of [readme, installation]) {
      expect(document).toContain("https://github.com/hacs/default/blob/master/plugin");
      expect(document).toContain("No custom repository is required.");
      expect(document).not.toMatch(/HACS[- ]Custom|Open custom repositories|as a custom \*\*Dashboard\*\*/);
      const button = document.match(/\[!\[Open in Home Assistant Marketplace\]\(([^)]+)\)\]\(([^)]+)\)/);
      expect(button).not.toBeNull();
      expect(button[1]).toBe("https://my.home-assistant.io/badges/marketplace_repository.svg");
      const target = new URL(button[2]);
      expect(target.origin).toBe("https://my.home-assistant.io");
      expect(target.pathname).toBe("/redirect/marketplace_repository/");
      expect(Object.fromEntries(target.searchParams)).toEqual({
        owner: "memphi2", repository: pkg.name, category: "plugin",
      });
    }
  });

  it("pins real HA frontend artifacts and tests both compatibility baselines", () => {
    const baselines = JSON.parse(readFileSync("test/fixtures/ha-frontends.json", "utf8"));
    expect(Object.keys(baselines)).toEqual(["minimum", "current"]);
    for (const baseline of Object.values(baselines)) {
      expect(baseline.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(new URL(baseline.url).hostname).toBe("files.pythonhosted.org");
      expect(baseline.url).toContain(`-${baseline.version}-`);
    }
    expect(readFileSync(".github/workflows/ci.yml", "utf8"))
      .toContain("baseline: [minimum, current]");
    expect(readFileSync(".github/workflows/release.yml", "utf8"))
      .toContain("npm run ha:components-smoke");
  });

  it("audits all locked dependencies on PRs, schedules and before releases", () => {
    const audit = readFileSync(".github/workflows/dependency-audit.yml", "utf8");
    const release = readFileSync(".github/workflows/release.yml", "utf8");
    expect(audit).toContain("pull_request:");
    expect(audit).toContain("schedule:");
    expect(audit).toContain("contents: read");
    for (const workflow of [audit, release]) {
      expect(workflow).toContain("npm audit --package-lock-only --audit-level=low");
      expect(workflow).not.toContain("continue-on-error");
    }
  });

  it("keeps semver and release documents aligned", () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(existsSync(`release-notes/${tag}.md`)).toBe(true);
    const notes = readFileSync(`release-notes/${tag}.md`, "utf8");
    expect(notes).toContain(`# DHE Connect Card ${tag}`);
    expect(readme).toContain(`[Latest release notes](release-notes/${tag}.md)`);
    expect(changelog).toMatch(
      new RegExp(`^##\\s+${escapeRegExp(version)}\\s+-\\s+\\d{4}-\\d{2}-\\d{2}`, "m"),
    );
  });

  it("keeps migration policy and release process docs in sync", () => {
    expect(migration).toContain("no longer applies legacy/fallback config migrations");
    expect(migration).toContain("device_id");
    expect(migration).toContain("Top-level `entity` is not migrated anymore");
    expect(migration).toContain("2.1.0");
    expect(releasing).toContain("release-notes/<tag>.md");
    expect(releasing).toContain("npm run check");
    expect(releasing).toContain("npm run render-smoke");
    expect(releasing).toContain("npm run release-archive-check");
    expect(hacs.homeassistant).toBe("2026.10.4");
  });

  it("keeps README screenshot references consistent with tracked assets", () => {
    const screenshotRefs = [...readme.matchAll(/assets\/screenshot[0-9-]*[^"\s]*\.png/g)].map(
      (match) => match[0],
    );
    expect(screenshotRefs.length).toBeGreaterThanOrEqual(4);
    for (const asset of new Set(screenshotRefs)) {
      expect(existsSync(asset), `missing screenshot asset ${asset}`).toBe(true);
    }
  });

  it("avoids stale references to the removed pre-v0.5 public history", () => {
    const docs = [readme, changelog, migration, releasing].join("\n");
    expect(docs).not.toMatch(/\bv0\.[0-4]\.\d+\b/);
  });
});

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
