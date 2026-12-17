import { availableParallelism } from "node:os";
import { Config } from "@remotion/cli/config";

Config.setCodec("h264");
Config.setAudioCodec("aac");
Config.setAudioBitrate("192k");
Config.setCrf(17);
Config.setPixelFormat("yuv420p");
Config.setColorSpace("bt709");
Config.setX264Preset("fast");
Config.setVideoImageFormat("jpeg");
Config.setJpegQuality(96);
Config.setConcurrency(Math.min(2, availableParallelism()));
