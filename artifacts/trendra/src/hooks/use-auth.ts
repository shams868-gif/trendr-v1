import { create } from "zustand";

interface AuthState {
  token: string | null;
  setToken: (token: string | null) => void;
  isAuthenticated: boolean;
  loginModalOpen: boolean;
  signupModalOpen: boolean;
  setLoginModalOpen: (open: boolean) => void;
  setSignupModalOpen: (open: boolean) => void;
}

const getToken = () => {
  if (typeof window !== "undefined") {
    return localStorage.getItem("trendra_token");
  }
  return null;
};

export const useAuthStore = create<AuthState>((set) => ({
  token: getToken(),
  isAuthenticated: !!getToken(),
  setToken: (token) => {
    if (token) {
      localStorage.setItem("trendra_token", token);
    } else {
      localStorage.removeItem("trendra_token");
    }
    set({ token, isAuthenticated: !!token });
  },
  loginModalOpen: false,
  signupModalOpen: false,
  setLoginModalOpen: (open) => set({ loginModalOpen: open, signupModalOpen: false }),
  setSignupModalOpen: (open) => set({ signupModalOpen: open, loginModalOpen: false }),
}));
