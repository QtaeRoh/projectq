// Claude API 단가(USD / 100만 토큰). 예산 시트 '가정' 탭과 같게 유지합니다.
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
};

export function costUsd(model: string, input: number, output: number, cacheRead = 0): number {
  const p = PRICES[model];
  if (!p) return 0;
  return (input * p.input + output * p.output + cacheRead * p.cacheRead) / 1_000_000;
}
