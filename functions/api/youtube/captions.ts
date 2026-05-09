import { getPublicYouTubeCaptions } from "../../../src/domain/youtube/captionsService";

export const onRequestGet: PagesFunction = async ({ request }) => {
  const requestUrl = new URL(request.url);
  const videoId = requestUrl.searchParams.get("videoId")?.trim();
  if (!videoId || !/^[\w-]{6,}$/.test(videoId)) {
    return json({ message: "Invalid YouTube video id" }, 400);
  }

  try {
    return json(await getPublicYouTubeCaptions(videoId));
  } catch (error) {
    return json({ message: error instanceof Error ? error.message : "YouTube captions import failed" }, 404);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
