import './style.css';
import skillText from '../skill/SKILL.md?raw';
import refScenarios from '../skill/references/scenarios.md?raw';
import refTone from '../skill/references/tone-and-length.md?raw';
import refPrivacy from '../skill/references/privacy-and-signoff.md?raw';
import {detectPII, maskPII, redactPIIInText} from './pii';

export const GEMINI_SKILL_PREFIX = 'https://gemini.google.com/customize/skills/';
export const GEMINI_SKILL_SHARE_URL =
  'https://gemini.google.com/customize/skills/d/1Oervgz90YsvHy4nuzpU2fdTIiMcVkmxD?usp=sharing';

export function safeSkillUrl(url: string): string {
  return url.startsWith(GEMINI_SKILL_PREFIX) ? url : GEMINI_SKILL_SHARE_URL;
}

type LengthKey = 'short' | 'standard' | 'detailed';

interface Scenario {
  value: string;
  label: string;
  icon: string;
}

const SCENARIOS: Scenario[] = [
  {value: 'Child Injury', label: '孩童受傷', icon: '🩹'},
  {value: 'Serious Conflict', label: '嚴重衝突', icon: '⚡'},
  {value: 'Irrational Message', label: '回應不理性訊息', icon: '🌪'},
  {value: 'Academic Concern', label: '學業問題', icon: '📘'},
  {value: 'Behavioral Issue', label: '行為問題', icon: '🧭'},
  {value: 'Positive Feedback', label: '家長正面回饋', icon: '🌱'},
  {value: 'Request for Meeting', label: '家長要求會面', icon: '🗓'},
  {value: 'Missed Homework/Assignment', label: '缺交作業', icon: '📝'},
  {value: 'Upcoming Event Inquiry', label: '活動詢問', icon: '🎈'},
  {value: 'Health Concern', label: '健康問題（過敏、生病）', icon: '💊'},
  {value: 'General Inquiry', label: '一般詢問', icon: '💬'},
  {value: 'Other', label: '其他', icon: '✨'},
];

const LENGTH_LABELS: Record<LengthKey, string> = {
  short: '簡短（僅 1–2 句、不超過 60 字）',
  standard: '標準（約 1 段、120–250 字）',
  detailed: '完整（含問候、背景描述、行動方案、收尾，約 300–500 字）',
};

const TONE_LABELS = ['極正式', '正式', '平衡', '親切', '非常親切'] as const;
const TONE_INSTRUCTIONS = [
  '用極正式、公文式的語氣，使用敬語與書面用語。',
  '用正式、客氣、中性的語氣。',
  '用平衡的語氣，兼具專業與親切。',
  '用親切、溫暖的語氣，可以用一些口語但仍保持專業。',
  '用非常親切、溫暖、像對朋友一樣的口吻，但仍尊重彼此。',
] as const;

const DEFAULTS_KEY = 'message_skill_teacher_defaults_v1';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const scenarioChips = $<HTMLDivElement>('scenarioChips');
const lengthChips = $<HTMLDivElement>('lengthChips');
const toneRange = $<HTMLInputElement>('toneRange');
const toneLabel = $<HTMLElement>('toneLabel');
const schoolInput = $<HTMLInputElement>('schoolInput');
const teacherInput = $<HTMLInputElement>('teacherInput');
const gradeSelect = $<HTMLSelectElement>('gradeSelect');
const notesInput = $<HTMLTextAreaElement>('notesInput');
const messageInput = $<HTMLTextAreaElement>('messageInput');
const piiAlert = $<HTMLDivElement>('piiAlert');
const piiDetail = $<HTMLParagraphElement>('piiDetail');
const maskPiiBtn = $<HTMLButtonElement>('maskPiiBtn');
const promptPreview = $<HTMLPreElement>('promptPreview');
const builderStatus = $<HTMLParagraphElement>('builderStatus');
const defaultsStatus = $<HTMLSpanElement>('defaultsStatus');
const saveDefaultsBtn = $<HTMLButtonElement>('saveDefaultsBtn');
const clearDefaultsBtn = $<HTMLButtonElement>('clearDefaultsBtn');
const copyShortPromptBtn = $<HTMLButtonElement>('copyShortPromptBtn');
const copyFullPromptBtn = $<HTMLButtonElement>('copyFullPromptBtn');
const copyStatus = $<HTMLParagraphElement>('copyStatus');
const fallbackCopyStatus = $<HTMLParagraphElement>('fallbackCopyStatus');
const shareToast = $<HTMLDivElement>('shareToast');

let selectedScenario = SCENARIOS[0];
let selectedLength: LengthKey = 'standard';
let selectedTone = 2;
let toastTimer: number | undefined;

// 建立 12 個情境按鈕
SCENARIOS.forEach(s => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.dataset.scenario = s.value;
  b.textContent = `${s.icon} ${s.label}`;
  scenarioChips.appendChild(b);
});

