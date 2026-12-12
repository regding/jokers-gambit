import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const out = join(root, 'release', `jokers-gambit-${pkg.version}`);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const files = [
  'index.html',
  'styles.css',
  'server.js',
  'package.json',
  'README.md',
  'LICENSE',
  'NOTICE.md',
  'CHANGELOG.md',
  'play.bat',
  'play.sh',
];

for (const file of files) {
  await cp(join(root, file), join(out, file));
}

await cp(join(root, 'src'), join(out, 'src'), { recursive: true });
await cp(join(root, 'tests'), join(out, 'tests'), { recursive: true });
await cp(join(root, 'docs'), join(out, 'docs'), { recursive: true });
await cp(join(root, 'scripts'), join(out, 'scripts'), { recursive: true });

await writeFile(
  join(out, 'START_HERE.txt'),
  [
    "小丑赌局 · Joker's Gambit",
    '',
    'Windows: 双击 play.bat',
    'macOS / Linux: sh play.sh',
    '或手动运行: npm start，然后打开 http://localhost:4173',
    '',
    '局域网双人: 同一 Wi-Fi 下打开终端打印的 http://<本机IP>:4173，',
    '房主创建房间，朋友用房间码或邀请链接加入。',
    '',
    '需要 Node.js 18 或更高版本。',
    '',
  ].join('\r\n'),
  'utf8',
);

console.log(`\n  发布目录已生成：\n  ${out}\n`);
console.log('  可直接压缩该目录，或运行 play.bat / play.sh 试玩。\n');
