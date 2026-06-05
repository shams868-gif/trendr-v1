import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import assetsRouter from "./assets";
import intelligenceRouter from "./intelligence";
import watchlistRouter from "./watchlist";
import searchHistoryRouter from "./searchHistory";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(assetsRouter);
router.use(intelligenceRouter);
router.use(watchlistRouter);
router.use(searchHistoryRouter);

export default router;
