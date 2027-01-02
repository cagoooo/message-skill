import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const SHARE_URL =
  'https://gemini.google.com/customize/skills/d/1Oervgz90YsvHy4nuzpU2fdTIiMcVkmxD?usp=sharing';

const root = process.cwd();
const read = rel => readFileSync(resolve(root, rel), 'utf8');

describe('message-skill 一鍵分享超連結回歸鎖定', () => {
  it('index.html、src/main.ts、README.md、public/llms.txt 皆鎖定正確分享超連結', () => {
    for (const file of ['index.html', 'src/main.ts', 'README.md', 'public/llms.txt']) {
      const content = read(file);
      assert.ok(content.includes(SHARE_URL), `${file} 應包含目標分享超連結`);
    }
  });

  it('不再出現舊下載壓縮檔／手動上傳／window.open 流程與錯字', () => {
    const files = ['index.html', 'src/main.ts', 'README.md', 'public/llms.txt'];
    const forbidden = [
      'download="message-skill.zip"',
      'download="SKILL.md"',
      'data-skill-download',
      '下載技能檔',
      '下載技能壓縮檔',
      '下載 Gemini 技能檔',
      'Create（建立）',
      '建立 ▾',
      'window.open(',
      '新明',
    ];
    for (const file of files) {
      const content = read(file);
      for (const word of forbidden) {
        assert.equal(content.includes(word), false, `${file} 不應再包含舊字串：${word}`);
      }
    }
  });

  it('package.json 與 index.html 版本號同步且包含複製分享連結與折疊備案', () => {
    const pkg = JSON.parse(read('package.json'));
    const html = read('index.html');
    assert.ok(html.includes(`v${pkg.version}`), `index.html 頁尾應顯示 v${pkg.version}`);
    assert.ok(html.includes('data-copy-skill-link'), '應提供複製分享連結按鈕');
    assert.ok(html.includes('class="fallback-box"'), '應保留收合的折疊備案');
    assert.ok(
      html.includes('href="https://cagoooo.github.io/Akai/"'),
      '頁尾阿凱老師連結必須正確指向教育科技創新專區',
    );
  });
});
