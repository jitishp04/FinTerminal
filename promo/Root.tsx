import { Composition } from "remotion";
import { FPS, Promo, PROMO_FRAMES } from "./Promo";

export function RemotionRoot() {
  return <Composition id="Promo" component={Promo} durationInFrames={PROMO_FRAMES} fps={FPS} width={1920} height={1080} />;
}
