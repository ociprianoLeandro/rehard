import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import { Composition, Still } from "remotion";
import { ProductDemo, Thumbnail } from "./product";
import { fps, totalSeconds } from "./timeline";
import "./styles.css";

export function Root() {
  return (
    <>
      <Composition id="ReHardWide" component={ProductDemo} durationInFrames={totalSeconds * fps}
        fps={fps} width={1920} height={1080} />
      <Composition id="ReHardLinkedIn" component={ProductDemo} durationInFrames={totalSeconds * fps}
        fps={fps} width={1080} height={1350} />
      <Still id="ReHardThumbnail" component={Thumbnail} width={1920} height={1080} />
    </>
  );
}
