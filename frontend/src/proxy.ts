import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Checagem otimista: só verifica se existe cookie de sessão do Django.
// A autorização de verdade é feita pela API (401/403).
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("sessionid");

  if (!hasSession) {
    return NextResponse.redirect(new URL("/login/", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/painel/:path*",
};