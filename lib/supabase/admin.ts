import "server-only";
import { createClient } from "@supabase/supabase-js";

// 서버 전용 클라이언트(service role). API 라우트에서만 import 합니다.
export function getAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase 서버 환경 변수가 없습니다.");
  return createClient(url, key, { auth: { persistSession: false } });
}

// 요청 헤더의 Bearer 토큰으로 회원을 확인합니다.
export async function userFromRequest(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await getAdmin().auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}
