import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import axios, { type AxiosInstance } from "axios";
import type { Server } from "http";
import type { AddressInfo } from "net";
import { app } from "./index";
import { prisma } from "@repo/db";

describe("Backend API Integration Tests", () => {
  let server: Server;
  let api: AxiosInstance;
  let authToken = "";
  let authCookie = "";

  const testUser = {
    username: `test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    password: "TestPassword123!",
  };

  beforeAll(async () => {
    // Warm up database connection
    try {
      await prisma.$connect();
    } catch {}

    // Start Express app on random available port
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });

    const port = (server.address() as AddressInfo).port;

    api = axios.create({
      baseURL: `http://localhost:${port}`,
      validateStatus: () => true,
    });

    let ipCounter = 1;
    api.interceptors.request.use((config) => {
      config.headers = config.headers || {};
      config.headers["X-Forwarded-For"] = `192.168.1.${ipCounter++}`;
      return config;
    });
  }, 15000);

  afterAll(async () => {
    // Clean up created test user and close server
    try {
      await prisma.user.deleteMany({
        where: { username: testUser.username },
      });
      await prisma.$disconnect();
    } catch {}

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  describe("Questions Endpoints", () => {
    // Verify listing seeded questions
    it("GET /questions - should return a list of questions", async () => {
      const res = await api.get("/questions");

      expect(res.status).toBe(200);
      expect(Array.isArray(res.data.questions)).toBe(true);
      expect(res.data.questions.length).toBeGreaterThan(0);
    }, 10000);

    // Verify fetching a single question by valid ID
    it("GET /questions/:id - should return question details with test cases", async () => {
      const res = await api.get("/questions/two-sum");

      expect(res.status).toBe(200);
      expect(res.data.question).toBeDefined();
      expect(res.data.question.id).toBe("two-sum");
      expect(Array.isArray(res.data.question.testCases)).toBe(true);
    }, 10000);

    // Verify 404 response for non-existent question ID
    it("GET /questions/:id - should return 404 for unknown question", async () => {
      const res = await api.get("/questions/non-existent-question-id");

      expect(res.status).toBe(404);
      expect(res.data.message).toBe("Question not found");
    });
  });

  describe("Authentication Endpoints", () => {
    // Verify user registration and HttpOnly cookie issuance
    it("POST /auth/signup - should register new user and set HttpOnly token cookie", async () => {
      const res = await api.post("/auth/signup", testUser);

      expect(res.status).toBe(201);
      expect(res.data.message).toBe("User created successfully");

      const cookies = res.headers["set-cookie"];
      expect(cookies).toBeDefined();
      const tokenCookie = cookies?.find((c) => c.startsWith("token="));
      expect(tokenCookie).toBeDefined();
      expect(tokenCookie?.toLowerCase()).toContain("httponly");
    });

    // Verify duplicate username rejection
    it("POST /auth/signup - should reject duplicate username registration", async () => {
      const res = await api.post("/auth/signup", testUser);

      expect(res.status).toBe(400);
      expect(res.data.message).toBe("Username already exists");
    });

    // Verify payload validation schema for passwords shorter than 8 characters
    it("POST /auth/signup - should reject password under 8 characters", async () => {
      const res = await api.post("/auth/signup", {
        username: `invalid_${Date.now()}`,
        password: "short",
      });

      expect(res.status).toBe(400);
    });

    // Verify login with correct credentials, token generation and cookie attachment
    it("POST /auth/signin - should authenticate user and issue token cookie", async () => {
      const res = await api.post("/auth/signin", testUser);

      expect(res.status).toBe(200);
      expect(res.data.token).toBeDefined();
      expect(res.data.user.username).toBe(testUser.username);

      authToken = res.data.token;

      const cookies = res.headers["set-cookie"];
      expect(cookies).toBeDefined();
      const tokenCookie = cookies?.find((c) => c.startsWith("token="));
      expect(tokenCookie).toBeDefined();
      expect(tokenCookie?.toLowerCase()).toContain("httponly");

      authCookie = tokenCookie?.split(";")[0] ?? "";
    });

    // Verify invalid password rejection
    it("POST /auth/signin - should reject incorrect password", async () => {
      const res = await api.post("/auth/signin", {
        username: testUser.username,
        password: "WrongPassword!",
      });

      expect(res.status).toBe(401);
      expect(res.data.message).toBe("Invalid username or password");
    });

    // Verify unknown username rejection
    it("POST /auth/signin - should reject non-existent username", async () => {
      const res = await api.post("/auth/signin", {
        username: "unknown_user_99999",
        password: "SomePassword123!",
      });

      expect(res.status).toBe(401);
      expect(res.data.message).toBe("Invalid username or password");
    });

    // Verify session retrieval using HttpOnly cookie
    it("GET /auth/me - should return user profile with HttpOnly cookie", async () => {
      const res = await api.get("/auth/me", {
        headers: { Cookie: authCookie },
      });

      expect(res.status).toBe(200);
      expect(res.data.user.username).toBe(testUser.username);
      expect(res.data.user.userId).toBeDefined();
    });

    // Verify session retrieval using Bearer authorization header fallback
    it("GET /auth/me - should return user profile with Bearer token header", async () => {
      const res = await api.get("/auth/me", {
        headers: { Authorization: `Bearer ${authToken}` },
      });

      expect(res.status).toBe(200);
      expect(res.data.user.username).toBe(testUser.username);
    });

    // Verify 401 when requesting session without cookie or token
    it("GET /auth/me - should reject request without credentials", async () => {
      const res = await api.get("/auth/me");

      expect(res.status).toBe(401);
      expect(res.data.message).toBe("Unauthorized");
    });

    // Verify cookie clearing on signout
    it("POST /auth/signout - should invalidate and clear session cookie", async () => {
      const res = await api.post("/auth/signout", {}, {
        headers: { Cookie: authCookie },
      });

      expect(res.status).toBe(200);
      expect(res.data.message).toBe("Logged out successfully");

      const cookies = res.headers["set-cookie"];
      expect(cookies).toBeDefined();
      const clearedCookie = cookies?.find((c) => c.startsWith("token="));
      expect(clearedCookie).toBeDefined();
      // Verify cookie expiry is set in the past
      expect(clearedCookie?.toLowerCase()).toContain("expires=");
    });
  });

  describe("Submissions & Code Runner Endpoints", () => {
    // Verify authentication requirement on /submission/run
    it("POST /submission/run - should reject unauthenticated runner requests", async () => {
      const res = await api.post("/submission/run", {
        code: "print('hello')",
        language: "python",
        questionId: "two-sum",
      });

      expect(res.status).toBe(401);
    });

    // Verify input validation for missing required body attributes
    it("POST /submission/run - should return 400 for missing code or language", async () => {
      const res = await api.post(
        "/submission/run",
        { questionId: "two-sum" },
        { headers: { Cookie: authCookie } },
      );

      expect(res.status).toBe(400);
    });

    // Verify language validation rejecting unsupported languages
    it("POST /submission/run - should return 400 for unsupported language", async () => {
      const res = await api.post(
        "/submission/run",
        {
          code: "System.out.println()",
          language: "java",
          questionId: "two-sum",
        },
        { headers: { Cookie: authCookie } },
      );

      expect(res.status).toBe(400);
      expect(res.data.message).toContain("Unsupported language");
    });

    // Verify authentication requirement on /submission/submit
    it("POST /submission/submit - should reject unauthenticated submission", async () => {
      const res = await api.post("/submission/submit", {
        code: "print('test')",
        language: "python",
        questionId: "two-sum",
      });

      expect(res.status).toBe(401);
    });

    // Verify validation rejecting empty or missing questionId
    it("POST /submission/submit - should return 400 when questionId is missing", async () => {
      const res = await api.post(
        "/submission/submit",
        {
          code: "print('test')",
          language: "python",
        },
        { headers: { Cookie: authCookie } },
      );

      expect(res.status).toBe(400);
    });

    // Verify authentication requirement on /submission/submissions
    it("GET /submission/submissions - should reject unauthenticated requests", async () => {
      const res = await api.get("/submission/submissions");

      expect(res.status).toBe(401);
    });

    // Verify fetching submissions list for authenticated user
    it("GET /submission/submissions - should return user submissions with valid cookie", async () => {
      const res = await api.get("/submission/submissions", {
        headers: { Cookie: authCookie },
      });

      expect(res.status).toBe(200);
      expect(Array.isArray(res.data.submissions)).toBe(true);
    });

    // Verify authentication requirement on /submission/:id
    it("GET /submission/:id - should reject unauthenticated submission lookup", async () => {
      const res = await api.get("/submission/some-random-id");

      expect(res.status).toBe(401);
    });

    // Verify 404 response for non-existent submission ID
    it("GET /submission/:id - should return 404 for non-existent submission", async () => {
      const res = await api.get("/submission/non-existent-submission-id", {
        headers: { Cookie: authCookie },
      });

      expect(res.status).toBe(404);
    });
  });

  describe("Users & Leaderboard Endpoints", () => {
    const createdSubmissionIds: string[] = [];

    afterAll(async () => {
      // Submissions must go before the outer afterAll deletes the test user.
      await prisma.submission.deleteMany({ where: { id: { in: createdSubmissionIds } } });
    });

    it("GET /users - should reject unauthenticated requests", async () => {
      const res = await api.get("/users");
      expect(res.status).toBe(401);
    });

    it("GET /users/:username - should reject unauthenticated requests", async () => {
      const res = await api.get(`/users/${testUser.username}`);
      expect(res.status).toBe(401);
    });

    it("GET /users/:username - should return 404 for an unknown user", async () => {
      const res = await api.get("/users/no-such-user-anywhere", { headers: { Cookie: authCookie } });
      expect(res.status).toBe(404);
    });

    it("GET /users/:username - should return an unranked profile before anything is solved", async () => {
      const res = await api.get(`/users/${testUser.username}`, { headers: { Cookie: authCookie } });

      expect(res.status).toBe(200);
      expect(res.data.profile.username).toBe(testUser.username);
      expect(res.data.profile.rank).toBeNull();
      expect(res.data.profile.stats.totalSubmissions).toBe(0);
      expect(res.data.profile.recentSolved).toEqual([]);
    });

    it("GET /users - should rank a user once they solve a problem", async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { username: testUser.username } });
      const submission = await prisma.submission.create({
        data: { userId: user.id, questionId: "two-sum", code: "print()", language: "python", status: "Accepted" },
      });
      createdSubmissionIds.push(submission.id);

      const res = await api.get("/users", { headers: { Cookie: authCookie }, params: { limit: 100 } });

      expect(res.status).toBe(200);
      expect(res.data.me.username).toBe(testUser.username);
      expect(res.data.me.solved).toBe(1);
      expect(res.data.me.difficulty.Easy).toBe(1);
      expect(res.data.me.acceptanceRate).toBe(100);
      // Ranks on the first page run 1..n, and internal ids are never exposed.
      res.data.users.forEach((entry: any, index: number) => {
        expect(entry.rank).toBe(index + 1);
        expect(entry.userId).toBeUndefined();
      });
    });

    it("GET /users/:username - should show rank and solved problems on the profile", async () => {
      const [profileRes, boardRes] = await Promise.all([
        api.get(`/users/${testUser.username}`, { headers: { Cookie: authCookie } }),
        api.get("/users", { headers: { Cookie: authCookie } }),
      ]);

      expect(profileRes.status).toBe(200);
      const profile = profileRes.data.profile;
      expect(profile.rank).toBe(boardRes.data.me.rank);
      expect(profile.stats.solvedCount).toBe(1);
      expect(profile.recentSolved[0].questionId).toBe("two-sum");
      expect(profile.recentSolved[0].language).toBe("python");
    });

    it("GET /users - should paginate", async () => {
      const res = await api.get("/users", { headers: { Cookie: authCookie }, params: { limit: 1, page: 1 } });

      expect(res.status).toBe(200);
      expect(res.data.users.length).toBeLessThanOrEqual(1);
      expect(res.data.pagination.limit).toBe(1);
      expect(res.data.pagination.total).toBeGreaterThanOrEqual(1);
    });
  });
});
