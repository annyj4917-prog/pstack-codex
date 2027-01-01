// Maintainer-only build. Install the pinned dev dependencies into a dedicated directory.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const scripts=fileURLToPath(new URL('../plugins/pstack/skills/poteto-mode/scripts/',import.meta.url));
const require=createRequire(path.resolve(process.argv[2]||'.','build.cjs'));
const esbuild=require('esbuild');
assert.equal(esbuild.version,'0.25.12');
const commander=require.resolve('commander');
assert.equal(require(path.join(path.dirname(commander),'package.json')).version,'14.0.0');
const build={absWorkingDir:scripts,platform:'node',target:'node24',bundle:true};
await esbuild.build({...build,entryPoints:[commander],format:'cjs',minifyWhitespace:true,outfile:'commander.cjs'});
await esbuild.build({...build,entryPoints:['engine.ts'],format:'esm',outfile:'engine.mjs'});
