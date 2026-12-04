export type PIIType = '身分證字號' | '手機號碼' | '信用卡號' | 'Email 信箱';

export interface PIIWarning {
  type: PIIType;
  matches: string[];
}

const TW_ID_PATTERN = /\b[A-Z][12]\d{8}\b/g;
const TW_MOBILE_PATTERN = /\b09\d{2}[-\s]?\d{3}[-\s]?\d{3}\b/g;
const CREDIT_CARD_PATTERN = /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g;
const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

export function detectPII(text: string): PIIWarning[] {
  if (!text) return [];
  const warnings: PIIWarning[] = [];
  const ids = text.match(TW_ID_PATTERN);
  if (ids?.length) warnings.push({type: '身分證字號', matches: ids});
  const mobiles = text.match(TW_MOBILE_PATTERN);
  if (mobiles?.length) warnings.push({type: '手機號碼', matches: mobiles});
  const ccs = text.match(CREDIT_CARD_PATTERN);
  if (ccs?.length) warnings.push({type: '信用卡號', matches: ccs});
  const emails = text.match(EMAIL_PATTERN);
  if (emails?.length) warnings.push({type: 'Email 信箱', matches: emails});
  return warnings;
}

export function maskPII(value: string): string {
  if (value.length <= 4) return value;
  return `${value.slice(0, 2)}${'*'.repeat(value.length - 4)}${value.slice(-2)}`;
}

export function redactPIIInText(text: string): string {
  return text
    .replace(TW_ID_PATTERN, '[已遮蔽身分證]')
    .replace(CREDIT_CARD_PATTERN, '[已遮蔽卡號]')
    .replace(TW_MOBILE_PATTERN, '[已遮蔽電話]')
    .replace(EMAIL_PATTERN, '[已遮蔽信箱]');
}
