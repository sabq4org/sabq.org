import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { expect, it, vi } from "vitest";

const cover = "https://pbs.twimg.com/media/HZqs4aoXAAAhMAx.jpg";
const hero = "https://media.sabq.org/news/2026/12/abc/w960.webp";
vi.mock("../../server/db", () => ({
  db: {
    select: () => {
      const query = {
        from: () => query, leftJoin: () => query, where: () => query, orderBy: () => query,
        limit: () => [
          { isVideoTemplate: true, imageUrl: null, videoThumbnailUrl: cover },
          { isVideoTemplate: true, imageUrl: "  ", videoThumbnailUrl: cover },
          { isVideoTemplate: true, imageUrl: hero, videoThumbnailUrl: cover },
          { isVideoTemplate: false, imageUrl: null, videoThumbnailUrl: cover },
        ],
      };
      return query;
    },
  },
}));
vi.mock("../../server/storage", () => ({ storage: { getTrendingTopics: () => [] } }));
vi.mock("../../server/memoryCache", () => ({
  CACHE_TTL: { HOMEPAGE: 60 },
  withSWR: (_key: string, _ttl: number, _stale: number, load: () => unknown) => load(),
}));
vi.mock("../../server/cacheMiddleware", () => ({
  AUTOSCALE_CACHE: { HOMEPAGE: 60 },
  cacheControl: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

import homepage from "../../server/routes/homepage";

it("serves the video cover on homepage-lite only when a video has no editorial hero", async () => {
  const app = express();
  app.use(homepage);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}/api/homepage-lite`);
    expect(response.status).toBe(200);
    const feed = await response.json();
    expect(feed.forYou.map((row: { imageUrl: string | null }) => row.imageUrl)).toEqual([cover, cover, hero, null]);
  } finally {
    server.close();
  }
});
