import { spawnSync } from "node:child_process";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import type { BrowserContext, Locator, Page } from "../../../frontend/node_modules/@playwright/test/index.mjs";

const cadence = 60;
const frameTime = 1 / cadence;
const cursorId = "product-demo-cursor";
const pipPath = "M3 2L3 23L9.4 17.2L13.5 25L17.3 23.1L13.4 15.6L22.2 14.8Z";

// The cursor is a capture overlay. Pointer movement, hit testing, and clicks use Chromium.
export async function visualSetup(context: BrowserContext) {
  await context.addInitScript(({ id, path }) => {
    const install = () => {
      const style = document.createElement("style");
      style.textContent = `
        nextjs-portal, #__next-build-watcher { display: none !important; }
        #menu-gestao p.truncate.font-mono { visibility: hidden !important; }
      `;
      document.documentElement.append(style);
      const cursor = document.createElement("div");
      cursor.id = id;
      cursor.setAttribute("aria-hidden", "true");
      cursor.style.cssText = "position:fixed;inset:0 auto auto 0;z-index:2147483647;pointer-events:none;display:none;width:27px;height:29px;filter:drop-shadow(0 2px 3px #08110d70)";
      cursor.innerHTML = `<svg width="27" height="29" viewBox="0 0 27 29"><path d="${path}" fill="#08110D" stroke="#F0F1E9" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
      document.documentElement.append(cursor);
      document.addEventListener("mousemove", (event) => {
        cursor.style.display = "block";
        cursor.style.transform = `translate3d(${event.clientX - 3}px,${event.clientY - 2}px,0)`;
      }, { passive: true });
      document.addEventListener("mousedown", () => {
        cursor.animate([
          { scale: "1", offset: 0 }, { scale: ".8", offset: .37 }, { scale: "1", offset: 1 },
        ], { duration: 190, easing: "ease-out" });
      }, { passive: true });
    };
    if (document.documentElement) install();
    else document.addEventListener("DOMContentLoaded", install, { once: true });
  }, { id: cursorId, path: pipPath });
}

const cursorPosition = new WeakMap<Page, { x: number; y: number }>();

export async function park(page: Page, x = 0.17, y = 0.82) {
  const viewport = page.viewportSize()!;
  const position = { x: viewport.width * x, y: viewport.height * y };
  cursorPosition.set(page, position);
  await page.mouse.move(position.x, position.y);
}

export async function aim(page: Page, target: Locator, duration = 330) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error("O controle de gravação está fora da janela.");
  const end = { x: box.x + Math.min(box.width / 2, 90), y: box.y + box.height / 2 };
  const viewport = page.viewportSize()!;
  const start = cursorPosition.get(page) ?? { x: viewport.width * 0.16, y: viewport.height * 0.78 };
  const started = performance.now();
  for (let step = 1; step <= 18; step++) {
    const ordinary = step / 18;
    const progress = ordinary ** 2 * (3 - 2 * ordinary);
    const bend = Math.sin(Math.PI * progress) * Math.min(Math.abs(end.x - start.x) / 6, 30);
    await pause(Math.max(0, started + ordinary * duration - performance.now()));
    await page.mouse.move(start.x + (end.x - start.x) * progress, start.y + (end.y - start.y) * progress - bend);
  }
  cursorPosition.set(page, end);
}

export async function click(page: Page, target: Locator, duration = 320) {
  await aim(page, target, duration);
  const box = await target.boundingBox();
  if (!box) throw new Error("O controle de gravação está fora da janela.");
  await target.click({ delay: 65, position: { x: Math.min(box.width / 2, 90), y: box.height / 2 } });
}

export async function scroll(page: Page, y: number, duration = 630) {
  await page.evaluate(async ({ top, ms }) => {
    const origin = window.scrollY;
    if (ms === 0) {
      window.scrollTo(0, top);
      return;
    }
    const start = performance.now();
    await new Promise<void>((done) => {
      const animate = (now: number) => {
        const t = Math.min(1, (now - start) / ms);
        const eased = t < .5 ? 4 * t ** 3 : 1 - ((-2 * t + 2) ** 3) / 2;
        window.scrollTo(0, origin + (top - origin) * eased);
        if (t < 1) requestAnimationFrame(animate);
        else done();
      };
      requestAnimationFrame(animate);
    });
  }, { top: y, ms: duration });
}

export async function bring(page: Page, locator: Locator, padding = 120) {
  const top = await locator.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
  await scroll(page, Math.max(0, top - padding), 0);
}

export async function ready(page: Page, locator: Locator) {
  await locator.waitFor({ state: "visible" });
  await page.evaluate(async () => {
    await document.fonts.ready;
    const visible = [...document.images].filter((image) => {
      const box = image.getBoundingClientRect();
      return box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
    });
    await Promise.all(visible.map((image) => Promise.race([
      image.decode().catch(() => undefined),
      new Promise((done) => setTimeout(done, 1800)),
    ])));
  });
}

type Frame = { time: number; data: string };
type Shot = { name: string; duration: number; directory: string };
type ShotInfo = { duration: number; capturedSeconds: number; compositorFrames: number; sourceMotionFps: number | null; timestamps: number[] };

export class Recorder {
  private readonly shots = new Map<string, Shot[]>();
  private readonly folder: string;
  private readonly scenes: Set<string>;

  constructor(folder: string, scenes: Set<string>) {
    this.folder = folder;
    this.scenes = scenes;
  }

  wants(scene: string) {
    return this.scenes.has(scene);
  }

  async take(page: Page, scene: string, name: string, duration: number, perform = async () => {}) {
    if (!this.wants(scene)) {
      await perform();
      return;
    }
    await page.bringToFront();
    console.log(`${scene}/${name}`);
    const session = await page.context().newCDPSession(page);
    const frames: Frame[] = [];
    const snapshot = () => session.send("Page.captureScreenshot", { format: "jpeg", quality: 94, fromSurface: true });
    const opening = await snapshot();
    const started = Date.now();
    session.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      void session.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
      const time = (metadata.timestamp ?? Date.now() / 1000) - started / 1000;
      frames.push({ time: Math.max(0, time), data });
    });
    try {
      await session.send("Page.startScreencast", { format: "jpeg", quality: 94, everyNthFrame: 1 });
      await perform();
      await pause(Math.max(250, duration * 1000 - (Date.now() - started)));
    } finally {
      await session.send("Page.stopScreencast");
    }
    const elapsed = (Date.now() - started) / 1000;
    const closing = await snapshot();
    await session.detach();
    const plausible = frames.filter((frame) => frame.time <= elapsed + 0.02);
    if (!plausible.length) throw new Error(`Chromium não devolveu quadros para ${scene}/${name}.`);
    const directory = join(this.folder, "recordings", "raw", scene, name);
    await mkdir(directory, { recursive: true });
    const original = [{ time: 0, data: opening.data }, ...plausible, { time: elapsed, data: closing.data }];
    const filenames = original.map((_, index) => `frame-${String(index).padStart(4, "0")}.jpg`);
    const staleFrames = (await readdir(directory)).filter((file) => /^frame-\d{4,}\.jpg$/.test(file) && !filenames.includes(file));
    await Promise.all(staleFrames.map((file) => unlink(join(directory, file))));
    for (let offset = 0; offset < original.length; offset += 12) {
      await Promise.all(original.slice(offset, offset + 12).map((frame, index) =>
        writeFile(join(directory, filenames[offset + index]), Buffer.from(frame.data, "base64")),
      ));
    }
    const deltas = plausible.slice(1).map((frame, index) => frame.time - plausible[index].time);
    const motion = deltas.filter((delta) => delta >= .005 && delta < .12).sort((a, b) => a - b);
    const info: ShotInfo = {
      duration, capturedSeconds: elapsed, compositorFrames: plausible.length,
      sourceMotionFps: motion.length ? Number((1 / motion[Math.floor(motion.length / 2)]).toFixed(2)) : null,
      timestamps: original.map(({ time }) => time),
    };
    await writeFile(join(directory, "timestamps.json"), JSON.stringify(info, null, 2) + "\n");
    const previous = this.shots.get(scene) ?? [];
    this.shots.set(scene, [...previous, { name, duration, directory }]);
  }

  async finish(scene: string) {
    const shots = this.shots.get(scene);
    if (!shots?.length) return;
    const raw = join(this.folder, "recordings", "raw", scene);
    const output = join(this.folder, "public", "captures");
    await mkdir(output, { recursive: true });
    for (const shot of shots) await this.encode(shot);
    await writeFile(join(raw, "shots.ffconcat"), "ffconcat version 1.0\n" + shots.map(({ name }) =>
      `file '${name}/edited.mp4'`).join("\n") + "\n");
    const destination = join(output, `${scene}.mp4`);
    ffmpeg(["-f", "concat", "-safe", "0", "-i", "shots.ffconcat", "-c", "copy", "-movflags", "+faststart", destination], raw);
    console.log(`Pronto ${scene}.mp4`);
  }

  private async encode(shot: Shot) {
    const info = JSON.parse(await readFile(join(shot.directory, "timestamps.json"), "utf8")) as ShotInfo;
    const scale = shot.duration / info.capturedSeconds;
    const list = ["ffconcat version 1.0"];
    let current = 0;
    for (let index = 0; index < info.timestamps.length; index++) {
      const timestamp = Math.round(info.timestamps[index] * scale * cadence) / cadence;
      const next = index + 1 < info.timestamps.length
        ? Math.round(info.timestamps[index + 1] * scale * cadence) / cadence
        : shot.duration + frameTime;
      if (next <= timestamp || next <= current) continue;
      const filename = `frame-${String(index).padStart(4, "0")}.jpg`;
      list.push(`file '${filename}'`, `option framerate ${cadence}`, `duration ${(next - current).toFixed(7)}`);
      current = next;
    }
    await writeFile(join(shot.directory, "frames.ffconcat"), list.join("\n") + "\n");
    ffmpeg([
      "-f", "concat", "-safe", "0", "-i", "frames.ffconcat", "-t", String(shot.duration),
      "-vf", `fps=${cadence},tpad=stop_mode=clone:stop_duration=0.1,scale=in_range=jpeg:out_range=tv:out_color_matrix=bt709,format=yuv420p`,
      "-an", "-c:v", "libx264", "-threads", "4", "-preset", "veryfast", "-crf", "16",
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "edited.mp4",
    ], shot.directory);
  }
}

function ffmpeg(args: string[], cwd: string) {
  const configured = process.env.FFMPEG_PATH ?? "ffmpeg";
  const binary = isAbsolute(configured) || !configured.includes("/") && !configured.includes("\\")
    ? configured : resolve(configured);
  const result = spawnSync(binary, ["-hide_banner", "-loglevel", "error", "-y", ...args], { cwd, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`FFmpeg encerrou com código ${result.status}.`);
}
