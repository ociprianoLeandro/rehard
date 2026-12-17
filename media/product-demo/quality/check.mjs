import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { closingStartsAt, fps, openingEndsAt, responsiveStartsAt, shots, totalSeconds } from '../src/timeline.ts';

const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';
const evidence = resolve('qa-evidence');
const videos = [
  { id: 'wide', file: 'export/rehard.mp4', width: 1920, height: 1080, cellWidth: 384 },
  { id: 'linkedin', file: 'export/rehard-linkedin.mp4', width: 1080, height: 1350, cellWidth: 270 },
];
const thumbnail = { file: 'export/rehard-thumbnail.png', width: 1920, height: 1080 };

const scenes = [
  { id: '01-opening', from: 0, to: openingEndsAt },
  ...shots,
  { id: '09-responsive', from: responsiveStartsAt, to: closingStartsAt },
  { id: '10-closing', from: closingStartsAt, to: totalSeconds },
];

function run(executable, args, envName) {
  try {
    return execFileSync(executable, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`Executável ${executable} indisponível. Configure ${envName} ou adicione-o ao PATH.`);
    }
    throw new Error(error.stderr?.trim() || error.message);
  }
}

function readProbe(file) {
  return JSON.parse(run(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], 'FFPROBE_PATH'));
}

function assert(condition, file, message) {
  if (!condition) {
    throw new Error(`${file} — ${message}`);
  }
}

function checkDimensions(spec, stream) {
  assert(stream?.width === spec.width && stream.height === spec.height, spec.file,
    `esperado ${spec.width} × ${spec.height}, encontrado ${stream?.width} × ${stream?.height}`);
}

function rate(ratio) {
  const [numerator, denominator] = ratio.split('/').map(Number);
  return numerator / denominator;
}

function checkVideo(spec) {
  const { streams, format } = readProbe(spec.file);
  const videoStreams = streams.filter((stream) => stream.codec_type === 'video');
  const audioStreams = streams.filter((stream) => stream.codec_type === 'audio');
  assert(videoStreams.length === 1 && audioStreams.length === 1, spec.file,
    'esperadas exatamente uma faixa de vídeo e uma faixa de áudio');
  const [video] = videoStreams;
  const [audio] = audioStreams;
  checkDimensions(spec, video);
  assert(format.format_name.split(',').includes('mp4'), spec.file, 'esperado contêiner MP4');
  assert(video.codec_name === 'h264', spec.file, `esperado vídeo H.264, encontrado ${video.codec_name}`);
  const frameRate = rate(video.avg_frame_rate);
  assert(Math.abs(frameRate - fps) < 0.000_001, spec.file, `esperado ${fps} fps, encontrado ${frameRate}`);
  const duration = Number(video.duration ?? format.duration);
  assert(Math.abs(duration - totalSeconds) <= 1 / fps, spec.file,
    `esperado ${totalSeconds} s de vídeo, encontrado ${duration} s`);
  assert(audio.codec_name === 'aac' && audio.channels === 2, spec.file, 'esperado áudio AAC estéreo');
  const audioDuration = Number(audio.duration ?? format.duration);
  assert(Math.abs(audioDuration - totalSeconds) <= 0.05, spec.file,
    `esperado ${totalSeconds} s de áudio, encontrado ${audioDuration} s`);
  const audioOffset = Number(audio.start_time) - Number(video.start_time);
  assert(Math.abs(audioOffset) <= 1 / fps, spec.file, `deslocamento do áudio de ${audioOffset} s`);
  return {
    file: spec.file,
    width: video.width,
    height: video.height,
    duration,
    fps: frameRate,
    video: video.codec_name,
    audio: audio.codec_name,
    audioDuration,
    audioOffset,
    audioSampleRate: Number(audio.sample_rate),
    audioChannels: audio.channels,
  };
}

function checkThumbnail() {
  const { streams } = readProbe(thumbnail.file);
  const image = streams.find((stream) => stream.codec_type === 'video');
  checkDimensions(thumbnail, image);
  assert(image.codec_name === 'png', thumbnail.file, 'esperada imagem PNG');
  return { file: thumbnail.file, width: image.width, height: image.height, codec: image.codec_name };
}

async function sampleScenes(spec) {
  const directory = resolve(evidence, spec.id);
  await mkdir(directory, { recursive: true });
  const frames = [];
  const commonArgs = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-xerror', '-abort_on', 'empty_output', '-y'];

  for (const [index, { id, from, to }] of scenes.entries()) {
    const time = (from + to) / 2;
    const name = `${String(index + 1).padStart(2, '0')}.png`;
    run(ffmpeg, [...commonArgs, '-ss', String(time), '-threads', '2', '-i', spec.file,
      '-map', '0:v:0', '-frames:v', '1', '-update', '1', resolve(directory, name)], 'FFMPEG_PATH');
    frames.push({ scene: id, time, file: `qa-evidence/${spec.id}/${name}` });
  }

  const sheet = `qa-evidence/${spec.id}-contact.png`;
  const tile = `scale=${spec.cellWidth}:-2:flags=lanczos,setsar=1,tile=5x2:margin=12:padding=8:color=0x08110D`;
  run(ffmpeg, [...commonArgs, '-framerate', '1', '-i', resolve(directory, '%02d.png'),
    '-vf', tile, '-frames:v', '1', '-update', '1', sheet], 'FFMPEG_PATH');
  return { sheet, frames };
}

try {
  const exports = videos.map(checkVideo);
  const cover = checkThumbnail();
  for (const [index, spec] of videos.entries()) {
    Object.assign(exports[index], await sampleScenes(spec));
    console.log(`${spec.file} · ${spec.width} × ${spec.height} · ${fps} fps · ${totalSeconds} s · H.264 + AAC`);
  }
  console.log(`${cover.file} · ${cover.width} × ${cover.height} · PNG`);
  await writeFile(resolve(evidence, 'report.json'), `${JSON.stringify({ exports, thumbnail: cover }, null, 2)}\n`);
  console.log('Quadros de todas as cenas e relatório em qa-evidence/.');
} catch (error) {
  console.error(`Falha na validação — ${error.message}`);
  process.exitCode = 1;
}
