// Plays one scripted caller. Reads its orders as JSON on standard input:
// { token, port, logs, wavs: {name: path}, steps: [{ say, cutIn }], echo, noise, maxSeconds, out }
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const order = JSON.parse(fs.readFileSync(0, "utf8"));
const began = Date.now();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (ms, job) => Promise.race([job, wait(ms).then(() => null)]); // a hung browser must not hold up the rest

const site = http.createServer((req, res) => res.end(fs.readFileSync(path.join(here, "caller.html")))).listen(0, "127.0.0.1");
await new Promise((r) => site.once("listening", r));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--mute-audio"],
});
let seconds = 0;
let problem = "";
let calledLog;
const saidAt = [];
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${site.address().port}/`);
  await page.addScriptTag({ path: path.join(here, "node_modules/@twilio/voice-sdk/dist/twilio.min.js") });
  for (const [name, file] of Object.entries(order.wavs)) await page.evaluate((n, b) => load(n, b), name, fs.readFileSync(file).toString("base64"));
  await page.evaluate((t, e, n, p) => ring(t, e, n, p), order.token, order.echo, order.noise, order.params ?? {});
  const state = () => page.evaluate(() => window.state);
  while ((await state()) === "ringing" && Date.now() - began < 25000) await wait(100);
  if ((await state()) !== "open") throw new Error(`the call did not open: ${await state()}`);
  const opened = Date.now();

  // The server's log says when the line is speaking, so the caller takes turns like a person.
  const sid = await page.evaluate(() => call.parameters.CallSid);
  let log;
  const events = () => {
    log ??= fs.readdirSync(order.logs).filter((f) => f.startsWith("call-")).map((f) => path.join(order.logs, f)).find((f) => fs.statSync(f).birthtimeMs > began - 1000 && fs.readFileSync(f, "utf8").includes(sid));
    return log ? fs.readFileSync(log, "utf8").split("\n").slice(0, -1).map((l) => JSON.parse(l)) : [];
  };
  // Twilio leaves out "agentSpeaking on" for the greeting of a browser call, so turns are counted by their ends.
  const turnsEnded = () => events().filter((e) => e.name === "agentSpeaking" && e.value === "off").length;
  const speakingNow = () => {
    const last = events().filter((e) => e.name === "agentSpeaking" || e.name === "tokensPlayed").at(-1);
    return Boolean(last) && last.value !== "off";
  };
  // A call where nobody is getting anywhere is ended, not paid for.
  let count = 0;
  let moved = Date.now();
  const stuck = () => {
    const now = events().length;
    if (now !== count) [count, moved] = [now, Date.now()];
    if (Date.now() - moved > 15000) problem = "nothing happened for 15 seconds";
    return Boolean(problem);
  };
  const over = async () => stuck() || (await state()) !== "open" || Date.now() - opened > order.maxSeconds * 1000;
  for (const step of order.steps) {
    if (step.cutIn) {
      while (!(turnsEnded() >= step.cutIn.turn - 1 && speakingNow()) && !(await over())) await wait(50);
      await wait(step.cutIn.after * 1000);
    } else {
      // quiet: the line has spoken since the caller last did, and has been silent for a moment
      let still = 0;
      while (still < 9 && !(await over())) {
        still = turnsEnded() > (step.seen ?? 0) && !speakingNow() ? still + 1 : 0;
        await wait(100);
      }
    }
    if (await over()) break;
    const next = order.steps[order.steps.indexOf(step) + 1];
    if (next) next.seen = turnsEnded() + (step.cutIn ? 1 : 0); // a turn that is cut in on ends too
    const from = (Date.now() - opened) / 1000;
    const long = await page.evaluate((n) => say(n), step.say);
    saidAt.push([from, from + long]);
    await wait(long * 1000);
  }
  // Give the line time to answer the last words and hang up, then stop paying for silence.
  const spoken = Date.now();
  while (!(await over()) && Date.now() - spoken < 15000) await wait(200);
  seconds = (Date.now() - opened) / 1000;
  calledLog = log;
  await within(5000, page.evaluate(() => call.disconnect()).catch(() => {}));
  const tape = await within(10000, page.evaluate(() => recording()));
  if (!tape) problem ||= "the recording was empty";
  if (order.out && tape) fs.writeFileSync(order.out, Buffer.from(tape, "base64"));
} catch (error) {
  problem = String(error.message ?? error);
} finally {
  await within(5000, browser.close().catch(() => {}));
  browser.process()?.kill("SIGKILL"); // this script's own browser, if closing it did not work
  site.close();
}
console.log(JSON.stringify({ seconds: Math.round(seconds * 10) / 10, problem, saidAt, log: path.basename(calledLog ?? "") }));
process.exit(0);
