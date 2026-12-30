import { useCallback, useEffect, useState } from "react";
import { apiClient, ApiClientError } from "../api/client";
import type { CropBox, PatchUserRequest, UserDTO } from "../types";

export function useProfile() {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.initMe();
      setUser(res.user);
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : "身份信息加载失败";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const updateProfile = useCallback(async (payload: PatchUserRequest) => {
    const res = await apiClient.patchMe(payload);
    setUser(res.user);
    return res.user;
  }, []);

  const uploadAvatar = useCallback(async (file: File, cropBox?: CropBox) => {
    const res = await apiClient.uploadAvatar(file, cropBox);
    setUser(res.user);
    return res.user;
  }, []);

  const syncUser = useCallback((nextUser: UserDTO) => {
    setUser(nextUser);
  }, []);

  return {
    user,
    loading,
    error,
    refreshUser: bootstrap,
    updateProfile,
    uploadAvatar,
    syncUser,
  };
}
