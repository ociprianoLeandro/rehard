import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Checagem otimista: só verifica se existe cookie de sessão do Django.
// A autorização de verdade é feita pela API (401/403).
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("sessionid");

  if (!hasSession) {
    const loginUrl = new URL("/login/", request.url);
    loginUrl.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/painel/:path*",
};
