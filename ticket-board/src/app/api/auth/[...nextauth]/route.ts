import { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { BASE_PATH } from "@/lib/config";

// Next removes the basePath before a route sees the request, but Auth.js builds and checks
// its URLs with it, so it is put back here.
function withBasePath(request: NextRequest): NextRequest {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(`${BASE_PATH}/`)) url.pathname = `${BASE_PATH}${url.pathname}`;
  return new NextRequest(url, request);
}

export const GET = (request: NextRequest) => handlers.GET(withBasePath(request));

// Sign-in emails go through /api/signin, which adds the human check and rate limits.
// Refusing the built-in endpoint here stops anyone skipping them.
export const POST = (request: NextRequest) =>
  new URL(request.url).pathname.includes("/signin")
    ? Response.json({ success: false, data: null, error: "Not found." }, { status: 404 })
    : handlers.POST(withBasePath(request));
