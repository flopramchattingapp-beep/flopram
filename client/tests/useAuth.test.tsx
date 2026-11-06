import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import React from "react";
import { AuthProvider, useAuth } from "../hooks/useAuth";

describe("useAuth hook", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(AuthProvider, null, children);

  it("should start with loading then resolve to false", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
  });

  it("should load user from localStorage", () => {
    const mockUser = { id: "1", username: "test", email: "test@example.com", avatar: null, online: true };
    localStorage.setItem("token", "existing-token");
    localStorage.setItem("user", JSON.stringify(mockUser));

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockUser,
    });

    const { result } = renderHook(() => useAuth(), { wrapper });

    expect(result.current.token).toBe("existing-token");
  });

  it("login should store token and user", async () => {
    const mockResponse = {
      user: { id: "1", username: "test", email: "test@example.com" },
      token: "new-token",
    };
    const syncedProfile = {
      ...mockResponse.user,
      avatar: "https://res.cloudinary.com/flopram/image/upload/avatar.jpg",
      phone: "+15551234567",
    };

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockResponse,
    }).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => syncedProfile,
    });

    const { result } = renderHook(() => useAuth(), { wrapper });

    await act(async () => {
      await result.current.login("test@example.com", "password123");
    });

    expect(localStorage.getItem("token")).toBe("new-token");
    expect(result.current.token).toBe("new-token");
    expect(result.current.user).toEqual(syncedProfile);
    expect(localStorage.getItem("user")).toBe(JSON.stringify(syncedProfile));
  });

  it("register should store token and user", async () => {
    const mockResponse = {
      user: { id: "1", username: "newuser", email: "new@example.com" },
      token: "reg-token",
    };

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => mockResponse,
    });

    const { result } = renderHook(() => useAuth(), { wrapper });

    await act(async () => {
      await result.current.register("newuser", "new@example.com", "password123");
    });

    expect(localStorage.getItem("token")).toBe("reg-token");
    expect(result.current.token).toBe("reg-token");
  });

  it("logout should clear storage and redirect", async () => {
    localStorage.setItem("token", "token-to-clear");
    localStorage.setItem("user", JSON.stringify({ id: "1" }));

    const { result } = renderHook(() => useAuth(), { wrapper });

    act(() => {
      result.current.logout();
    });

    expect(localStorage.getItem("token")).toBeNull();
    expect(result.current.token).toBeNull();
    expect(result.current.user).toBeNull();
  });

  it("should throw if used outside provider", () => {
    expect(() => {
      renderHook(() => useAuth());
    }).toThrow("useAuth must be used within AuthProvider");
  });
});
