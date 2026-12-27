import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, lstatSync } from "node:fs";
import { createHash } from "node:crypto";
const manifest = JSON.parse(
  readFileSync(new URL("../docs/source-manifest.json", import.meta.url)),
);
const changes = JSON.parse(
  readFileSync(new URL("../docs/extraction-changes.json", import.meta.url)),
);
test("复制清单可追踪，每个文件未改变或有明确适配记录", () => {
  assert.equal(manifest.files.length, 493);
  assert.equal(
    manifest.source_commit,
    "f5b839ce1db1fce361f76683c2e57a7a65bc1a4f",
  );
  assert.equal(manifest.source_mode, "fixed-git-commit");
  for (const file of manifest.files) {
    assert(
      !/(^|\/)(?:\.env(?:\.|$)|private[^/]*|secrets)(?:\/|$)/.test(file.source),
    );
    const path = new URL("../" + file.destination, import.meta.url);
    if (changes.removed_server_only_files.includes(file.destination)) {
      assert(!existsSync(path));
      continue;
    }
    assert(!lstatSync(path).isSymbolicLink());
    if (file.destination in changes.adapted_files) continue;
    assert.equal(
      createHash("sha256").update(readFileSync(path)).digest("hex"),
      file.sha256,
      file.destination,
    );
  }
});
test("静态构建不依赖源仓库路径或 Next 服务端", () => {
  const config = readFileSync(
    new URL("../vite.config.ts", import.meta.url),
    "utf8",
  );
  assert(config.includes("envDir: false"));
  assert(!config.includes("/home/"));
  assert(!config.includes("proxy:"));
  const pkg = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url)),
  );
  assert(!pkg.dependencies.next);
  assert(
    !Object.values(pkg.dependencies).some((v) => v.startsWith("workspace:")),
  );
});
test("初始响应只含合成值且没有硬编码外部服务 URL", () => {
  const contracts = JSON.parse(
    readFileSync(new URL("../src/demo/contracts.json", import.meta.url)),
  );
  assert.equal(contracts.length, 317);
  assert(
    contracts.every(
      (r) => r.path.startsWith("/v1/") || r.path.startsWith("/health/"),
    ),
  );
  assert(!JSON.stringify(contracts).includes("https://"));
});

test("新版来源必须包含最新布局、三库和默认问卷组件", () => {
  for (const path of [
    "apps/web/app/_components/teaching-console/teacher-panel.tsx",
    "apps/web/app/operator/teaching-workspace.module.css",
    "apps/web/app/operator/library-workflow.tsx",
    "apps/web/app/operator/student-management-panel.tsx",
    "apps/web/app/operator/exit-pulse-default-setting.tsx",
  ])
    assert(
      manifest.files.some((f) => f.source === path),
      path,
    );
  const pin = readFileSync(
    new URL("../src/demo/baseline.ts", import.meta.url),
    "utf8",
  );
  assert(pin.includes(manifest.source_commit));
});
