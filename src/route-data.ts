// Starlight 路由中间件：翻页按钮里的“本章概览”换成完整章名。
import { defineRouteMiddleware } from "@astrojs/starlight/route-data";
import { chapterLabelForHref } from "./data/chapters";

export const onRequest = defineRouteMiddleware((context) => {
  const { pagination } = context.locals.starlightRoute;
  for (const link of [pagination.prev, pagination.next]) {
    if (!link) continue;
    const label = chapterLabelForHref(link.href);
    if (label) link.label = label;
  }
});