// 讀取已儲存的常用設定
try {
  const saved = localStorage.getItem(DEFAULTS_KEY);
  if (saved) {
    const parsed = JSON.parse(saved) as Partial<{
      schoolName: string;
      teacherName: string;
      studentGrade: string;
      notes: string;
    }>;
    if (parsed.schoolName) schoolInput.value = parsed.schoolName;
    if (parsed.teacherName) teacherInput.value = parsed.teacherName;
    if (parsed.studentGrade) gradeSelect.value = parsed.studentGrade;
    if (parsed.notes) notesInput.value = parsed.notes;
  }
} catch {
  // 忽略無痕模式或停用 storage 的錯誤
}

function syncUI() {
  scenarioChips.querySelectorAll<HTMLButtonElement>('.chip').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.scenario === selectedScenario.value)),
  );
  lengthChips.querySelectorAll<HTMLButtonElement>('.chip').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.length === selectedLength)),
  );
  toneLabel.textContent = TONE_LABELS[selectedTone];

  // 個資檢查
  const warnings = detectPII(messageInput.value);
  if (warnings.length > 0) {
    piiAlert.hidden = false;
    piiDetail.textContent = warnings
      .map(w => `${w.type}：${w.matches.map(maskPII).join('、')}`)
      .join('｜');
  } else {
    piiAlert.hidden = true;
    piiDetail.textContent = '';
  }

  promptPreview.textContent = buildShortPrompt();
}

function buildContextLines(): string[] {
  const lines: string[] = [];
  if (schoolInput.value.trim()) lines.push(`- 學校：${schoolInput.value.trim()}`);
  if (teacherInput.value.trim()) lines.push(`- 老師姓名（結尾署名用）：${teacherInput.value.trim()}`);
  if (gradeSelect.value.trim()) lines.push(`- 學生年級：${gradeSelect.value.trim()}`);
  if (notesInput.value.trim()) lines.push(`- 其他備註：${notesInput.value.trim()}`);
  return lines;
}

function buildShortPrompt(): string {
  const ctxLines = buildContextLines();
  const msg = messageInput.value.trim();
  const parts: string[] = [
    `請以「教師回覆小幫手」幫我草擬家長回覆：`,
    `- 情境：${selectedScenario.icon} ${selectedScenario.label}`,
    `- 長度：${LENGTH_LABELS[selectedLength]}`,
    `- 語氣：${TONE_LABELS[selectedTone]}（${TONE_INSTRUCTIONS[selectedTone]}）`,
  ];
  if (ctxLines.length > 0) {
    parts.push('', '【教學情境補充資訊】', ...ctxLines);
  }
  parts.push(
    '',
    '【家長訊息／陳述狀況】',
    msg || '（我會直接附上 LINE 對話截圖，請依截圖內容與上方設定幫我草擬回覆）',
  );
  return parts.join('\n');
}

function buildStandaloneFullPrompt(): string {
  const teacherName = teacherInput.value.trim();
  const signoffRule = teacherName
    ? `回覆結尾請以「${teacherName} 敬上」或「${teacherName}」署名。`
    : '請完全省略署名與職稱，絕對不要自稱「教師助理」「AI 助手」「老師助理」「小幫手」或任何代稱——你是現場老師本人。';

  return [
    '你是在台灣現場任教的老師本人，正在親師溝通系統中為自己草擬一封要回給家長的訊息。',
    '請使用繁體中文（台灣慣用詞彙與表達方式），回應家長的關切、提供支持並提出明確的行動方針，兼具同理心與專業度。',
    '若我有附上對話截圖，請先辨識截圖中的對話內容後一併參考。',
    `【署名規則】${signoffRule}`,
    '【輸出方式】只輸出可直接複製傳給家長的完整回覆，最後再附 4 個快捷微調選項（1 再溫和一點／2 再正式一點／3 縮短／4 加更多細節）。',
    '',
    buildShortPrompt(),
  ].join('\n');
}

function buildFullSkillText(): string {
  const body = skillText.replace(/^---[\s\S]*?---\s*/, '');
  return (
    '請在這次對話中扮演下面這個技能，完全照它的規則協助我撰寫親師溝通回覆。看完後只回覆「準備好了，請貼上家長訊息或上傳 LINE 對話截圖」。\n\n' +
    body +
    '\n\n---\n# 參考檔 references/scenarios.md\n' +
    refScenarios +
    '\n\n---\n# 參考檔 references/tone-and-length.md\n' +
    refTone +
    '\n\n---\n# 參考檔 references/privacy-and-signoff.md\n' +
    refPrivacy
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

function showToast(title: string, bodyHtml: string, durationMs = 8500) {
  shareToast.innerHTML = `<strong>${title}</strong><span>${bodyHtml}</span>`;
  shareToast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    shareToast.hidden = true;
  }, durationMs);
}

scenarioChips.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.chip');
  if (!b?.dataset.scenario) return;
  const hit = SCENARIOS.find(s => s.value === b.dataset.scenario);
  if (hit) {
    selectedScenario = hit;
    syncUI();
  }
});

lengthChips.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.chip');
  if (!b?.dataset.length) return;
  selectedLength = b.dataset.length as LengthKey;
  syncUI();
});

