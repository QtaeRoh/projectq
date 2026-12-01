"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const hash = typeof window === "undefined" ? "" : window.location.hash;
export const arrivedByLink = /access_token=/.test(hash);
export const linkFailed = /error(_code|_description)?=/.test(hash);

let client: SupabaseClient | null = null;

// 환경 변수가 없으면 null을 돌려 로그인 없이 로컬 모드로 동작합니다.
export function getSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!client) {
    client = createClient(url, key, {
      auth: {
        // 로그인 메일의 링크를 요청한 기기와 다른 기기(휴대폰·태블릿)에서 열어도 로그인되게 합니다.
        // PKCE 방식은 링크를 요청한 브라우저에서만 로그인이 끝나므로 쓰지 않습니다.
        flowType: "implicit",
        persistSession: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}
