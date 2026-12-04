import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setAccessToken } from "../api/client.js";
import { AuthProvider } from "../features/auth/AuthProvider.js";
import { LoginPage } from "../features/auth/LoginPage.js";

const mockClient = {
  getSession: vi.fn(),
  token: vi.fn(),
  signIn: { email: vi.fn() },
  signUp: { email: vi.fn() },
  emailOtp: { verifyEmail: vi.fn(), sendVerificationOtp: vi.fn() },
  sendVerificationEmail: vi.fn(),
  signOut: vi.fn(),
  revokeSessions: vi.fn(),
};

vi.mock("../features/auth/neonAuthClient.js", () => ({
  getEnvNeonAuthUrl: () => "",
  getNeonAuthClient: () => mockClient,
  clearCapturedNeonJwt: vi.fn(),
  fetchNeonJwtToken: async (client: typeof mockClient) => {
    const res = (await client.token()) as { data?: { token?: string } | null };
    return res?.data?.token ?? null;
  },
}));

const BASE = "http://localhost:5173";

const server = setupServer(
  http.get(`${BASE}/api/v1/healthz`, () => HttpResponse.json({ status: "ok" })),
  http.get(`${BASE}/api/v1/auth/config`, () =>
    HttpResponse.json({
      allow_signup: false,
      neon_auth_enabled: true,
      neon_auth_url: "https://ep-test.neonauth.local/neondb/auth",
    }),
  ),
  http.get(`${BASE}/api/v1/me`, () =>
    HttpResponse.json({
      id: "u-neon-1",
      email: "newuser@example.com",
      display_name: "New User",
      timezone: "UTC",
      followup_after_days: 7,
      stale_after_days: 21,
      digest_hour: 8,
      digest_enabled: true,
      telegram_linked: false,
      auth_provider: "neon",
      created_at: "2026-12-04T09:00:00Z",
    }),
  ),
);

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  vi.clearAllMocks();
  setAccessToken(null);
});
afterAll(() => server.close());

describe("Neon Auth signup and email verification UI", () => {
  it("supports signup -> OTP verification -> authenticated redirect", async () => {
    mockClient.getSession.mockResolvedValue({ data: null, error: null });
    mockClient.signUp.email.mockResolvedValue({
      data: { user: { id: "n1", email: "newuser@example.com", emailVerified: false }, token: null },
      error: null,
    });
    mockClient.emailOtp.verifyEmail.mockResolvedValue({
      data: { status: true, user: { id: "n1", email: "newuser@example.com", emailVerified: true } },
      error: null,
    });
    mockClient.token.mockResolvedValue({ data: { token: "eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiJuMSJ9.sig" }, error: null });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div>Workspace Home</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const signUpTab = await screen.findByRole("tab", { name: "Sign up" });
    const user = userEvent.setup();
    await user.click(signUpTab);

    await user.type(screen.getByLabelText("Display name"), "New User");
    await user.type(screen.getByLabelText("Email"), "newuser@example.com");
    await user.type(screen.getByLabelText(/Password/), "very-strong-password-1");
    await user.click(screen.getByRole("button", { name: /Create account/i }));

    const otpInput = await screen.findByLabelText("Verification code");
    expect(mockClient.signUp.email).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "newuser@example.com",
        name: "New User",
      }),
    );

    await user.type(otpInput, "654321");
    await user.click(screen.getByRole("button", { name: /Verify & continue/i }));

    await waitFor(() => {
      expect(mockClient.emailOtp.verifyEmail).toHaveBeenCalledWith({
        email: "newuser@example.com",
        otp: "654321",
      });
    });
    expect(await screen.findByText("Workspace Home")).toBeInTheDocument();
  });

  it("prompts for email verification when sign-in fails with EMAIL_NOT_VERIFIED", async () => {
    mockClient.getSession.mockResolvedValue({ data: null, error: null });
    mockClient.signIn.email.mockResolvedValue({
      data: null,
      error: { code: "EMAIL_NOT_VERIFIED", status: 403, message: "Email is not verified" },
    });
    mockClient.emailOtp.sendVerificationOtp.mockResolvedValue({ data: { success: true }, error: null });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByRole("tab", { name: "Sign up" });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Email"), "pending@example.com");
    await user.type(screen.getByLabelText("Password"), "very-strong-password-1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByLabelText("Verification code")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Resend code/i }));
    await waitFor(() => {
      expect(mockClient.emailOtp.sendVerificationOtp).toHaveBeenCalledWith({
        email: "pending@example.com",
        type: "email-verification",
      });
    });
  });
});
