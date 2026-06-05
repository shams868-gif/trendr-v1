import { Router } from "express";
import { db, watchlistTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { authMiddleware, type AuthRequest } from "../middlewares/auth";

const router = Router();

router.get("/watchlist", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const items = await db
      .select()
      .from(watchlistTable)
      .where(eq(watchlistTable.userId, req.userId!))
      .orderBy(watchlistTable.addedAt);

    res.json(
      items.map((i) => ({
        id: i.id,
        assetId: i.assetId,
        assetName: i.assetName,
        assetSymbol: i.assetSymbol,
        assetImage: i.assetImage,
        addedAt: i.addedAt.toISOString(),
      }))
    );
  } catch (err) {
    req.log.error({ err }, "Get watchlist error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/watchlist", authMiddleware, async (req: AuthRequest, res) => {
  const { assetId, assetName, assetSymbol, assetImage } = req.body;

  if (!assetId || !assetName || !assetSymbol) {
    res.status(400).json({ error: "assetId, assetName, and assetSymbol are required" });
    return;
  }

  try {
    const existing = await db
      .select()
      .from(watchlistTable)
      .where(and(eq(watchlistTable.userId, req.userId!), eq(watchlistTable.assetId, assetId)));

    if (existing.length > 0) {
      res.status(400).json({ error: "Asset already in watchlist" });
      return;
    }

    const [item] = await db
      .insert(watchlistTable)
      .values({ userId: req.userId!, assetId, assetName, assetSymbol, assetImage: assetImage ?? null })
      .returning();

    res.status(201).json({
      id: item.id,
      assetId: item.assetId,
      assetName: item.assetName,
      assetSymbol: item.assetSymbol,
      assetImage: item.assetImage,
      addedAt: item.addedAt.toISOString(),
    });
  } catch (err) {
    req.log.error({ err }, "Add watchlist error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/watchlist/:assetId", authMiddleware, async (req: AuthRequest, res) => {
  const assetId = req.params.assetId as string;

  try {
    await db
      .delete(watchlistTable)
      .where(and(eq(watchlistTable.userId, req.userId!), eq(watchlistTable.assetId, assetId)));

    res.json({ message: "Removed from watchlist" });
  } catch (err) {
    req.log.error({ err }, "Remove watchlist error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
