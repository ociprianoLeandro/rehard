import { Audio } from "@remotion/media";
import { AbsoluteFill, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import hardware from "../../../frontend/public/img/hero-gpu.jpg";
import {
  Backdrop, BrowserFrame, ChapterTitle, GradingKey, MobileFrame, SceneTransition,
  Wordmark, clamp, smooth, useBrandFonts,
} from "./design";
import { type ClipScene, closingStartsAt, fps, openingEndsAt, responsiveStartsAt, shots, totalSeconds } from "./timeline";

function BrandCard({ closing = false }: { closing?: boolean }) {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  const portrait = width === 1080;
  const intro = spring({ frame, fps, config: { damping: 23, stiffness: 83 } });
  const rule = interpolate(frame, [12, 46], [0, 1], { ...clamp, easing: smooth });
  const caption = interpolate(frame, [17, 46], [0, 1], { ...clamp, easing: smooth });
  const credit = interpolate(frame, [37, 62], [0, 1], { ...clamp, easing: smooth });
  const endFade = closing ? interpolate(frame, [318, 359], [1, 0], clamp) : 1;
  const size = portrait ? 210 : 265;

  return (
    <AbsoluteFill className={`brand-card${portrait ? " brand-card-portrait" : ""}`} style={{ opacity: endFade }}>
      <div className="brand-lockup">
        <div className="brand-reveal" style={{ opacity: intro, transform: `translateY(${(1 - intro) * 20}px)` }}>
          <Wordmark size={size} />
        </div>
        <div className="brand-caption" style={{ opacity: caption, transform: `translateY(${(1 - caption) * 11}px)` }}>
          Hardware com segunda vida.
        </div>
        <div className="brand-rule" style={{ transform: `scaleX(${rule})` }} />
        {closing && (
          <div className="brand-signoff" style={{ opacity: credit }}>
            <div className="brand-address">rehard-lab.up.railway.app</div>
            <div className="brand-credit">Projeto desenvolvido na Universidade Federal da Paraíba.</div>
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
}

function WorkflowScene({ scene }: { scene: ClipScene }) {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  const portrait = width === 1080;
  const isLab = scene.id === "04-lab";
  const isPayment = scene.id === "07-pix";
  const margin = portrait ? 56 : 178;
  const title = portrait ? scene.portraitTitle : [scene.title];
  const top = portrait ? (isLab ? 348 : 306) : 165;
  const duration = scene.to - scene.from;
  const entry = spring({ frame, fps, config: { damping: 24, stiffness: 148 } });
  const frameOffset = (1 - entry) * 13;
  let extra;
  if (isLab) extra = <GradingKey />;
  if (isPayment) extra = <span className="sandbox"><span />Pix Sandbox</span>;

  return (
    <AbsoluteFill>
      <ChapterTitle chapter={scene.chapter} title={title} x={margin} y={portrait ? 70 : 37} extra={extra} />
      <BrowserFrame clip={scene.id} route={scene.route}
        box={{ x: margin, y: top + frameOffset, width: width - margin * 2, height: portrait ? 1245 - top : 850 }}
        camera={portrait ? scene.portraitCamera : scene.wideCamera} duration={duration} focus={scene.focus} />
      <SceneTransition />
    </AbsoluteFill>
  );
}

function ResponsiveScene() {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  const portrait = width === 1080;
  const entry = spring({ frame: frame - 7, fps, config: { damping: 22, stiffness: 104 } });
  const phoneRise = (1 - entry) * 35;
  const duration = closingStartsAt - responsiveStartsAt;
  const desktop = portrait
    ? { x: 56, y: 308, width: 968, height: 636 }
    : { x: 178, y: 209, width: 1224, height: 765 };
  const phone = portrait
    ? { x: 655, y: 492 + phoneRise, width: 344, height: 726 }
    : { x: 1393, y: 259 + phoneRise, width: 351, height: 743 };

  return (
    <AbsoluteFill>
      <ChapterTitle chapter="Desktop e mobile" title={portrait ? ["Uma plataforma.", "Todo o ciclo."] : ["Uma plataforma. Todo o ciclo."]}
        x={portrait ? 56 : 178} y={portrait ? 70 : 37} />
      <BrowserFrame clip="09-desktop" route="/catalogo/" box={desktop} compact
        camera={{ x: 0.46, y: 0.48, zoom: 1.025 }} duration={duration} />
      <MobileFrame clip="09-mobile" box={phone} duration={duration} />
      <SceneTransition />
    </AbsoluteFill>
  );
}

export function ProductDemo() {
  useBrandFonts();
  return (
    <AbsoluteFill>
      <Backdrop />
      <Audio src={staticFile("audio/soundtrack.wav")} />
      <Sequence durationInFrames={openingEndsAt * fps} name="Abertura">
        <BrandCard />
      </Sequence>
      {shots.map((scene) => (
        <Sequence key={scene.id} from={scene.from * fps} durationInFrames={(scene.to - scene.from) * fps} name={scene.chapter}>
          <WorkflowScene scene={scene} />
        </Sequence>
      ))}
      <Sequence from={responsiveStartsAt * fps} durationInFrames={(closingStartsAt - responsiveStartsAt) * fps} name="Desktop e mobile">
        <ResponsiveScene />
      </Sequence>
      <Sequence from={closingStartsAt * fps} durationInFrames={(totalSeconds - closingStartsAt) * fps} name="Encerramento">
        <BrandCard closing />
      </Sequence>
    </AbsoluteFill>
  );
}

export function Thumbnail() {
  useBrandFonts();

  return (
    <AbsoluteFill className="thumbnail">
      <Backdrop />
      <div className="thumbnail-photo">
        <Img src={hardware} alt="Placas de vídeo e placa-mãe em uma bancada do laboratório" />
      </div>
      <div className="thumbnail-lockup">
        <Wordmark size={118} />
        <h1>Hardware com<br />segunda vida.</h1>
        <div className="brand-rule" />
        <p>Demonstração do produto</p>
      </div>
    </AbsoluteFill>
  );
}
