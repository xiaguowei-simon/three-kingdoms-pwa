import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const ROOT = path.resolve(process.cwd());
const DIST = path.join(ROOT, 'dist');

describe('Acceptance Smoke Checks (Build, Subpath & PWA)', () => {
  it('builds dist/index.html with relative subpath assets and zero root-path asset leaks', () => {
    const htmlPath = path.join(DIST, 'index.html');
    assert.equal(fs.existsSync(htmlPath), true, 'dist/index.html must exist');
    const html = fs.readFileSync(htmlPath, 'utf8');
    assert.match(html, /viewport-fit=cover/);
    assert.match(html, /\.\/manifest\.webmanifest/);
    assert.doesNotMatch(html, /(src|href)="\/assets\//);
  });

  it('ships valid PWA manifest, Service Worker, and 192/512 PNG icons', () => {
    const manifestPath = path.join(DIST, 'manifest.webmanifest');
    const swPath = path.join(DIST, 'sw.js');
    const icon192 = path.join(DIST, 'icons', 'icon-192.png');
    const icon512 = path.join(DIST, 'icons', 'icon-512.png');

    assert.equal(fs.existsSync(manifestPath), true);
    assert.equal(fs.existsSync(swPath), true);
    assert.equal(fs.existsSync(icon192), true);
    assert.equal(fs.existsSync(icon512), true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.start_url, './');
    assert.equal(Array.isArray(manifest.icons), true);
    assert.ok(manifest.icons.length >= 2);

    const png192 = fs.readFileSync(icon192);
    const png512 = fs.readFileSync(icon512);
    assert.equal(png192.subarray(0, 4).toString('hex'), '89504e47');
    assert.equal(png512.subarray(0, 4).toString('hex'), '89504e47');
  });
});
