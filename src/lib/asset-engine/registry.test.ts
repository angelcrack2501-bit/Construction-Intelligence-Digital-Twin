import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "../prisma";
import { ensureAsset, registerAssetVersion, getLatestAssetVersion, listAssetVersions, listAssets } from "./registry";
import { computeChecksum } from "./checksum";

describe("Asset Engine registry (integration)", () => {
  const testKey = "test-asset-" + Date.now();
  const createdAssetIds: string[] = [];

  afterEach(async () => {
    while (createdAssetIds.length) {
      const id = createdAssetIds.pop()!;
      await prisma.assetVersion.deleteMany({ where: { assetId: id } });
      await prisma.asset.delete({ where: { id } }).catch(() => {});
    }
  });

  it("ensureAsset is idempotent — calling it twice returns the same row, not a duplicate", async () => {
    const first = await ensureAsset({ assetKey: testKey, name: "Test Asset", category: "test" });
    createdAssetIds.push(first.id);
    const second = await ensureAsset({ assetKey: testKey, name: "Test Asset", category: "test" });
    expect(second.id).toBe(first.id);

    const all = await listAssets();
    expect(all.filter((a) => a.assetKey === testKey)).toHaveLength(1);
  });

  it("registers version 1, then version 2 for a changed file, without touching version 1", async () => {
    await ensureAsset({ assetKey: testKey, name: "Test Asset", category: "test" });
    const asset = (await listAssets()).find((a) => a.assetKey === testKey)!;
    createdAssetIds.push(asset.id);

    const v1 = await registerAssetVersion({
      assetKey: testKey,
      source: "generated",
      format: "glb",
      filePath: "/models/test.glb",
      checksum: computeChecksum(Buffer.from("content-v1")),
      objectCount: 10,
    });
    expect(v1.version).toBe(1);

    const v2 = await registerAssetVersion({
      assetKey: testKey,
      source: "generated",
      format: "glb",
      filePath: "/models/test.glb",
      checksum: computeChecksum(Buffer.from("content-v2")),
      objectCount: 12,
    });
    expect(v2.version).toBe(2);

    const versions = await listAssetVersions(testKey);
    expect(versions.map((v) => v.version)).toEqual([1, 2]);
    expect(versions[0].objectCount).toBe(10); // v1 untouched
  });

  it("registering the SAME checksum again is a no-op — no duplicate version row", async () => {
    await ensureAsset({ assetKey: testKey, name: "Test Asset", category: "test" });
    const asset = (await listAssets()).find((a) => a.assetKey === testKey)!;
    createdAssetIds.push(asset.id);

    const checksum = computeChecksum(Buffer.from("unchanged-content"));
    const first = await registerAssetVersion({ assetKey: testKey, source: "generated", format: "glb", filePath: "/x.glb", checksum });
    const second = await registerAssetVersion({ assetKey: testKey, source: "generated", format: "glb", filePath: "/x.glb", checksum });

    expect(second.id).toBe(first.id);
    expect(second.version).toBe(1);
    const versions = await listAssetVersions(testKey);
    expect(versions).toHaveLength(1);
  });

  it("getLatestAssetVersion returns the highest version, and null for an unregistered key", async () => {
    await ensureAsset({ assetKey: testKey, name: "Test Asset", category: "test" });
    const asset = (await listAssets()).find((a) => a.assetKey === testKey)!;
    createdAssetIds.push(asset.id);

    await registerAssetVersion({ assetKey: testKey, source: "generated", format: "glb", filePath: "/x.glb", checksum: computeChecksum(Buffer.from("a")) });
    await registerAssetVersion({ assetKey: testKey, source: "generated", format: "glb", filePath: "/x.glb", checksum: computeChecksum(Buffer.from("b")) });

    const latest = await getLatestAssetVersion(testKey);
    expect(latest?.version).toBe(2);
    expect(await getLatestAssetVersion("nonexistent-key-xyz")).toBeNull();
  });
});

describe("computeChecksum", () => {
  it("is deterministic and content-sensitive", () => {
    const a = computeChecksum(Buffer.from("hello"));
    const b = computeChecksum(Buffer.from("hello"));
    const c = computeChecksum(Buffer.from("world"));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});
