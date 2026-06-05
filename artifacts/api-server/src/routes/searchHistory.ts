import { Router } from "express";
import { db, searchHistoryTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { optionalAuth, type AuthRequest } from "../middlewares/auth";

const router = Router();

router.get("/search-history", optionalAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.userId) {
      res.json([]);
      return;
    }

    const items = await db
      .select()
      .from(searchHistoryTable)
      .where(eq(searchHistoryTable.userId, req.userId))
      .orderBy(desc(searchHistoryTable.searchedAt))
      .limit(20);

    res.json(
      items.map((i) => ({
        id: i.id,
        query: i.query,
        assetId: i.assetId,
        assetName: i.assetName,
        assetSymbol: i.assetSymbol,
        searchedAt: i.searchedAt.toISOString(),
      }))
    );
  } catch (err) {
    req.log.error({ err }, "Get search history error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/search-history", optionalAuth, async (req: AuthRequest, res) => {
  const { query, assetId, assetName, assetSymbol } = req.body;

  if (!query || !assetId || !assetName) {
    res.status(400).json({ error: "query, assetId, and assetName are required" });
    return;
  }

  try {
    const [item] = await db
      .insert(searchHistoryTable)
      .values({
        userId: req.userId ?? null,
        query,
        assetId,
        assetName,
        assetSymbol: assetSymbol ?? null,
      })
      .returning();

    res.status(201).json({
      id: item.id,
      query: item.query,
      assetId: item.assetId,
      assetName: item.assetName,
      assetSymbol: item.assetSymbol,
      searchedAt: item.searchedAt.toISOString(),
    });
  } catch (err) {
    req.log.error({ err }, "Add search history error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
