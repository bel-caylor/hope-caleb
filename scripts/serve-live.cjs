const liveServer = require("live-server");
const net = require("node:net");
const path = require("node:path");

// live-server otherwise silently chooses a random port when 5173 is occupied.
// That leaves the browser on an unrelated or cached preview.
const root = path.resolve(__dirname, "..", "dist-public");
const probe = net.createServer();
probe.once("error", (error) => {
  console.error(`Cannot start the wedding preview on port 5173: ${error.message}. Stop the other preview server and try again.`);
  process.exitCode = 1;
});
probe.listen(5173, "0.0.0.0", () => probe.close(() => liveServer.start({
  root,
  host: "0.0.0.0",
  port: 5173,
  open: false,
  watch: [root],
  logLevel: 2,
})));
