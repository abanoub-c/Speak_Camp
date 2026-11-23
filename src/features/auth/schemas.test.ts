import { describe, expect, it } from "vitest";
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  sanitizeNextPath,
  signupSchema,
} from "./schemas";

describe("features/auth/schemas", () => {
  it("validates login credentials", () => {
    expect(
      loginSchema.safeParse({ email: "abanob@example.com", password: "secret123" }).success,
    ).toBe(true);
    expect(loginSchema.safeParse({ email: "not-an-email", password: "secret123" }).success).toBe(
      false,
    );
    expect(loginSchema.safeParse({ email: "abanob@example.com", password: "123" }).success).toBe(
      false,
    );
  });

  it("enforces matching passwords on signup and reset", () => {
    expect(
      signupSchema.safeParse({
        displayName: "Abanob",
        email: "abanob@example.com",
        password: "strongpassword",
        confirmPassword: "strongpassword",
      }).success,
    ).toBe(true);

    expect(
      signupSchema.safeParse({
        email: "abanob@example.com",
        password: "strongpassword",
        confirmPassword: "differentpassword",
      }).success,
    ).toBe(false);

    expect(
      resetPasswordSchema.safeParse({
        password: "newpassword1",
        confirmPassword: "newpassword1",
      }).success,
    ).toBe(true);

    expect(
      resetPasswordSchema.safeParse({
        password: "short",
        confirmPassword: "short",
      }).success,
    ).toBe(false);
  });

  it("validates forgot password email", () => {
    expect(forgotPasswordSchema.safeParse({ email: "user@speakcamp.app" }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: "bad" }).success).toBe(false);
  });

  it("sanitizes next redirect paths against open redirects", () => {
    expect(sanitizeNextPath("/profile")).toBe("/profile");
    expect(sanitizeNextPath("/camps/123?tab=goals")).toBe("/camps/123?tab=goals");
    expect(sanitizeNextPath("https://evil.com")).toBe("/today");
    expect(sanitizeNextPath("//evil.com")).toBe("/today");
    expect(sanitizeNextPath("/\\evil.com")).toBe("/today");
    expect(sanitizeNextPath(undefined)).toBe("/today");
  });
});