toneRange.addEventListener('input', () => {
  selectedTone = Number(toneRange.value);
  syncUI();
});

[schoolInput, teacherInput, gradeSelect, notesInput, messageInput].forEach(el => {
  el.addEventListener('input', syncUI);
  el.addEventListener('change', syncUI);
});

maskPiiBtn.addEventListener('click', () => {
  messageInput.value = redactPIIInText(messageInput.value);
  syncUI();
  builderStatus.textContent = '🛡️ 已將敏感個資自動遮蔽，可以安心複製貼到 Gemini。';
});

saveDefaultsBtn.addEventListener('click', () => {
  try {
    localStorage.setItem(
      DEFAULTS_KEY,
      JSON.stringify({
        schoolName: schoolInput.value.trim(),
        teacherName: teacherInput.value.trim(),
        studentGrade: gradeSelect.value.trim(),
        notes: notesInput.value.trim(),
      }),
    );
    defaultsStatus.textContent = '✅ 已儲存在這台裝置的瀏覽器中';
  } catch {
    defaultsStatus.textContent = '⚠️ 瀏覽器不允許儲存（可能為無痕模式）';
  }
});

clearDefaultsBtn.addEventListener('click', () => {
  try {
    localStorage.removeItem(DEFAULTS_KEY);
  } catch {
    // ignore
  }
  schoolInput.value = '';
  teacherInput.value = '';
  gradeSelect.value = '';
  notesInput.value = '';
  defaultsStatus.textContent = '已清除常用設定';
  syncUI();
});

copyShortPromptBtn.addEventListener('click', async () => {
  const ok = await copyText(buildShortPrompt());
  builderStatus.textContent = ok
    ? '✅ 已複製提問！到 Gemini 呼叫 teacher-parent-reply-pro 技能後貼上送出即可。'
    : '⚠️ 無法自動複製，請手動選取上方預覽文字。';
});

copyFullPromptBtn.addEventListener('click', async () => {
  const ok = await copyText(buildStandaloneFullPrompt());
  builderStatus.textContent = ok
    ? '✅ 已複製完整指令！不用加入技能，直接開 Gemini 貼上送出就能產出專業回覆。'
    : '⚠️ 無法自動複製，請手動選取上方預覽文字。';
});

// 一鍵複製整份技能規則（同時支援 #nopower 與折疊備案按鈕）
document.querySelectorAll<HTMLButtonElement>('[data-copy-skill-full]').forEach(btn => {
  btn.addEventListener('click', async () => {
    const ok = await copyText(buildFullSkillText());
    const msg = ok
      ? '✅ 已複製整份技能說明！打開 Gemini 貼上送出，接著貼家長訊息或截圖就能開始。'
      : '⚠️ 瀏覽器不允許自動複製，請按「檢視 SKILL.md 原始檔」手動全選複製。';
    if (btn.id === 'copySkillBtn') {
      copyStatus.textContent = msg;
    } else if (fallbackCopyStatus) {
      fallbackCopyStatus.textContent = msg;
    }
    if (ok) {
      showToast('✅ 已複製整份技能規則', '可直接貼到 Gemini 手動建立自訂技能，或貼在新對話第一則立即使用。', 6500);
    }
  });
});

// 鎖定所有分享超連結並提供非阻斷操作提示（原生 <a> 直跳，絕不呼叫 window.open）
const verifiedShareUrl = safeSkillUrl(GEMINI_SKILL_SHARE_URL);
document.querySelectorAll<HTMLAnchorElement>('a[data-skill-share]').forEach(link => {
  link.href = verifiedShareUrl;
  link.addEventListener('click', () => {
    showToast(
      '🚀 已開啟 Gemini 技能分享頁！',
      '① 先確認右上角是你要用的 Google 帳號 → ② 按「加入／複製到我的技能」→ ③ 開新對話（先別開 Canvas）打 <code>@</code> 就能呼叫！',
      9500,
    );
  });
});

// 複製分享超連結按鈕（方便切換 Google 帳號或轉傳教師群組）
document.querySelectorAll<HTMLButtonElement>('[data-copy-skill-link]').forEach(btn => {
  const originalLabel = btn.textContent ?? '📋 複製分享連結';
  let resetTimer: number | undefined;
  btn.addEventListener('click', async () => {
    const ok = await copyText(verifiedShareUrl);
    if (ok) {
      btn.textContent = '✅ 已複製連結';
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        btn.textContent = originalLabel;
      }, 2500);
      showToast(
        '✅ 已複製 Gemini 技能分享連結！',
        '可直接貼到個人 Gmail 分頁開啟，或轉傳到教師 LINE 群組，大家點一下就能免下載加入。',
        6500,
      );
    } else {
      showToast(
        '⚠️ 無法自動複製連結',
        `請直接點選「🚀 一鍵加入 Gemini 技能」，或右鍵複製 <a href="${verifiedShareUrl}" target="_blank" rel="noopener noreferrer">官方分享超連結</a>。`,
        7500,
      );
    }
  });
});

syncUI();
