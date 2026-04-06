import { promises as fs } from 'fs';
import path from 'path';
async function convert(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    const fp = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      await convert(fp);
    } else if (/\.(jsx|js|css|mjs)$/.test(ent.name)) {
      try {
        const buf = await fs.readFile(fp);
        const str = buf.toString('utf8');
        await fs.writeFile(fp, str, 'utf8');
      } catch (err) {
        console.error('err', fp, err.message);
      }
    }
  }
}
convert(process.cwd())
  .then(() => console.log('done'))
  .catch(console.error);
