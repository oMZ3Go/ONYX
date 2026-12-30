import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const src=fileURLToPath(new URL('.',import.meta.url));
const modules=process.env.ONYX_MODULES || resolve(src,'node_modules');
await build({
  entryPoints:[resolve(src,'onyx-embed.js')],
  nodePaths:[modules],outfile:resolve(src,'../onyx-runtime.js'),
  format:'esm',target:'es2020',platform:'browser',bundle:true,minify:true,
  legalComments:'inline',banner:{js:'/*!\n'+readFileSync(resolve(modules,'three/LICENSE'),'utf8')+'\n*/'}
});
