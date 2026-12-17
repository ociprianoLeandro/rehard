import { Video } from "@remotion/media";
import { type ReactNode, useEffect, useState } from "react";
import {
  AbsoluteFill, Easing, interpolate, spring, staticFile, useCurrentFrame,
  useDelayRender, useVideoConfig,
} from "remotion";
import type { Camera, Focus, FrameSize } from "./timeline";

export type Box = FrameSize & { x: number; y: number };

export const desktop: FrameSize = { width: 1440, height: 900 };
export const mobile: FrameSize = { width: 390, height: 844 };
export const smooth = Easing.bezier(0.22, 0.62, 0.38, 1);
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export function useBrandFonts() {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender("Carregando as fontes do reHard"));

  useEffect(() => {
    Promise.all([
      document.fonts.load('700 80px "Barlow Condensed"'),
      document.fonts.load('400 32px "DM Sans"'),
      document.fonts.load('500 24px "IBM Plex Mono"'),
    ]).then(() => continueRender(handle), (error: Error) => cancelRender(error));
  }, [handle, continueRender, cancelRender]);
}

export function Wordmark({ size }: { size: number }) {
  return <div className="wordmark" style={{ fontSize: size }}><span>re</span><span>Hard</span></div>;
}

export function Backdrop() {
  return (
    <AbsoluteFill className="backdrop" aria-hidden="true">
      <div className="backdrop-grid" />
      <div className="backdrop-line" />
    </AbsoluteFill>
  );
}

export function ChapterTitle({ chapter, title, x, y, extra }: {
  chapter: string;
  title: string[];
  x: number;
  y: number;
  extra?: ReactNode;
}) {
  const frame = useCurrentFrame();
  const { width, fps } = useVideoConfig();
  const portrait = width === 1080;
  const entry = spring({ frame, fps, config: { damping: 23, stiffness: 122, mass: 0.7 } });

  return (
    <header className={`chapter${portrait ? " chapter-portrait" : ""}`} style={{ left: x, top: y, right: x }}>
      <div className="chapter-meta" style={{ opacity: entry }}><span />{chapter}</div>
      <h1 style={{ opacity: entry, transform: `translateY(${(1 - entry) * 16}px)` }}>
        {title.map((line) => <span key={line}>{line}</span>)}
      </h1>
      {extra && <div className="chapter-extra" style={{ opacity: entry }}>{extra}</div>}
    </header>
  );
}

export function GradingKey() {
  return (
    <div className="grading-key" aria-label="Níveis de conservação A, B, C e D">
      <span>Níveis de conservação</span>
      {['A', 'B', 'C', 'D'].map((level) => <b key={level}>{level}</b>)}
    </div>
  );
}

function FocusOutline({ focus }: { focus: Focus }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const time = frame / fps;
  const opacity = interpolate(time, [focus.from, focus.from + 0.13, focus.to - 0.13, focus.to], [0, 1, 1, 0], clamp);

  return (
    <div className="focus-outline" style={{
      left: `${focus.box.x * 100}%`, top: `${focus.box.y * 100}%`,
      width: `${focus.box.width * 100}%`, height: `${focus.box.height * 100}%`, opacity,
    }} aria-hidden="true" />
  );
}

function Footage({ id, view, source, camera, focus, duration }: {
  id: string;
  view: FrameSize;
  source: FrameSize;
  camera: Camera;
  focus?: Focus[];
  duration: number;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const time = frame / fps;
  const zoom = interpolate(time, [0, duration], [1, camera.zoom ?? 1], { ...clamp, easing: smooth });
  const pan = camera.pan;
  const panProgress = pan ? interpolate(time, [pan.from, pan.to], [0, 1], { ...clamp, easing: smooth }) : 0;
  const centerX = camera.x + ((pan?.x ?? camera.x) - camera.x) * panProgress;
  const centerY = camera.y + ((pan?.y ?? camera.y) - camera.y) * panProgress;
  const scale = Math.max(view.width / source.width, view.height / source.height) * zoom;
  const footageWidth = source.width * scale;
  const footageHeight = source.height * scale;
  const x = Math.min(0, Math.max(view.width - footageWidth, view.width / 2 - centerX * footageWidth));
  const y = Math.min(0, Math.max(view.height - footageHeight, view.height / 2 - centerY * footageHeight));

  return (
    <div className="footage" style={{ width: footageWidth, height: footageHeight, transform: `translate(${x}px, ${y}px)` }}>
      <Video src={staticFile(`captures/${id}.mp4`)} muted style={{ width: "100%", height: "100%" }} />
      {focus?.map((item) => <FocusOutline key={item.from} focus={item} />)}
    </div>
  );
}

export function BrowserFrame({ clip, route, box, camera, duration, focus, compact = false }: {
  clip: string;
  route: string;
  box: Box;
  camera: Camera;
  duration: number;
  focus?: Focus[];
  compact?: boolean;
}) {
  const chromeHeight = compact ? 34 : 44;
  return (
    <div className="browser-frame" style={{ left: box.x, top: box.y, width: box.width, height: box.height }}>
      <div className="browser-bar" style={{ height: chromeHeight }}>
        <div className="browser-lights" aria-hidden="true"><span /><span /><span /></div>
        <div className="browser-address">reHard <span>{route}</span></div>
      </div>
      <div className="browser-content" style={{ top: chromeHeight }}>
        <Footage id={clip} view={{ width: box.width, height: box.height - chromeHeight }} source={desktop}
          camera={camera} duration={duration} focus={focus} />
      </div>
    </div>
  );
}

export function MobileFrame({ clip, box, duration }: { clip: string; box: Box; duration: number }) {
  const inset = 8;
  const view = { width: box.width - inset * 2, height: box.height - inset * 2 };

  return (
    <div className="mobile-frame" style={{ left: box.x, top: box.y, width: box.width, height: box.height, padding: inset }}>
      <div className="mobile-content" style={view}>
        <Footage id={clip} source={mobile} view={view} camera={{ x: 0.5, y: 0.5 }} duration={duration} />
      </div>
    </div>
  );
}

export function SceneTransition() {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 4, 12], [0.9, 0.35, 0], { ...clamp, easing: smooth });
  return <AbsoluteFill className="scene-transition" style={{ opacity }} aria-hidden="true" />;
}
