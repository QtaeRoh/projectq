import type { Profile } from "./types";

// 이 기기에 보관하는 값(로그인하지 않은 경우의 저장소, 로그인 회원에게는 임시 보관)
// st: 탐구 6단계 진행 표시(단계별 1비트)
export interface Pick { k: string; t: string; s: string; tr: string; g?: 1 | 2 | 3; st?: number }

export const EMPTY_PROFILE: Profile = { grade: 2, track: "", dept: "", keywords: "", subjects: [] };
export const MAX_PICKS = 10;

export function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
}
