const { spawnSync } = require("node:child_process");
const path = require("node:path");

// chokidar may invoke its command through Windows PowerShell 5, which cannot
// parse &&. Run the two npm builds sequentially without shell chaining there.
for (const script of ["build:standalone", "build:public"]) {
  const result = spawnSync("npm", ["run", script], {
    cwd: path.resolve(__dirname, ".."),
    stdio: "inherit",
    shell: process.platform === "win32"
  });
  if (result.error) console.error(result.error.message);
  if (result.error || result.status !== 0) process.exit(result.status || 1);
}
