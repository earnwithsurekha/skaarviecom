import { NextResponse } from "next/server";
import { fetchBackend } from "@/lib/serverBackendUrl";
import { getAuthToken } from "@/lib/getAuthToken";

async function proxy(request, { params }) {
  const token = getAuthToken(request);
  if (!token)
    return NextResponse.json(
      { status: "error", message: "Authentication required" },
      { status: 401 },
    );
  try {
    const suffix = (params.path || []).map(encodeURIComponent).join("/");
    const response = await fetchBackend(
      `/api/admin/replacements${suffix ? `/${suffix}` : ""}${new URL(request.url).search}`,
      {
        method: request.method,
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        ...(request.method !== "GET" && { body: await request.text() }),
      },
    );
    return NextResponse.json(await response.json(), {
      status: response.status,
    });
  } catch (error) {
    console.error("Replacement proxy error:", error);
    return NextResponse.json(
      { status: "error", message: "Unable to connect to replacement service" },
      { status: 503 },
    );
  }
}
export { proxy as GET, proxy as PATCH };
