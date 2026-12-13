import { Router } from "express";
import { auth } from "../middleware/auth";
import { getLeaderboard, getUserProfile } from "../controllers/user-controller";

export const userRouter = Router();

// GET /users is the leaderboard, so no username can collide with a fixed route name.
userRouter.get("/", auth, getLeaderboard);
userRouter.get("/:username", auth, getUserProfile);
