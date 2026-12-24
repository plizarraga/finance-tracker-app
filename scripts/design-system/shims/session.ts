import { useScene } from "../scene.tsx";
export const useUserName = () => useScene().userName;
export const usePhoto = () => useScene().photo;
export const useDueCount = () => useScene().dueCount;
export const useKnownDueCount = useDueCount;
